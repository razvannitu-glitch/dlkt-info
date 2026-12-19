import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {activateEditorialArticleDedupeFromLive,editorialLiveCutoverConfirmation} from '../.build/src/iceo/editorial-translation-cutover-operator.js';
import {editorialCutoverStatement} from '../.build/src/iceo/editorial-translation-cutover.js';
import {enableEditorialArticleDedupe,EditorialTranslationStore} from '../.build/src/iceo/editorial-translation-store.js';
import {createEditorialTranslationService} from '../.build/src/iceo/editorial-translation-service.js';
import {EditorialTranslationError} from '../.build/src/iceo/editorial-translation-contracts.js';
import {paidEditorialArticle} from '../.build/src/iceo/editorial-translation.js';
import {NOW,iso,sha,hash,fixture,providerReply,original,grant,registry,configuration} from './fixtures/editorial-translation.mjs';
import {prepareAuthorizedEditionReadings,reusePreparedEditionReadings} from '../../scripts/prepare-reviewed-readings.mjs';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';
import {LOCALES} from '../.build/src/i18n/locale.js';

const HOUR=3600000;
const reader=(item,provider,patch={})=>createEditorialTranslationService(item.env,{storage:item.storage,corpus:item.corpus,now:item.clock,provider,observeFailure:()=>{},...patch});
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
 await enableEditorialArticleDedupe(item.storage,item.config,sha(raw.body),cutover,item.clock,'freeze-historic');
 await enableEditorialArticleDedupe(item.storage,item.config,sha(raw.body),cutover,item.clock,'freeze-historic');
 await assert.rejects(enableEditorialArticleDedupe(item.storage,item.config,sha(raw.body),cutover+1,item.clock));
 const after=await item.budget();assert.deepEqual(after,{...before,version:'dlkt-editorial-budget-2',cutoverAt:cutover,coverage:null,tombstones:{}});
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
 const book=await item.budget();assert.equal(Object.keys(book.tombstones).length,1);
 assert.equal(Object.values(book.tombstones)[0],Date.parse(item.source.card.date)+24*HOUR);
 assert.equal(book.counters.find(entry=>entry.key.startsWith('M:')).providers,1);
 assert.ok(!JSON.stringify(book).includes(first.fields.title));
});
test('ambiguous supplier failures and absent results stay terminal after source refresh and cross-instance reads',async()=>{
 const item=await longRights();await beforeStory(item);
 const provider={calls:0,async translate(){this.calls++;throw new EditorialTranslationError('TRANSLATION_PROVIDER_TIMEOUT');}};
 await assert.rejects(reader(item,provider).read(item.query),{code:'TRANSLATION_PROVIDER_TIMEOUT'});
 item.advance(HOUR+5000);item.setSource(original('global',{observedAt:iso(item.clock()-500)}));
 await assert.rejects(reader(item,provider).read(item.query),{code:'TRANSLATION_PROVIDER_TIMEOUT'});
 assert.equal(provider.calls,1);assert.equal(Object.keys((await item.budget()).tombstones).length,1);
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
 const store=new EditorialTranslationStore(item.storage,item.config,item.clock),{cutoverAt}=await store.permitRead();
 const paid=paidEditorialArticle(item.source,item.request,[NOW+60000]);assert.ok(paid);
 const scope={cutoverAt,publishedAt:paid.publishedAt,chargeUntil:paid.chargeUntil},first=await store.claim(paid.key,19,paid.outputUntil,scope);
 await store.dispatch(first.reservation);await store.complete(first.reservation,{example:'private response'});
 item.advance(61000);
 await assert.rejects(store.claim(paid.key,19,NOW+120000,scope),{code:'TRANSLATION_PREVIOUS_ATTEMPT'});
 const book=await item.budget();assert.equal(book.charges.length,1);assert.equal(book.tombstones[paid.key],paid.chargeUntil);
 assert.equal(item.storage.list().some(record=>record.body.includes('private response')),false);
});
test('a missing v1 book cannot establish a migration fence or create fresh spending authority',async()=>{
 const item=await longRights();
 const storage={...item.storage,async read(){return null;},async compareAndSwap(){assert.fail('missing v1 book must never be created');}};
 await assert.rejects(enableEditorialArticleDedupe(storage,item.config,'a'.repeat(64),NOW+360000,item.clock),
  {code:'TRANSLATION_STORAGE_UNAVAILABLE'});
});

function signedAudit(item,raw,cutover,receipts,keys){
 const audit={originals:[item.source],receipts};
 const evidence=editorialCutoverStatement(item.config,sha(raw.body),cutover,audit);
 return {audit:{...audit,signature:sign(null,Buffer.from(evidence),keys.privateKey).toString('base64')},
  trustedPublicKey:keys.publicKey.export({format:'pem',type:'spki'}).toString()};
}
async function addTarget(item,code){
 const document={...item.rights,grants:[...item.rights.grants,{...item.approval,targetLanguage:code}]};
 await item.replaceRights(document);item.rights=document;
 item.env.DLKT_INFO_TRANSLATION_REGISTRY_SHA256=sha(JSON.stringify(document));
 item.config=configuration(item.env);
}
test('signed whole-month coverage carries the exact paid output across observations and clears previously untouched targets',async()=>{
 const item=await longRights(),provider=supplier();
 await addTarget(item,'fr');
 const ro=await reader(item,provider).read(item.query);
 const broken={calls:0,async translate(){this.calls++;throw new EditorialTranslationError('TRANSLATION_PROVIDER_TIMEOUT');}};
 await assert.rejects(reader(item,broken).read({...item.query,targetLanguage:'fr'}),{code:'TRANSLATION_PROVIDER_TIMEOUT'});
 const entries=item.storage.list().filter(record=>record.pathname.includes('/bucket-')).flatMap(record=>JSON.parse(record.body).entries);
 const raw=await item.storage.read(item.budgetPath),book=JSON.parse(raw.body),cutover=NOW+360000,keys=generateKeyPairSync('ed25519');
 const receipts=book.charges.map(charge=>({charge,entry:entries.find(entry=>entry.key===charge.key)}));
 const activate=review=>enableEditorialArticleDedupe(item.storage,item.config,sha(raw.body),cutover,item.clock,review);
 await assert.rejects(activate(),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 for(const invalid of [receipts.slice(0,1),[receipts[0],receipts[0]],receipts.map((r,i)=>i?{...r,charge:{...r.charge,codepoints:r.charge.codepoints+1}}:r)]){
  await assert.rejects(activate(signedAudit(item,raw,cutover,invalid,keys)),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 }
 const proof=signedAudit(item,raw,cutover,receipts,keys);
 await assert.rejects(activate({...proof,audit:{...proof.audit,signature:'A'.repeat(86)+'=='}}),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 assert.equal((await item.storage.read(item.budgetPath)).body,raw.body);
 await activate(proof);await activate(proof);
 const after=await item.budget();assert.deepEqual(after.counters,book.counters);assert.deepEqual(after.charges,book.charges);
 assert.equal(Object.keys(after.tombstones).length,2);assert.ok(after.coverage?.evidenceHash);
 item.advance(HOUR+5000);item.setSource(original('global',{observedAt:iso(item.clock()-500)}));
 const replay=await reader(item,provider).read(item.query);assert.notEqual(replay.key,ro.key);assert.deepEqual(replay.fields,ro.fields);
 await assert.rejects(reader(item,broken).read({...item.query,targetLanguage:'fr'}),{code:'TRANSLATION_PREVIOUS_ATTEMPT'});
 assert.equal(provider.calls,1);assert.equal(broken.calls,1);
 await addTarget(item,'it');
 const untouched=await reader(item,provider).read({...item.query,targetLanguage:'it'});
 assert.equal(untouched.status,'translated');assert.equal(provider.calls,2);
 assert.equal((await item.budget()).counters.find(entry=>entry.key.startsWith('M:')).providers,3);
});
test('the private budget supports all 4,320 one-per-minute slots for a three-day publication window',async()=>{
 const item=await longRights();await beforeStory(item);
 const raw=await item.storage.read(item.budgetPath),book=JSON.parse(raw.body);
 for(let i=0;i<4319;i++)book.tombstones[sha('audited-prior-'+i)]=NOW+3*86400000-i;
 const body=JSON.stringify(book);assert.ok(Buffer.byteLength(body)<900000);
 await item.storage.compareAndSwap(item.budgetPath,body,raw.etag);
 const store=new EditorialTranslationStore(item.storage,item.config,item.clock),{cutoverAt}=await store.permitRead(),key=sha('final-slot');
 const scope={cutoverAt,publishedAt:NOW-1000,chargeUntil:NOW+3*86400000-1000};
 const owned=await store.claim(key,6,NOW+60000,scope);assert.equal(owned.state,'owned');
 assert.equal(Object.keys((await item.budget()).tombstones).length,4320);
 assert.ok(item.storage.list().some(record=>record.pathname.endsWith('/paid/'+key+'.json')));
});

test('live-only operator reads private original receipts, checks the whole census, and is idempotent without signing setup',async()=>{
 const item=await longRights(),provider=supplier();await reader(item,provider).read(item.query);
 const cutover=NOW+360000,env={...item.env,DLKT_INFO_TRANSLATION_DEDUPE_ENABLED:'1',DLKT_INFO_TRANSLATION_DEDUPE_CUTOVER_MS:String(cutover),
  DLKT_INFO_TRANSLATION_DEDUPE_CONFIRM:editorialLiveCutoverConfirmation(item.config,cutover)};
 const deps={storage:item.storage,corpus:item.corpus,now:item.clock};
 assert.equal(await activateEditorialArticleDedupeFromLive({},{}),null);
 await assert.rejects(activateEditorialArticleDedupeFromLive({...env,DLKT_INFO_TRANSLATION_DEDUPE_CONFIRM:'wrong'},deps));
 const first=await activateEditorialArticleDedupeFromLive(env,deps);assert.equal(first.retainedIdentities,1);
 const snapshot=JSON.stringify(item.storage.list());const second=await activateEditorialArticleDedupeFromLive(env,deps);
 assert.deepEqual(first,second);assert.equal(JSON.stringify(item.storage.list()),snapshot);
 assert.equal(provider.calls,1);
});
test('live-only operator cannot infer an empty census from physically missing prior debit rows',async()=>{
 const item=await longRights();await reader(item,supplier()).read(item.query);
 const raw=await item.storage.read(item.budgetPath),book=JSON.parse(raw.body);
 book.charges=[];const missing=JSON.stringify(book);await item.storage.compareAndSwap(item.budgetPath,missing,raw.etag);
 const cutover=NOW+360000,env={...item.env,DLKT_INFO_TRANSLATION_DEDUPE_ENABLED:'1',DLKT_INFO_TRANSLATION_DEDUPE_CUTOVER_MS:String(cutover),
 DLKT_INFO_TRANSLATION_DEDUPE_CONFIRM:editorialLiveCutoverConfirmation(item.config,cutover)};
 await assert.rejects(activateEditorialArticleDedupeFromLive(env,{storage:item.storage,corpus:item.corpus,now:item.clock}),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 assert.equal((await item.storage.read(item.budgetPath)).body,missing);
});

test('an explicitly pinned private v1 snapshot restores a completed result after both original debit and cache rows were compacted',async()=>{
 const item=await longRights(),provider=supplier(),first=await reader(item,provider).read(item.query);
 const initial=await item.storage.read(item.budgetPath);
 const buckets=item.storage.list().filter(record=>record.pathname.includes('/bucket-'));
 const captured=record=>({path:record.pathname,etag:record.etag,sha256:sha(record.body),raw:record.body});
 const archive=JSON.stringify({schema:'dlkt-editorial-before-paid-identity-v1',book:captured(initial),buckets:buckets.map(captured)});
 const pin=sha(archive),root=item.budgetPath.slice(0,-'/ledger.json'.length);
 await item.storage.create(root+'/migration-evidence/'+pin+'.json',archive);
 item.advance(HOUR+1000);item.setSource(original('global',{observedAt:iso(item.clock()-500)}));
 for(const bucket of buckets)await item.storage.compareAndSwap(bucket.pathname,JSON.stringify({...JSON.parse(bucket.body),entries:[]}),bucket.etag);
 const compacted=JSON.stringify({...JSON.parse(initial.body),updatedAt:item.clock(),charges:[]});
 await item.storage.compareAndSwap(item.budgetPath,compacted,initial.etag);
 const cutover=item.clock()+360000,env={...item.env,DLKT_INFO_TRANSLATION_DEDUPE_ENABLED:'1',DLKT_INFO_TRANSLATION_DEDUPE_CUTOVER_MS:String(cutover),
  DLKT_INFO_TRANSLATION_DEDUPE_ARCHIVE_SHA256:pin,DLKT_INFO_TRANSLATION_DEDUPE_CONFIRM:editorialLiveCutoverConfirmation(item.config,cutover,pin)};
 const receipt=await activateEditorialArticleDedupeFromLive(env,{storage:item.storage,corpus:item.corpus,now:item.clock});
 assert.equal(receipt.retainedIdentities,1);assert.deepEqual((await item.budget()).charges,[]);
 const reused=await reader(item,provider).read(item.query);
 assert.deepEqual(reused.fields,first.fields);assert.notEqual(reused.key,first.key);assert.equal(provider.calls,1);
});

test('a newly reviewed article published before cutover remains readable even when never enumerated in the historical rights snapshot',async()=>{
 const item=await longRights(),provider=supplier();await reader(item,provider).read(item.query);
 const cutover=NOW+360000,env={...item.env,DLKT_INFO_TRANSLATION_DEDUPE_ENABLED:'1',DLKT_INFO_TRANSLATION_DEDUPE_CUTOVER_MS:String(cutover),
  DLKT_INFO_TRANSLATION_DEDUPE_CONFIRM:editorialLiveCutoverConfirmation(item.config,cutover)};
 await activateEditorialArticleDedupeFromLive(env,{storage:item.storage,corpus:item.corpus,now:item.clock});
 const url='https://www.ecb.europa.eu/press/pr/date/2026/html/editorial-second-fixture.en.html';
 const second=original('global',{id:hash(url).slice(0,24),identity:url,sourceUrl:url,title:'A second independently reviewed report',
  date:iso(NOW-600000),observedAt:iso(NOW-500)});
 const permission=grant(second,{now:NOW,expiresAt:iso(NOW+HOUR)});
 const rights={...item.rights,grants:[...item.rights.grants,permission]};
 await item.replaceRights(rights);item.env.DLKT_INFO_TRANSLATION_REGISTRY_SHA256=sha(JSON.stringify(rights));item.setSource(second);
 const query={...item.query,id:permission.cardId,revision:permission.revision};
 const result=await reader(item,provider).read(query);assert.equal(result.status,'translated');
 await reader(item,provider).read(query);assert.equal(provider.calls,2);
 assert.equal((await item.budget()).counters.find(entry=>entry.key.startsWith('M:')).providers,2);
});

for(const missing of ['unspent','charged'])test('live operator with an unavailable '+missing+' exact original reconciles only proven spend',async()=>{
 const item=await longRights(),provider=supplier();await reader(item,provider).read(item.query);
 const url='https://www.ecb.europa.eu/press/pr/date/2026/html/editorial-missing-fixture.en.html';
 const other=original('global',{id:hash(url).slice(0,24),identity:url,sourceUrl:url,title:'A distinct reviewed original'});
 const approved=grant(other,{now:NOW,expiresAt:iso(NOW+HOUR)});
 const rights={...item.rights,grants:[...item.rights.grants,approved]};
 await item.replaceRights(rights);item.env.DLKT_INFO_TRANSLATION_REGISTRY_SHA256=sha(JSON.stringify(rights));
 const cutover=NOW+360000,env={...item.env,DLKT_INFO_TRANSLATION_DEDUPE_ENABLED:'1',DLKT_INFO_TRANSLATION_DEDUPE_CUTOVER_MS:String(cutover),
  DLKT_INFO_TRANSLATION_DEDUPE_CONFIRM:editorialLiveCutoverConfirmation(configuration(item.env),cutover)};
 const corpus={async lookup(reference){
  if(reference.id===item.approval.cardId)return missing==='charged'?null:item.source;
  assert.equal(reference.id,approved.cardId);return missing==='unspent'?null:other;
 }};
 const before=await item.storage.read(item.budgetPath),activate=()=>activateEditorialArticleDedupeFromLive(env,{storage:item.storage,corpus,now:item.clock});
 if(missing==='charged'){
  await assert.rejects(activate(),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
  assert.equal((await item.storage.read(item.budgetPath)).etag,before.etag);
  assert.equal((await item.storage.read(item.budgetPath)).body,before.body);
 }else{
  const receipt=await activate();assert.equal(receipt.retainedIdentities,1);
  const after=await item.budget();assert.deepEqual(after.charges,JSON.parse(before.body).charges);
  assert.deepEqual(after.counters,JSON.parse(before.body).counters);
  assert.deepEqual(await activate(),receipt);
 }
 assert.equal(provider.calls,1);
});

test('prepared paid reading survives reobservation without starting another supplier attempt',async()=>{
 const title='The city council approved a new public transport plan after a lengthy debate on Tuesday.';
 const summary='Local residents will receive additional public transport services under the new investment programme.';
 const fields={title:'Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.',
  summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.'};
 const ends=iso(NOW+6*HOUR);
 const item=await fixture({originalPatch:{title,summary},grantPatch:{fields:['title','summary'],expiresAt:ends},
  registryPatch:{expiresAt:ends,provider:{...registry(configuration(),[]).provider,expiresAt:ends}}});
 await beforeStory(item);
 const provider={calls:0,async translate(request){this.calls++;return providerReply(request,fields);}};
 const service=reader(item,provider);
 assert.equal(await service.readPrepared(item.query),null);
 assert.equal(provider.calls,0);assert.equal((await item.budget()).charges.length,0);
 const first=await service.read(item.query);
 assert.deepEqual(await service.readPrepared(item.query),first);
 const originalRecords=item.storage.list().filter(record=>record.pathname.includes('/paid/'));
 assert.equal(originalRecords.length,1);
 item.advance(HOUR+5000);
 await assert.rejects(service.readPrepared(item.query),{code:'TRANSLATION_SOURCE_UNAVAILABLE'});
 item.setSource(original('global',{title,summary,observedAt:iso(item.clock()-500)}));
 const prepared=await service.readPrepared(item.query);
 assert.ok(prepared);assert.notEqual(prepared.key,first.key);assert.deepEqual(prepared.fields,fields);
 assert.deepEqual(item.storage.list().filter(record=>record.pathname.includes('/paid/')),originalRecords);
 const book=await item.budget();
 assert.equal(provider.calls,1);assert.equal(Object.keys(book.tombstones).length,1);
 assert.equal(book.counters.find(entry=>entry.key.startsWith('M:')).providers,1);
});

const preparationOriginal={
 title:'The city council approved a new public transport plan after a lengthy debate on Tuesday.',
 summary:'Local residents will receive additional public transport services under the new investment programme.',
};
const preparationFields={
 title:'Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.',
 summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.',
};
async function preparationFixture(fields=['title','summary'],patch={},envPatch={}){
 const ends=iso(NOW+6*HOUR);
 return fixture({originalPatch:{...preparationOriginal,...patch},grantPatch:{fields,expiresAt:ends},envPatch,
  registryPatch:{expiresAt:ends,provider:{...registry(configuration(),[]).provider,expiresAt:ends}}});
}
const preparationProvider=()=>({calls:0,async translate(request){this.calls++;return providerReply(request,preparationFields);}});
test('ICEO 2 proactive preparation requires the stable paid fence and shares one authorized charge with ordinary readers after reobservation',async()=>{
 const item=await preparationFixture(),provider=preparationProvider(),source=reader(item,provider);
 await assert.rejects(source.prepareAuthorized(item.query,undefined,item.source.card.contentHash),{code:'TRANSLATION_DISABLED'});
 assert.equal(provider.calls,0);assert.equal((await item.budget()).charges.length,0);
 // Test fixture only: enable the existing stable paid identity before the story.
 await beforeStory(item);
 const service=reader(item,provider);
 await assert.rejects(service.prepareAuthorized(item.query,undefined,'bad'),{code:'TRANSLATION_INVALID_REQUEST'});
 await assert.rejects(service.prepareAuthorized(item.query,undefined,'a'.repeat(64)),{code:'TRANSLATION_SOURCE_UNAVAILABLE'});
 assert.equal(provider.calls,0);
 const prepared=await service.prepareAuthorized(item.query,undefined,item.source.card.contentHash);
 assert.ok(prepared);assert.deepEqual(prepared.fields,preparationFields);
 assert.deepEqual(await service.readPrepared(item.query,undefined,item.source.card.contentHash),prepared);
 assert.deepEqual(await service.read(item.query),prepared);assert.equal(provider.calls,1);
 item.advance(HOUR+5000);const updated=original('global',{...preparationOriginal,observedAt:iso(item.clock()-500)});
 item.setSource(updated);assert.equal(updated.card.contentHash,item.source.card.contentHash);
 const next=await service.prepareAuthorized(item.query,undefined,updated.card.contentHash);
 assert.ok(next);assert.notEqual(next.key,prepared.key);assert.deepEqual(next.fields,prepared.fields);
 assert.equal(provider.calls,1);const book=await item.budget();
 assert.equal(book.counters.find(entry=>entry.key.startsWith('M:')).providers,1);
 assert.equal(Object.keys(book.tombstones).length,1);
});
test('ICEO 2 proactive preparation does not buy partial or repeated fields',async()=>{
 for(const item of [await preparationFixture(['title']),await preparationFixture(['title','summary'],{summary:preparationOriginal.title})]){
  const provider=preparationProvider();await beforeStory(item);
  assert.equal(await reader(item,provider).prepareAuthorized(item.query,undefined,item.source.card.contentHash),null);
  assert.equal(provider.calls,0);assert.equal((await item.budget()).charges.length,0);
  assert.equal(Object.keys((await item.budget()).tombstones).length,0);
 }
});
test('ICEO 2 private preparation connects the exact captured edition to the existing paid cache, without publication or another service',async()=>{
 const item=await preparationFixture(),provider=preparationProvider();await beforeStory(item);
 const service=reader(item,provider);
 const page=await new NewsPageService(new CorpusMemoryStore([epoch([item.source.card],[],{now:NOW})]),'fixture-edition-signing-key-not-used-in-production-12345',item.clock)
  .read({language:'ro',sourceScope:'all',cityId:null,countryCode:'RO',filter:'all',cursor:null});
 const catalogue={version:1,locale:'ro',rows:[]},before=JSON.stringify(page);
 assert.equal((await reusePreparedEditionReadings([page],'ro',catalogue,service,{clock:item.clock})).prepared.length,0);
 assert.equal(provider.calls,0);
 const result=await prepareAuthorizedEditionReadings([page],'ro',catalogue,service,{clock:item.clock});
 assert.equal(result.mode,'private-authorized');assert.equal(result.prepared.length,1);assert.equal(result.attempts,1);
 assert.deepEqual(result.prepared[0].reading.fields,preparationFields);
 assert.equal(result.prepared[0].reading.provider,'google-basic-v2-nmt');
 assert.equal(result.prepared[0].contentHash,item.source.card.contentHash);
 assert.equal((await reusePreparedEditionReadings([page],'ro',catalogue,service,{clock:item.clock})).prepared.length,1);
 assert.equal(provider.calls,1);assert.equal(JSON.stringify(page),before);
 const cancelled=await prepareAuthorizedEditionReadings([page],'ro',catalogue,service,{clock:item.clock,signal:AbortSignal.abort()});
 assert.equal(cancelled.attempts,0);assert.equal(cancelled.prepared.length,0);assert.equal(cancelled.deferred.length,1);
 await assert.rejects(prepareAuthorizedEditionReadings([page],'ro',catalogue,service,{clock:item.clock,maxReads:5}),/Invalid authorized preparation configuration/);
 assert.equal(provider.calls,1);
});

test('scheduled preparation is disabled by default, uses the committed epoch and shares exactly one paid identity when explicitly enabled in a fixture',async()=>{
 const item=await preparationFixture(),provider=preparationProvider();await beforeStory(item);
 const committed=epoch([item.source.card],[],{now:NOW}),before=JSON.stringify(committed);
 const active=new AbortController().signal;
 assert.equal(await reader(item,provider).prepareCommittedCorpus(committed,1,NOW+65000,active),'disabled');
 assert.equal(provider.calls,0);assert.equal(item.lookups.length,0);
 item.env.DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION='1';
 const service=reader(item,provider);
 assert.equal(await service.prepareCommittedCorpus(committed,1,NOW+40000,active),'deferred');
 assert.equal(await service.prepareCommittedCorpus(committed,1,NOW+65000,AbortSignal.abort()),'deferred');
 assert.equal(await service.prepareCommittedCorpus({...committed,digest:'a'.repeat(64)},1,NOW+65000,active),'deferred');
 assert.equal(provider.calls,0);assert.equal(item.lookups.length,0);
 assert.equal(await service.prepareCommittedCorpus(committed,1,NOW+65000,active),'prepared');
 assert.equal(provider.calls,1);assert.ok(item.lookups.every(entry=>entry.epoch===committed.epoch));
 assert.deepEqual((await service.readPrepared(item.query,undefined,item.source.card.contentHash)).fields,preparationFields);
 assert.equal(await service.prepareCommittedCorpus(committed,2,NOW+65000,active),'prepared');
 assert.equal(provider.calls,1);assert.equal((await item.budget()).counters.find(entry=>entry.key.startsWith('M:')).providers,1);
 assert.equal(JSON.stringify(committed),before);
});

test('scheduled preparation never dispatches without a full pair, an exact grant or the stable paid fence',async()=>{
 const active=new AbortController().signal;
 for(const [item,expected] of [[await preparationFixture(['title']),'no-eligible-pair'],[await preparationFixture(['title','summary'],{summary:preparationOriginal.title}),'no-eligible-pair']]){
  item.env.DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION='1';await beforeStory(item);
  const provider=preparationProvider(),service=reader(item,provider);
  assert.equal(await service.prepareCommittedCorpus(epoch([item.source.card],[],{now:NOW}),1,NOW+65000,active),expected);
  assert.equal(provider.calls,0);assert.equal(item.lookups.length,0);
 }
 const item=await preparationFixture(),provider=preparationProvider();item.env.DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION='1';
 const service=reader(item,provider),other=original('global',{...preparationOriginal,title:preparationOriginal.title+' Updated.'});
 assert.equal(await service.prepareCommittedCorpus(epoch([other.card],[],{now:NOW}),1,NOW+65000,active),'no-eligible-pair');
 await assert.rejects(service.prepareCommittedCorpus(epoch([item.source.card],[],{now:NOW}),1,NOW+65000,active),{code:'TRANSLATION_DISABLED'});
 assert.equal(provider.calls,0);assert.equal((await item.budget()).charges.length,0);
});

test('scheduled preparation of an exact headline-only original shares one durable approved title charge with cache and ordinary readers',async()=>{
 const item=await preparationFixture(['title'],{summary:undefined},{DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION:'1'});
 const committed=epoch([item.source.card],[],{now:NOW}),original=JSON.stringify(committed),diagnostics=[];
 const provider={calls:0,async translate(request){this.calls++;assert.deepEqual(request.input.fields,{title:preparationOriginal.title});return providerReply(request,{title:preparationFields.title});}};
 const active=new AbortController().signal,service=reader(item,provider,{observeScheduled:value=>diagnostics.push(value)});
 await assert.rejects(service.prepareCommittedCorpus(committed,1,NOW+65000,active),{code:'TRANSLATION_DISABLED'});
 assert.equal(provider.calls,0);await beforeStory(item);
 assert.equal(await service.prepareCommittedCorpus(committed,1,NOW+65000,active),'prepared-title');
 assert.equal(diagnostics.at(-1).titleGrantCandidates,1);assert.equal(diagnostics.at(-1).candidateTitlePairs,1);
 const reading=await service.readPrepared(item.query,undefined,item.source.card.contentHash,'headline');
 assert.deepEqual(reading.fields,{title:preparationFields.title});assert.deepEqual(reading.outcomes,{title:'translated'});
 assert.equal(await service.readPrepared(item.query,undefined,item.source.card.contentHash),null,'legacy strict pair reader declines headline-only');
 assert.deepEqual(await service.read(item.query),reading);
 assert.equal(await service.prepareCommittedCorpus(committed,2,NOW+65000,active),'prepared-title');
 assert.equal(provider.calls,1);assert.equal((await item.budget()).counters.find(entry=>entry.key.startsWith('M:')).providers,1);
 assert.equal(Object.keys((await item.budget()).tombstones).length,1);assert.equal(JSON.stringify(committed),original);
});

test('a summary authorization cannot be projected onto a headline-only source; headline mode also cannot translate a partial pair',async()=>{
 const item=await preparationFixture(['title'],{summary:undefined},{DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION:'1'});await beforeStory(item);
 const active=new AbortController().signal,committed=epoch([item.source.card],[],{now:NOW}),provider=preparationProvider();
 for(const fields of [['title','summary'],['summary']]){
  const rights={...item.rights,grants:[{...item.approval,fields}]};
  await item.replaceRights(rights);item.env.DLKT_INFO_TRANSLATION_REGISTRY_SHA256=sha(JSON.stringify(rights));
  const before=await item.budget(),service=reader(item,provider);
  assert.equal(await service.prepareCommittedCorpus(committed,1,NOW+65000,active),'no-eligible-pair');
  assert.equal(await service.readPrepared(item.query,undefined,item.source.card.contentHash,'headline'),null);
  assert.deepEqual(await item.budget(),before);assert.equal(item.lookups.length,0);assert.equal(provider.calls,0);
 }
 const pair=await preparationFixture(['title'],{},{DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION:'1'});await beforeStory(pair);
 assert.equal(await reader(pair,provider).readPrepared(pair.query,undefined,pair.source.card.contentHash,'headline'),null);
 assert.equal(provider.calls,0);
});

test('scheduled headline candidates that cannot make a new provider reading do not consume admissions',async()=>{
 const large=await preparationFixture(['title'],{summary:undefined},{DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION:'1',DLKT_INFO_TRANSLATION_MINUTE_CODEPOINT_LIMIT:'1'});
 const native=await preparationFixture(['title'],{summary:undefined},{DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION:'1'});
 const natural={...native.rights,grants:[{...native.approval,sourceLanguage:'ro'}]};
 await native.replaceRights(natural);native.env.DLKT_INFO_TRANSLATION_REGISTRY_SHA256=sha(JSON.stringify(natural));
 for(const item of [large,native]){
  await beforeStory(item);const before=await item.budget(),provider=preparationProvider();
  assert.equal(await reader(item,provider).prepareCommittedCorpus(epoch([item.source.card],[],{now:NOW}),1,NOW+65000,new AbortController().signal),'no-eligible-pair');
  assert.deepEqual(await item.budget(),before);assert.equal(item.lookups.length,0);assert.equal(provider.calls,0);
 }
});

test('scheduled preparation reports read quota deferral without a debit, corpus lookup or dispatch',async()=>{
 for(const [monthly,outcome] of [['1','deferred-read-month'],['5','deferred-rate']]){
  const item=await preparationFixture(['title','summary'],{}, {
   DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION:'1',DLKT_INFO_TRANSLATION_MONTHLY_READ_LIMIT:monthly,
   DLKT_INFO_TRANSLATION_MINUTE_READ_LIMIT:'1',DLKT_INFO_TRANSLATION_MINUTE_PROVIDER_REQUEST_LIMIT:'1',
  });
  await beforeStory(item);await new EditorialTranslationStore(item.storage,item.config,item.clock).permitRead();
  const provider=preparationProvider(),diagnostics=[],before=await item.budget();
  const service=reader(item,provider,{observeScheduled:value=>diagnostics.push(value)});
  assert.equal(await service.prepareCommittedCorpus(epoch([item.source.card],[],{now:NOW}),1,NOW+65000,new AbortController().signal),outcome);
  assert.deepEqual(await item.budget(),before);assert.equal(item.lookups.length,0);assert.equal(provider.calls,0);
  assert.deepEqual(diagnostics,[{outcome,registryExpiresAt:item.rights.expiresAt,registryGrants:1,fullPairGrantCandidates:1,titleGrantCandidates:0,
   candidateOriginals:1,candidatePairs:1,candidateTitlePairs:0,candidateLocales:1,checkedPairs:1,nativePairs:0,rejectedPairs:0}]);
 }
});

test('bounded schedule scanning cannot claim every supported locale was excluded when exact authority is ambiguous',async()=>{
 const item=await preparationFixture(['title','summary'],{},{DLKT_INFO_TRANSLATION_AUTONOMOUS_PREPARATION:'1'});await beforeStory(item);
 const grants=LOCALES.flatMap(({code})=>[{...item.approval,targetLanguage:code},{...item.approval,targetLanguage:code}]);
 const rights={...item.rights,grants};await item.replaceRights(rights);item.env.DLKT_INFO_TRANSLATION_REGISTRY_SHA256=sha(JSON.stringify(rights));
 const provider=preparationProvider(),diagnostics=[],before=await item.budget();
 const service=reader(item,provider,{observeScheduled:value=>diagnostics.push(value)});
 assert.equal(await service.prepareCommittedCorpus(epoch([item.source.card],[],{now:NOW}),Number.MAX_SAFE_INTEGER,NOW+65000,new AbortController().signal),'deferred-scan');
 assert.deepEqual(await item.budget(),before);assert.equal(item.lookups.length,0);assert.equal(provider.calls,0);
 assert.deepEqual(diagnostics,[{outcome:'deferred-scan',registryExpiresAt:item.rights.expiresAt,registryGrants:grants.length,fullPairGrantCandidates:grants.length,titleGrantCandidates:0,
  candidateOriginals:1,candidatePairs:LOCALES.length,candidateTitlePairs:0,candidateLocales:LOCALES.length,checkedPairs:16,nativePairs:0,rejectedPairs:16}]);
});
