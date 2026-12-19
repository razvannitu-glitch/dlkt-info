import test from 'node:test';
import assert from 'node:assert/strict';
import {createEditorialTranslationService,reportEditorialTranslationFailure} from '../.build/src/iceo/editorial-translation-service.js';
import {EditorialTranslationError} from '../.build/src/iceo/editorial-translation-contracts.js';
import {editorialTranslationFieldHash,normalizeEditorialTranslationSource} from '../.build/src/iceo/editorial-translation.js';
import {reusePreparedEditionReadings,prepareAuthorizedEditionReadings} from '../../scripts/prepare-reviewed-readings.mjs';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';
import {NOW,iso,sha,hash,fixture,original,grant,providerReply,deferred,until} from './fixtures/editorial-translation.mjs';

const service=(item,provider,patch={})=>createEditorialTranslationService(item.env,{corpus:item.corpus,storage:item.storage,now:item.clock,provider,observeFailure:()=>{},...patch});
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
  await assert.rejects(service(invalid,provider).read(invalid.query),{code:grantList.length?'TRANSLATION_RIGHTS_UNAVAILABLE':'TRANSLATION_NO_REVIEWED_GRANT'});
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

test('unapproved card, revision or language never debits the shared read budget or requests a corpus record',async()=>{
 const item=await fixture(),provider=callsProvider(),reader=service(item,provider);
 const before=await item.budget();
 for(const [patch,code] of [
  [{id:'a'.repeat(24)},'TRANSLATION_NO_REVIEWED_GRANT'],
  [{revision:'a'.repeat(64)},'TRANSLATION_SOURCE_UNAVAILABLE'],
  [{targetLanguage:'fr'},'TRANSLATION_RIGHTS_UNAVAILABLE'],
 ]){
  await assert.rejects(reader.read({...item.query,...patch}),{code});
 }
 assert.deepEqual(await item.budget(),before);
 assert.equal(item.lookups.length,0);
 assert.equal(provider.calls.length,0);
});

test('a reviewed single publication can grant named locales and only its licensed fields with exact current credits',async()=>{
 const url='https://globalvoices.org/2026/12/02/synthetic-fixture/';
 const patch={id:hash(url).slice(0,24),identity:url,sourceUrl:url,publisher:'Global Voices',topic:'world',sourceIds:['gv-world'],
  byline:'Written by Fixture Author',licenseUrl:'https://creativecommons.org/licenses/by/3.0/'};
 const source=original('global',patch),single=grant(source),{targetLanguage,...base}=single;
 const articleReview={type:'reviewed-open-text-v1',byline:patch.byline,sourceIds:patch.sourceIds,licenseUrl:patch.licenseUrl,exceptionsReviewed:true};
 const reviewed={...base,evidenceUrl:url,targetLanguages:['ro','it'],articleReview};
 const item=await fixture({originalPatch:patch,registryPatch:{grants:[reviewed]}});
 const provider=callsProvider(),reader=service(item,provider);
 for(const locale of reviewed.targetLanguages){
  const reply=await reader.read({...item.query,targetLanguage:locale});
  assert.equal(reply.query.targetLanguage,locale);
  assert.deepEqual(Object.keys(reply.fields),['title']);
 }
 assert.equal(provider.calls.length,2);
 assert.notEqual(provider.calls[0].request.key,provider.calls[1].request.key);
 await assert.rejects(reader.read({...item.query,targetLanguage:'fr'}),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 for(const change of [
  {targetLanguages:['*']},{targetLanguages:['ro','ro']},{targetLanguage},
  {evidenceUrl:'https://globalvoices.org/about/global-voices-attribution-policy/'},
  {articleReview:{...articleReview,byline:'Different author'}},{articleReview:{...articleReview,sourceIds:['gv-culture']}},
  {articleReview:{...articleReview,licenseUrl:'https://creativecommons.org/licenses/by-nd/4.0/'}},
  {articleReview:{...articleReview,exceptionsReviewed:false}},{publicationApproved:false},{fields:['body']},
 ]){
  const invalid=await fixture({originalPatch:patch,registryPatch:{grants:[{...reviewed,...change}]}});
  await assert.rejects(service(invalid,provider).read(invalid.query),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 }
 assert.equal(provider.calls.length,2);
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
 const item=await fixture(),provider=callsProvider(),failures=[];let uncertain=true;
 const storage={read:(...args)=>item.storage.read(...args),create:(...args)=>item.storage.create(...args),
  async compareAndSwap(path,body,etag){
   const result=await item.storage.compareAndSwap(path,body,etag);
   if(uncertain&&path.includes('/bucket-')&&JSON.parse(body).entries.some(entry=>entry.state==='complete')){
    uncertain=false;throw Error('private_api_key=fixture-secret https://private.example/source original text after cache commit');
   }
   return result;
  }};
 const reader=service(item,provider,{storage,observeFailure:failure=>failures.push(failure)});
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 assert.deepEqual(failures,[{phase:'service-complete',code:'TRANSLATION_STORAGE_UNAVAILABLE',providerInvoked:true}]);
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
 const item=await fixture(),hold=deferred(),failures=[];let signal,calls=0;
 const provider={async translate(request,received){signal=received;calls++;await hold.promise;return providerReply(request);}};
 const pending=service(item,provider,{observeFailure:failure=>failures.push(failure)}).read(item.query),rejection=assert.rejects(pending,{code:'TRANSLATION_TIMEOUT'});
 await until(()=>calls===1);t.mock.timers.tick(40000);await rejection;assert.equal(signal.aborted,true);
 assert.deepEqual(failures,[{phase:'service-provider',code:'TRANSLATION_TIMEOUT',providerInvoked:true}]);
 hold.resolve();await until(()=>item.storage.list().some(value=>value.pathname.includes('/bucket-')&&JSON.parse(value.body).entries[0].state==='failed'));
 assert.equal((await item.budget()).charges.length,1);assert.equal(calls,1);assert.equal(failures.length,1,'late cleanup does not emit a second service failure');
});

test('pre-provider failures distinguish registry source lookup and grant selection without serializing exception details',async()=>{
 const secret='private_api_key=fixture-secret https://private.example/source original text';let serialized=0;
 const raw=()=>Object.assign(Error(secret),{headers:{authorization:secret},cause:{body:secret},toJSON(){serialized++;throw Error('RAW_ERROR_SERIALIZED');}});
 for(const kind of ['registry','source','grant']){
  const item=await fixture(kind==='grant'?{registryPatch:{grants:[]}}:{}),provider=callsProvider(),failures=[];
  const patch={observeFailure:failure=>failures.push(failure)};
  if(kind==='registry')patch.storage={read:async()=>{throw raw();},create:(...args)=>item.storage.create(...args),compareAndSwap:(...args)=>item.storage.compareAndSwap(...args)};
  if(kind==='source')patch.corpus={lookup:async()=>{throw raw();}};
  const expected=kind==='source'?'TRANSLATION_SOURCE_UNAVAILABLE':kind==='grant'?'TRANSLATION_NO_REVIEWED_GRANT':'TRANSLATION_RIGHTS_UNAVAILABLE';
  await assert.rejects(service(item,provider,patch).read(item.query),{code:expected});
  assert.deepEqual(failures,[{phase:kind==='registry'?'service-registry-read':kind==='source'?'service-source-lookup':'service-grant-selection',code:expected,providerInvoked:false}]);
  assert.equal(provider.calls.length,0);assert.equal(JSON.stringify(failures).includes(secret),false);
 }
 assert.equal(serialized,0);
});
test('a provider failure is logged before blocked cleanup and retains invocation truth without raw exceptions',async()=>{
 const item=await fixture(),hold=deferred(),failures=[];let calls=0,serialized=0;
 const error=new EditorialTranslationError('TRANSLATION_PROVIDER_UNAVAILABLE');
 error.message='private_api_key=fixture-secret https://private.example/provider original text';
 error.toJSON=()=>{serialized++;throw Error('RAW_ERROR_SERIALIZED');};
 const storage={read:(...args)=>item.storage.read(...args),create:(...args)=>item.storage.create(...args),async compareAndSwap(path,body,etag){
  if(path.includes('/bucket-')&&JSON.parse(body).entries.some(entry=>entry.state==='failed'))await hold.promise;
  return item.storage.compareAndSwap(path,body,etag);
 }};
 const provider={async translate(){calls++;throw error;}};
 const pending=service(item,provider,{storage,observeFailure:failure=>failures.push(failure)}).read(item.query);
 const rejection=assert.rejects(pending,{code:'TRANSLATION_PROVIDER_UNAVAILABLE'});
 try{await until(()=>failures.length===1);assert.deepEqual(failures,[{phase:'service-provider',code:'TRANSLATION_PROVIDER_UNAVAILABLE',providerInvoked:true}]);assert.equal(calls,1);}
 finally{hold.resolve();}
 await rejection;assert.equal(failures.length,1);assert.equal(serialized,0);assert.equal((await item.budget()).charges.length,1);
});
test('the diagnostic boundary accepts only fixed phase code and boolean values and cannot change service errors',async()=>{
 const failures=[],secret={toJSON(){throw Error('SECRET_MUST_NOT_SERIALIZE');},toString(){throw Error('SECRET_MUST_NOT_COERCE');}};
 reportEditorialTranslationFailure(secret,secret,failure=>failures.push(failure),secret);
 assert.deepEqual(failures,[{phase:'unknown',code:'TRANSLATION_STORAGE_UNAVAILABLE'}]);
 const item=await fixture({registryPatch:{grants:[]}}),provider=callsProvider();
 await assert.rejects(service(item,provider,{observeFailure(){throw Error('sink unavailable');}}).read(item.query),{code:'TRANSLATION_NO_REVIEWED_GRANT'});
 assert.equal(provider.calls.length,0);
});

test('foreign-script supplier output is never published, including private cache reuse without another paid attempt',async()=>{
 const item=await fixture();let calls=0;
 const provider={async translate(request){calls++;return providerReply(request,{title:'أعلنت الحكومة اليوم عن خطة جديدة لتحسين خدمات النقل العام.'});}};
 const reader=service(item,provider);
 for(let attempt=0;attempt<2;attempt++)await assert.rejects(reader.read(item.query),{code:'TRANSLATION_OUTPUT_REJECTED'});
 assert.equal(calls,1);assert.equal((await item.budget()).charges.length,1);
});
test('known same-language fast path independently rejects a contradicted original without charging translation',async()=>{
 const item=await fixture({originalPatch:{title:'The city council approved a new public transport plan after a lengthy debate on Tuesday.'},grantPatch:{sourceLanguage:'ro',targetLanguage:'ro'}});
 const provider=callsProvider(),reader=service(item,provider);
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_OUTPUT_REJECTED'});
 assert.equal(provider.calls.length,0);assert.equal((await item.budget()).charges.length,0);
});

test('prepared editorial reading reuses only complete independently confirmed cached content and never invokes the provider',async()=>{
 const originalPatch={title:'The council approved a new public transport plan after a lengthy debate on Tuesday.',summary:'Local residents will receive additional public transport services under the new investment programme.'};
 const item=await fixture({originalPatch,grantPatch:{fields:['title','summary']}});let calls=0;
 const fields={title:'Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.',summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.'};
 const provider={async translate(request){calls++;return providerReply(request,fields);}};
 const reader=service(item,provider);
 assert.equal(await reader.readPrepared(item.query),null);
 assert.equal(calls,0);assert.equal((await item.budget()).charges.length,0);
 assert.equal(item.storage.list().some(value=>value.pathname.includes('/bucket-')||value.pathname.includes('/paid/')),false);
 const first=await reader.read(item.query),prepared=await reader.readPrepared(item.query);
 assert.deepEqual(prepared,first);assert.deepEqual(prepared.fields,fields);
 assert.equal(calls,1);assert.equal((await item.budget()).charges.length,1);
 const counters=(await item.budget()).counters;assert.equal(counters.find(value=>value.key.startsWith('M:')).reads,3);
 item.setSource(null);await assert.rejects(reader.readPrepared(item.query),{code:'TRANSLATION_SOURCE_UNAVAILABLE'});
 assert.equal(calls,1);
});
test('prepared mode never counts a single approved field or ambiguous summary as complete',async()=>{
 const cases=[
  {grantPatch:{fields:['title']},fields:{title:'Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.'}},
  {grantPatch:{fields:['title','summary']},fields:{title:'Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.',summary:'DLKT'}},
 ];
 for(const {grantPatch,fields} of cases){
  const item=await fixture({grantPatch});let calls=0;
  const reader=service(item,{async translate(request){calls++;return providerReply(request,fields);}});
  await reader.read(item.query);
  assert.equal(await reader.readPrepared(item.query),null);assert.equal(calls,1);
  assert.equal((await item.budget()).charges.length,1);
 }
});
test('neither a fresh nor a cached reader result may publish duplicated transformed fields',async()=>{
 const title='Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.';
 for(const summary of [title,title.replace('un nou','un  nou')]){
  const item=await fixture({grantPatch:{fields:['title','summary']}});let calls=0;
  const reader=service(item,{async translate(request){calls++;return providerReply(request,{title,summary});}});
  await assert.rejects(reader.read(item.query),{code:'TRANSLATION_OUTPUT_REJECTED'});
  await assert.rejects(reader.read(item.query),{code:'TRANSLATION_OUTPUT_REJECTED'});
  assert.equal(await reader.readPrepared(item.query),null);assert.equal(calls,1);
  assert.equal((await item.budget()).charges.length,1);
 }
});
test('a whitespace-only provider response is not a translation, either fresh or cached',async()=>{
 const item=await fixture({originalPatch:{title:'NASA 42'}});let calls=0;
 const reader=service(item,{async translate(request){calls++;return providerReply(request,{title:'NASA  42'});}});
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_OUTPUT_REJECTED'});
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_OUTPUT_REJECTED'});
 assert.equal(calls,1);assert.equal((await item.budget()).charges.length,1);
});
test('a title-only grant cannot debit complete-pair cache reads, but keeps ordinary reader rights',async()=>{
 const item=await fixture(),provider=callsProvider(),reader=service(item,provider),before=await item.budget();
 assert.equal(await reader.readPrepared(item.query),null);
 assert.deepEqual(await item.budget(),before);assert.equal(item.lookups.length,0);assert.equal(provider.calls.length,0);
 const reading=await reader.read(item.query);
 assert.deepEqual(Object.keys(reading.fields),['title']);assert.equal(provider.calls.length,1);
 const debit=await item.budget();assert.equal(debit.counters.find(entry=>entry.key.startsWith('M:')).reads,1);
 assert.equal(await reader.readPrepared(item.query),null);assert.deepEqual(await item.budget(),debit);
});
test('prepared native fields need no translation but remain bound to current rights and both actual fields',async()=>{
 const item=await fixture({grantPatch:{targetLanguage:'en',fields:['title','summary']},originalPatch:{
  title:'The city council approved a new public transport plan after a lengthy debate on Tuesday.',
  summary:'Local residents will receive additional public transport services under the new investment programme.'}});
 const provider=callsProvider(),reader=service(item,provider);
 const prepared=await reader.readPrepared(item.query);assert.equal(prepared.status,'original');assert.equal(prepared.provider,null);
 assert.equal(provider.calls.length,0);assert.equal((await item.budget()).charges.length,0);
});

test('an absent compact model cannot make mislabeled cached provider text eligible for a target language',async()=>{
 const item=await fixture({grantPatch:{targetLanguage:'sw'}});let calls=0;
 const provider={async translate(request){calls++;return providerReply(request,{title:'The city council approved a new public transport plan after a lengthy debate on Tuesday.'});}};
 const reader=service(item,provider);
 for(let attempt=0;attempt<2;attempt++)await assert.rejects(reader.read(item.query),{code:'TRANSLATION_OUTPUT_REJECTED'});
 assert.equal(calls,1);assert.equal((await item.budget()).charges.length,1);
});
test('expanded offline language evidence permits a supported Swahili result without a second paid request',async()=>{
 const item=await fixture({grantPatch:{targetLanguage:'sw'}});let calls=0;
 const title='Kwa mujibu wa serikali ya Uingereza, majukwaa yanayohusika yatalazimika kuthibitisha umri wa watumiaji na kuwazuia walio chini ya miaka 16 kuyatumia.';
 const provider={async translate(request){calls++;return providerReply(request,{title});}};
 const reader=service(item,provider);
 const a=await reader.read(item.query),b=await reader.read(item.query);
 assert.equal(a.fields.title,title);assert.deepEqual(a,b);assert.equal(calls,1);
 assert.equal((await item.budget()).charges.length,1);
});


test('P0 upstream edition preparation reuses a complete cached authorized pair with original provider attribution',async()=>{
 const originalPatch={title:'The city council approved a new public transport plan after a lengthy debate on Tuesday.',
  summary:'Local residents will receive additional public transport services under the new investment programme.'};
 const item=await fixture({originalPatch,grantPatch:{fields:['title','summary']}});
 const fields={title:'Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.',
  summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.'};
 let calls=0;
 const reader=service(item,{async translate(request){calls++;return providerReply(request,fields);}});
 const page=await new NewsPageService(new CorpusMemoryStore([epoch([item.source.card],[],{now:NOW})]),'fixture-edition-signing-key-not-used-in-production-12345',item.clock)
  .read({language:'ro',sourceScope:'all',cityId:null,countryCode:'RO',filter:'all',cursor:null});
 assert.equal(page.items.length,1);
 const catalog={version:1,locale:'ro',rows:[]},before=JSON.stringify(page);
 const first=await reusePreparedEditionReadings([page],'ro',catalog,reader,{clock:item.clock});
 assert.equal(first.missingPairs,1);assert.equal(first.attempts,1);assert.equal(first.prepared.length,0);assert.equal(calls,0);
 const paid=await reader.read(item.query);
 const result=await reusePreparedEditionReadings([page],'ro',catalog,reader,{clock:item.clock});
 assert.equal(result.prepared.length,1);assert.equal(result.unresolved.length,0);
 const receipt=result.prepared[0];
 assert.equal(receipt.key,page.items[0].key);assert.equal(receipt.sourceUrl,item.source.card.sourceUrl);
 assert.equal(receipt.contentHash,item.source.card.contentHash);
 assert.deepEqual(receipt.reading.fields,fields);assert.equal(receipt.reading.provider,paid.provider);
 assert.deepEqual(receipt.reading.outcomes,paid.outcomes);assert.deepEqual(receipt.reading.sourceLanguages,paid.sourceLanguages);
 assert.equal(receipt.reading.query.revision,item.query.revision);assert.equal(receipt.reading.query.epoch,item.query.epoch);
 assert.equal(calls,1);assert.equal((await item.budget()).charges.length,1);
 assert.equal(JSON.stringify(page),before);
 item.setSource(null);
 const withdrawn=await reusePreparedEditionReadings([page],'ro',catalog,reader,{clock:item.clock});
 assert.equal(withdrawn.prepared.length,0);assert.equal(withdrawn.unresolved[0].reason,'TRANSLATION_SOURCE_UNAVAILABLE');assert.equal(calls,1);
});

test('P0 upstream reuse keeps budget refusal and deferred work visible without dispatching a translation',async()=>{
 const item=await fixture({originalPatch:{title:'The city council approved a new public transport plan after a lengthy debate on Tuesday.',
  summary:'Local residents will receive additional public transport services under the new investment programme.'},grantPatch:{fields:['title','summary']}});
 const page=await new NewsPageService(new CorpusMemoryStore([epoch([item.source.card],[],{now:NOW})]),'fixture-edition-signing-key-not-used-in-production-12345',item.clock)
  .read({language:'ro',sourceScope:'all',cityId:null,countryCode:'RO',filter:'all',cursor:null});
 const catalog={version:1,locale:'ro',rows:[]};let calls=0;
 const reader={async readPrepared(){calls++;throw new EditorialTranslationError('TRANSLATION_RATE_LIMITED');},read(){assert.fail('provider-capable read is forbidden');}};
 const result=await reusePreparedEditionReadings([page],'ro',catalog,reader,{clock:item.clock,maxReads:1});
 assert.equal(result.stopped,'TRANSLATION_RATE_LIMITED');assert.equal(result.prepared.length,0);assert.equal(result.unresolved.length,1);assert.equal(calls,1);
 const signal=AbortSignal.abort();
 const cancelled=await reusePreparedEditionReadings([page],'ro',catalog,reader,{clock:item.clock,signal});
 assert.deepEqual(cancelled.deferred,[page.items[0].key]);assert.equal(cancelled.attempts,0);assert.equal(calls,1);
 await assert.rejects(reusePreparedEditionReadings([page],'ro',catalog,reader,{clock:()=>Date.parse(page.expiresAt)}),/current all-source capture/);
 await assert.rejects(reusePreparedEditionReadings([page],'ro',catalog,reader,{clock:item.clock,maxReads:21}),/Invalid prepared reuse configuration/);
 assert.equal(calls,1);
});


test('P0 prepared reuse refuses different local article bytes even under the same feed document revision',async()=>{
 const originalPatch={summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.'};
 const item=await fixture({kind:'local',originalPatch,grantPatch:{fields:['title','summary']}});
 const captured=normalizeEditorialTranslationSource(item.source,NOW);
 const modified=original('local',{...originalPatch,summary:'Autoritățile locale au prezentat un program diferit pentru modernizarea serviciilor de transport public.'});
 const different=normalizeEditorialTranslationSource(modified,NOW);
 assert.ok(captured);assert.ok(different);
 assert.equal(captured.cardId,different.cardId);assert.equal(captured.revision,different.revision);
 assert.notEqual(captured.contentHash,different.contentHash);
 let calls=0;
 const reader=service(item,{async translate(request){calls++;return providerReply(request,{
  title:'Bucharest metro operator has announced the schedule for the public transport route.',
  summary:'Local residents will receive additional public transport services under the new investment programme.'});}});
 await reader.read(item.query);
 const accepted=await reader.readPrepared(item.query,undefined,captured.contentHash);
 assert.ok(accepted);assert.equal(accepted.query.revision,captured.revision);
 await assert.rejects(reader.readPrepared(item.query,undefined,different.contentHash),{code:'TRANSLATION_SOURCE_UNAVAILABLE'});
 const budgetBefore=await item.budget();
 await assert.rejects(reader.readPrepared(item.query,undefined,'bad'),{code:'TRANSLATION_INVALID_REQUEST'});
 assert.deepEqual(await item.budget(),budgetBefore);
 assert.equal(calls,1);assert.equal((await item.budget()).charges.length,1);
});

test('private reuse and authorized preparation refuse replies that are not readable pairs',async()=>{
 const fields={title:'Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.',
  summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.'};
 const item=await fixture({originalPatch:{title:'The city council approved a new public transport plan after a lengthy debate on Tuesday.',
  summary:'Local residents will receive additional public transport services under the new investment programme.'},grantPatch:{fields:['title','summary']}});
 const page=await new NewsPageService(new CorpusMemoryStore([epoch([item.source.card],[],{now:NOW})]),'fixture-edition-signing-key-not-used-in-production-12345',item.clock)
  .read({language:'ro',sourceScope:'all',cityId:null,countryCode:'RO',filter:'all',cursor:null});
 const catalog={version:1,locale:'ro',rows:[]};
 const base=await service(item,{async translate(request){return providerReply(request,fields);}}).read(item.query);
 assert.equal(base.status,'translated');
 const refused=[
  {...base,status:'reviewed',outcomes:{title:'unchanged',summary:'unchanged'}},
  {...base,outcomes:{title:'translated',summary:'unchanged'}},
  {...base,status:'original',provider:null,outcomes:{title:'original',summary:'original'},sourceLanguages:{title:'ro',summary:'ro'}},
  {...base,query:{...base.query,revision:'b'.repeat(64)}},
  {...base,fields:{...fields,summary:fields.title}},
  {...base,fields:{...fields,summary:'The town council announced new transport arrangements after a long public debate on Monday.'}},
 ];
 for(const [prepare,method] of [[reusePreparedEditionReadings,'readPrepared'],[prepareAuthorizedEditionReadings,'prepareAuthorized']]){
  for(const response of [base,...refused]){
   const reader={async [method](query,signal,contentHash){
    assert.deepEqual(query,base.query);assert.equal(contentHash,item.source.card.contentHash);
    assert.equal(signal.aborted,false);return response;
   }};
   const result=await prepare([page],'ro',catalog,reader,{clock:item.clock});
   assert.equal(result.attempts,1);assert.equal(result.deferred.length,0);
   assert.equal(result.prepared.length,response===base?1:0);
   assert.deepEqual(result.unresolved,response===base?[]:[{key:page.items[0].key,reason:'unconfirmed-output'}]);
  }
 }
});

test('page rights screening excludes missing, stale, wrong target, wrong hash and wrong shape grants without spending read quota',async()=>{
 const item=await fixture({grantPatch:{fields:['title','summary']}}),provider=callsProvider(),reader=service(item,provider);
 const candidate={query:{...item.query},expectedContentHash:item.request.reference.contentHash,shape:'pair'};
 const absent=await fixture({registryPatch:{grants:[]}}),none=await service(absent,provider).planPreparedReads([candidate],new AbortController().signal);
 assert.deepEqual(none.indexes,[]);assert.equal(absent.lookups.length,0);
 const before=await item.budget(),controller=new AbortController();
 const plan=await reader.planPreparedReads([
  {...candidate,query:{...candidate.query,id:'a'.repeat(24)}},
  {...candidate,query:{...candidate.query,revision:'a'.repeat(64)}},
  {...candidate,query:{...candidate.query,targetLanguage:'fr'}},
  {...candidate,expectedContentHash:'f'.repeat(64)},
  {...candidate,shape:'headline'},candidate,
 ],controller.signal);
 assert.deepEqual(plan.indexes,[5]);
 assert.equal(await plan.read(0),null);assert.equal(await plan.read(4),null);
 assert.deepEqual(await item.budget(),before);assert.equal(item.lookups.length,0);assert.equal(provider.calls.length,0);
 controller.abort();await assert.rejects(plan.read(5),{code:'TRANSLATION_TIMEOUT'});
 await assert.rejects(reader.planPreparedReads([candidate],controller.signal),{code:'TRANSLATION_TIMEOUT'});
 assert.deepEqual(await item.budget(),before);
 const expiring=await reader.planPreparedReads([candidate],new AbortController().signal);
 item.advance(120001);await assert.rejects(expiring.read(0),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 assert.equal(item.lookups.length,0);assert.equal(provider.calls.length,0);
});

test('a page plan does not publish cache output after its registry is revoked and captures only the original candidate',async()=>{
 const item=await fixture({originalPatch:{title:'The city council announced an updated public transport plan after a lengthy debate on Tuesday.',
  summary:'Local residents will receive additional public transport services under the new investment programme.'},grantPatch:{fields:['title','summary']}});
 let paid=0;
 const reader=service(item,{async translate(request){paid++;return providerReply(request,{title:'Consiliul local a aprobat noul plan pentru transportul public după o dezbatere îndelungată.',
  summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.'});}});
 await reader.read(item.query);assert.equal(paid,1);
 const candidate={query:{...item.query},expectedContentHash:item.request.reference.contentHash,shape:'pair'};
 const plan=await reader.planPreparedReads([candidate],new AbortController().signal);
 candidate.query.targetLanguage='fr';candidate.expectedContentHash='a'.repeat(64);
 assert.deepEqual(plan.indexes,[0]);assert.equal((await plan.read(0)).query.targetLanguage,'ro');
 await item.replaceRights({...item.rights,revision:2,grants:[]});
 await assert.rejects(plan.read(0),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 assert.equal(paid,1);assert.equal((await item.budget()).charges.length,1);
});
