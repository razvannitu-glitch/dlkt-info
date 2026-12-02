import test from 'node:test';
import assert from 'node:assert/strict';
import {createEditorialTranslationService} from '../.build/src/iceo/editorial-translation-service.js';
import {editorialTranslationFieldHash} from '../.build/src/iceo/editorial-translation.js';
import {NOW,iso,sha,fixture,original,grant,providerReply,deferred,until} from './fixtures/editorial-translation.mjs';

const service=(item,provider,patch={})=>createEditorialTranslationService(item.env,{corpus:item.corpus,storage:item.storage,now:item.clock,provider,...patch});
const callsProvider=()=>{const calls=[];return {calls,async translate(request,signal){calls.push({request,signal});return providerReply(request);}};};

test('disabled and incomplete configuration touches no resolver, storage or provider',()=>{
 const unexpected=()=>assert.fail('Disabled service must not access dependencies');
 const dependencies={get corpus(){unexpected();},get storage(){unexpected();},get provider(){unexpected();}};
 assert.equal(createEditorialTranslationService({},dependencies),null);
 assert.equal(createEditorialTranslationService({DLKT_INFO_TRANSLATION_ENABLED:'1'},dependencies),null);
});

test('both public source kinds resolve exact identities and share validated private cached output without changing originals',async()=>{
 for(const kind of ['global','local']){
  const item=await fixture({kind}),provider=callsProvider(),reader=service(item,provider),before=JSON.stringify(item.source);
  assert.ok(reader);const first=await reader.read(item.query),second=await reader.read(item.query);
  assert.equal(first.status,'translated');assert.deepEqual(first,second);assert.equal(provider.calls.length,1);
  assert.equal(first.query.revision,kind==='global'?item.source.card.contentHash:item.source.card.news.documentHash);
  assert.equal(first.key,item.request.key);assert.equal(first.provider,'google-basic-v2-nmt');
  assert.equal(JSON.stringify(first).includes(item.approval.evidenceUrl),false);assert.equal(Object.hasOwn(first,'decisionId'),false);
  assert.equal(JSON.stringify(item.source),before);assert.ok(item.lookups.length>=6);
  for(const lookup of item.lookups){
   assert.deepEqual(lookup.reference,{id:item.query.id,revision:item.query.revision,...(kind==='local'?{cityId:item.query.cityId}:{})});
   assert.equal(lookup.epoch,item.query.epoch);
  }
  assert.equal((await item.budget()).charges.length,1);
 }
});

test('same-language known original is readable without a provider attempt or provider budget debit',async()=>{
 const item=await fixture({grantPatch:{targetLanguage:'en'}}),provider=callsProvider(),reader=service(item,provider);
 const result=await reader.read(item.query);assert.equal(result.status,'original');assert.equal(result.provider,null);
 assert.deepEqual(result.fields,{title:item.source.card.title});assert.deepEqual(result.outcomes,{title:'original'});
 assert.equal(provider.calls.length,0);assert.equal((await item.budget()).charges.length,0);
 assert.equal(item.storage.list().some(value=>value.pathname.includes('/bucket-')),false);
});

test('explicit detection can return mixed fields with the original already in target language intact',async()=>{
 const item=await fixture({originalPatch:{title:'Un titlu in romana',summary:'An English excerpt.'},grantPatch:{detect:true,fields:['title','summary']}});
 const provider={async translate(request){return {...providerReply(request,{title:item.source.card.title,summary:'Un extras in romana.'},{title:'ro',summary:'en'}),
  outcomes:{title:'original',summary:'translated'}};}};
 const reply=await service(item,provider).read(item.query);
 assert.equal(reply.status,'translated');assert.deepEqual(reply.sourceLanguages,{title:'ro',summary:'en'});
 assert.deepEqual(reply.outcomes,{title:'original',summary:'translated'});assert.equal(reply.fields.title,item.source.card.title);
});

test('wrong revision, unavailable epoch, absent grants and changed originals never reach the provider',async()=>{
 const item=await fixture(),provider=callsProvider(),reader=service(item,provider);
 await assert.rejects(reader.read({...item.query,revision:'a'.repeat(64)}),{code:'TRANSLATION_SOURCE_UNAVAILABLE'});
 await assert.rejects(reader.read({...item.query,targetLanguage:'fr'}),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 const missing=service(item,provider,{corpus:{async lookup(_reference,epoch){assert.equal(epoch,'2');return null;}}});
 await assert.rejects(missing.read({...item.query,epoch:'2'}),{code:'TRANSLATION_SOURCE_UNAVAILABLE'});
 for(const grantList of [[],[{...grant(original()),transmissionApproved:false}],[grant(original()),grant(original())]]){
  const invalid=await fixture({registryPatch:{grants:grantList}});
  await assert.rejects(service(invalid,provider).read(invalid.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 }
 assert.equal(provider.calls.length,0);
 for(const kind of ['global','local']){
  const current=await fixture({kind}),reader=service(current,provider);
  await reader.read(current.query);const count=provider.calls.length;
  current.setSource(original(kind,{title:kind==='global'?'Changed original title':'Bucuresti: Metrorex publica programul liniei 99'}));
  await assert.rejects(reader.read(current.query),error=>['TRANSLATION_SOURCE_UNAVAILABLE','TRANSLATION_RIGHTS_UNAVAILABLE'].includes(error.code));
  assert.equal(provider.calls.length,count);
 }
});

test('two instances share one dispatch and the other reader receives a pending state',async()=>{
 const item=await fixture(),hold=deferred(),calls=[];
 const provider={async translate(request){calls.push(request);await hold.promise;return providerReply(request);}};
 const one=service(item,provider),two=service(item,provider);
 const all=Promise.allSettled([one.read(item.query),two.read(item.query)]);
 await until(()=>calls.length===1);hold.resolve();const results=await all;
 assert.equal(results.filter(value=>value.status==='fulfilled').length,1);
 assert.equal(results.find(value=>value.status==='rejected').reason.code,'TRANSLATION_PENDING');
 assert.equal(calls.length,1);assert.equal((await item.budget()).charges.length,1);
});

test('revocation during provider work prevents publication and never refunds or retries an uncertain paid attempt',async()=>{
 const item=await fixture();let calls=0;
 const provider={async translate(request){calls++;await item.replaceRights({...item.rights,revision:2});return providerReply(request);}};
 const reader=service(item,provider);await assert.rejects(reader.read(item.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 assert.equal(calls,1);assert.equal((await item.budget()).charges.length,1);
 await item.replaceRights(item.rights);
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});assert.equal(calls,1);
});

test('cached results still require current rights, current source and unexpired approvals on every read',async()=>{
 const item=await fixture(),provider=callsProvider(),reader=service(item,provider);
 await reader.read(item.query);await item.replaceRights({...item.rights,revision:2,grants:[]});
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 await item.replaceRights(item.rights);item.setSource(null);
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_SOURCE_UNAVAILABLE'});
 item.setSource(item.source);item.advance(120000);
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 assert.equal(provider.calls.length,1);
});

test('rights are checked again after cache commit; a private candidate is never proof of publication',async()=>{
 const item=await fixture(),provider=callsProvider();let changed=false;
 const storage={read:(...args)=>item.storage.read(...args),create:(...args)=>item.storage.create(...args),
  async compareAndSwap(path,body,etag){
   const value=await item.storage.compareAndSwap(path,body,etag);
   if(!changed&&path.includes('/bucket-')&&JSON.parse(body).entries.some(entry=>entry.state==='complete')){
    changed=true;await item.replaceRights({...item.rights,revision:2});
   }
   return value;
  }};
 const reader=service(item,provider,{storage});
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});assert.equal(changed,true);assert.equal(provider.calls.length,1);
 const bucket=JSON.parse(item.storage.list().find(value=>value.pathname.includes('/bucket-')).body);
 assert.equal(bucket.entries[0].state,'complete');
 await item.replaceRights(item.rights);assert.equal((await reader.read(item.query)).status,'translated');assert.equal(provider.calls.length,1);
});

test('unchanged names are withheld until a current exact human review exists; cached bytes can then be reused without spending again',async()=>{
 const item=await fixture({originalPatch:{title:'DLKT'}});let calls=0;
 const provider={async translate(request){calls++;return {...providerReply(request,{title:'DLKT'}),outcomes:{title:'unchanged'}};}};
 const reader=service(item,provider);
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_OUTPUT_REJECTED'});
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_OUTPUT_REJECTED'});assert.equal(calls,1);
 const human={requestKey:item.request.key,field:'title',outputHash:editorialTranslationFieldHash('title','DLKT'),decisionId:'fixture-human-review',
  reviewerId:'fixture-reviewer',reason:'proper-name',reviewedAt:iso(NOW-1000),expiresAt:iso(NOW+60000),approved:true};
 const reviewed={...item.rights,revision:2,unchangedReviews:[human]};await item.replaceRights(reviewed);
 const env={...item.env,DLKT_INFO_TRANSLATION_REGISTRY_SHA256:sha(JSON.stringify(reviewed))};
 const current=createEditorialTranslationService(env,{corpus:item.corpus,storage:item.storage,provider,now:item.clock});
 const reply=await current.read(item.query);assert.equal(reply.status,'reviewed');assert.equal(reply.fields.title,'DLKT');assert.equal(calls,1);
});

test('late dispatch storage or source revalidation cannot send after the reserved deadline',async()=>{
 const item=await fixture(),provider=callsProvider();
 const storage={read:(...args)=>item.storage.read(...args),create:(...args)=>item.storage.create(...args),
  async compareAndSwap(path,body,etag){
   const result=await item.storage.compareAndSwap(path,body,etag);
   if(path.includes('/bucket-')&&JSON.parse(body).entries.some(entry=>entry.state==='dispatched'))item.advance(16000);
   return result;
  }};
 await assert.rejects(service(item,provider,{storage}).read(item.query),{code:'TRANSLATION_SOURCE_UNAVAILABLE'});
 assert.equal(provider.calls.length,0);assert.equal((await item.budget()).charges.length,1);
});

test('client cancellation rejects immediately and ignored abort cannot publish or reissue provider work',async()=>{
 const item=await fixture(),hold=deferred(),controller=new AbortController();let calls=0,signal;
 const provider={async translate(request,received){calls++;signal=received;await hold.promise;return providerReply(request);}};
 const reader=service(item,provider),pending=reader.read(item.query,controller.signal);
 const rejected=assert.rejects(pending,{code:'TRANSLATION_TIMEOUT'});
 await until(()=>calls===1);controller.abort();await rejected;assert.equal(signal.aborted,true);
 hold.resolve();await until(()=>item.storage.list().some(value=>value.pathname.includes('/bucket-')&&JSON.parse(value.body).entries[0].state==='failed'));
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_TIMEOUT'});assert.equal(calls,1);
});

test('an ambiguous committed cache write is unavailable first and can be verified on a later read without another provider attempt',async()=>{
 const item=await fixture(),provider=callsProvider();let uncertain=true;
 const storage={read:(...args)=>item.storage.read(...args),create:(...args)=>item.storage.create(...args),
  async compareAndSwap(path,body,etag){
   const result=await item.storage.compareAndSwap(path,body,etag);
   if(uncertain&&path.includes('/bucket-')&&JSON.parse(body).entries.some(entry=>entry.state==='complete')){
    uncertain=false;throw Error('Connection lost after cache commit');
   }
   return result;
  }};
 const reader=service(item,provider,{storage});
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 assert.equal(provider.calls.length,1);
 assert.equal((await reader.read(item.query)).status,'translated');assert.equal(provider.calls.length,1);
 assert.equal((await item.budget()).charges.length,1);
});

test('membership lost or grant expired while provider work runs cannot publish eventual output',async()=>{
 for(const kind of ['global','local']){
  const item=await fixture({kind});let calls=0;
  const provider={async translate(request){calls++;item.setSource(null);return providerReply(request);}};
  await assert.rejects(service(item,provider).read(item.query),{code:'TRANSLATION_SOURCE_UNAVAILABLE'});assert.equal(calls,1);
 }
 const item=await fixture({grantPatch:{expiresAt:iso(NOW+13000)}});
 const provider={async translate(request){item.advance(14000);return providerReply(request);}};
 await assert.rejects(service(item,provider).read(item.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 assert.equal((await item.budget()).charges.length,1);
});

test('overall service deadline rejects a provider ignoring cancellation without requiring caller abort',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const item=await fixture(),hold=deferred();let signal,calls=0;
 const provider={async translate(request,received){signal=received;calls++;await hold.promise;return providerReply(request);}};
 const pending=service(item,provider).read(item.query),rejection=assert.rejects(pending,{code:'TRANSLATION_TIMEOUT'});
 await until(()=>calls===1);t.mock.timers.tick(40000);await rejection;assert.equal(signal.aborted,true);
 hold.resolve();await until(()=>item.storage.list().some(value=>value.pathname.includes('/bucket-')&&JSON.parse(value.body).entries[0].state==='failed'));
 assert.equal((await item.budget()).charges.length,1);assert.equal(calls,1);
});
