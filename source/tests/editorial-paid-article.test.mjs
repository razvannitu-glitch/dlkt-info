import test from 'node:test';
import assert from 'node:assert/strict';
import {enableEditorialArticleDedupe,EditorialTranslationStore} from '../.build/src/iceo/editorial-translation-store.js';
import {createEditorialTranslationService} from '../.build/src/iceo/editorial-translation-service.js';
import {EditorialTranslationError} from '../.build/src/iceo/editorial-translation-contracts.js';
import {paidEditorialArticle} from '../.build/src/iceo/editorial-translation.js';
import {NOW,iso,sha,fixture,providerReply,original,registry,configuration} from './fixtures/editorial-translation.mjs';

const HOUR=3600000;
const reader=(item,provider)=>createEditorialTranslationService(item.env,{storage:item.storage,corpus:item.corpus,now:item.clock,provider,observeFailure:()=>{}});
const supplier=()=>({calls:0,async translate(request){this.calls++;return providerReply(request);}});
async function longRights(kind='global'){
 const ends=iso(NOW+6*HOUR);
 return fixture({kind,grantPatch:{expiresAt:ends},registryPatch:{expiresAt:ends,provider:{...registry(configuration(),[]).provider,expiresAt:ends}}});
}
/** Simulate an organisation whose original budget and production cutover precede the fixture story. */
async function beforeStory(item){
 const prior=await item.storage.read(item.budgetPath),body=JSON.stringify({...JSON.parse(prior.body),updatedAt:NOW-HOUR});
 await item.storage.compareAndSwap(item.budgetPath,body,prior.etag);
 await enableEditorialArticleDedupe(item.storage,item.config,sha(body),NOW-HOUR+360000,()=>NOW-HOUR);
}
test('operator fences the exact live book without resetting charges, counters or historical v1 results',async()=>{
 const item=await longRights(),provider=supplier(),source=reader(item,provider),old=await source.read(item.query);
 const raw=await item.storage.read(item.budgetPath),before=JSON.parse(raw.body),cutover=NOW+360000;
 await assert.rejects(enableEditorialArticleDedupe(item.storage,item.config,'0'.repeat(64),cutover,item.clock));
 assert.equal((await item.storage.read(item.budgetPath)).body,raw.body);
 await enableEditorialArticleDedupe(item.storage,item.config,sha(raw.body),cutover,item.clock);
 await enableEditorialArticleDedupe(item.storage,item.config,sha(raw.body),cutover,item.clock);
 await assert.rejects(enableEditorialArticleDedupe(item.storage,item.config,sha(raw.body),cutover+1,item.clock));
 const after=await item.budget();assert.deepEqual(after,{...before,version:'dlkt-editorial-budget-2',cutoverAt:cutover});
 assert.deepEqual(await source.read(item.query),old);assert.equal(provider.calls,1);
 item.advance(HOUR+1000);item.setSource(original('global',{observedAt:iso(item.clock()-500)}));
 await assert.rejects(source.read(item.query),{code:'TRANSLATION_PREVIOUS_ATTEMPT'});
 assert.equal(provider.calls,1);assert.equal((await item.budget()).counters.find(entry=>entry.key.startsWith('M:')).providers,1);
 const store=new EditorialTranslationStore(item.storage,item.config,item.clock);
 await assert.rejects(store.claim('a'.repeat(64),25,item.clock()+90000),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
});
test('reobservation changes the projection proof but reuses the authorized article across the original freshness expiry',async()=>{
 const item=await longRights(),provider=supplier();await beforeStory(item);
 const first=await reader(item,provider).read(item.query);
 item.advance(HOUR+5000);
 await assert.rejects(reader(item,provider).read(item.query),{code:'TRANSLATION_SOURCE_UNAVAILABLE'});
 item.setSource(original('global',{observedAt:iso(item.clock()-500)}));
 const second=await reader(item,provider).read(item.query);
 assert.notEqual(second.key,first.key);assert.deepEqual(second.fields,first.fields);assert.equal(provider.calls,1);
 const book=await item.budget();assert.equal(book.charges.length,1);
 assert.equal(book.charges[0].expiresAt,Date.parse(item.source.card.date)+24*HOUR);
 assert.equal(book.counters.find(entry=>entry.key.startsWith('M:')).providers,1);
 assert.ok(!JSON.stringify(book).includes(first.fields.title));
});
test('ambiguous supplier failures and absent results stay terminal after source refresh and cross-instance reads',async()=>{
 const item=await longRights();await beforeStory(item);
 const provider={calls:0,async translate(){this.calls++;throw new EditorialTranslationError('TRANSLATION_PROVIDER_TIMEOUT');}};
 await assert.rejects(reader(item,provider).read(item.query),{code:'TRANSLATION_PROVIDER_TIMEOUT'});
 item.advance(HOUR+5000);item.setSource(original('global',{observedAt:iso(item.clock()-500)}));
 await assert.rejects(reader(item,provider).read(item.query),{code:'TRANSLATION_PROVIDER_TIMEOUT'});
 assert.equal(provider.calls,1);assert.equal((await item.budget()).charges.length,1);
});
test('separate granted fields, targets and provider versions cannot share a paid article; source clocks cannot split one',async()=>{
 for(const kind of ['local','global']){
  const item=await longRights(kind),r=item.request,compute=request=>paidEditorialArticle(item.source,request,[NOW+60000]);
  const identity=compute(r);assert.ok(identity);assert.equal(identity.outputUntil,NOW+60000);
  assert.equal(identity.chargeUntil-identity.publishedAt,(kind==='local'?72:24)*HOUR);
  assert.equal(compute({...r,expiresAt:iso(NOW+9000),decisionId:'renewed',reviewedAt:iso(NOW-10)}).key,identity.key);
  for(const other of [{...r,input:{...r.input,fields:{title:r.input.fields.title+' corrected'}}},
   {...r,input:{...r.input,targetLanguage:'ja'}},{...r,translatorVersion:'new-engine'}])assert.notEqual(compute(other).key,identity.key);
 }
});
test('the opaque debit outlives a lost or expired output and prevents a subsequent retry',async()=>{
 const item=await longRights();await beforeStory(item);
 const store=new EditorialTranslationStore(item.storage,item.config,item.clock),cutoverAt=await store.permitRead();
 const paid=paidEditorialArticle(item.source,item.request,[NOW+60000]);assert.ok(paid);
 const scope={cutoverAt,publishedAt:paid.publishedAt,chargeUntil:paid.chargeUntil},first=await store.claim(paid.key,19,paid.outputUntil,scope);
 await store.dispatch(first.reservation);await store.complete(first.reservation,{example:'private response'});
 item.advance(61000);
 await assert.rejects(store.claim(paid.key,19,NOW+120000,scope),{code:'TRANSLATION_PREVIOUS_ATTEMPT'});
 const book=await item.budget();assert.equal(book.charges.length,1);assert.equal(book.charges[0].expiresAt,paid.chargeUntil);
 assert.equal(item.storage.list().some(record=>record.body.includes('private response')),false);
});
test('a missing v1 book cannot establish a migration fence or create fresh spending authority',async()=>{
 const item=await longRights();
 const storage={...item.storage,async read(){return null;},async compareAndSwap(){assert.fail('missing v1 book must never be created');}};
 await assert.rejects(enableEditorialArticleDedupe(storage,item.config,'a'.repeat(64),NOW+360000,item.clock),
  {code:'TRANSLATION_STORAGE_UNAVAILABLE'});
});
