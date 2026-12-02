import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareEditorialReading,prepareEditorialTranslation,acceptEditorialTranslation} from '../.build/src/iceo/editorial-translation.js';
import {EDITORIAL_TRANSLATION_TRANSLATOR_VERSION as VERSION} from '../.build/src/iceo/editorial-translation-configuration.js';
import {NOW,original,grant,providerReply} from './fixtures/editorial-translation.mjs';

test('detection requires its own explicit permission and does not rehabilitate an unknown language grant',()=>{
 for(const kind of ['global','local']){
  const source=original(kind),approval=grant(source,{detect:true}),target=approval.targetLanguage;
  const request=prepareEditorialTranslation(source,approval,target,VERSION,NOW);
  assert.ok(request);assert.equal(request.sourceMode,'detect');assert.equal(request.input.sourceLanguage,null);
  for(const patch of [{detectionApproved:false},{sourceMode:'auto'},{sourceLanguage:'und'},{sourceLanguage:'en'},
   {transmissionApproved:false},{publicationApproved:false},{sourceMode:undefined}])
   assert.equal(prepareEditorialTranslation(source,{...approval,...patch},target,VERSION,NOW),null,JSON.stringify(patch));
  assert.equal(prepareEditorialTranslation(source,grant(source,{sourceLanguage:'und'}),target,VERSION,NOW),null);
  const known=prepareEditorialTranslation(source,grant(source),target,VERSION,NOW);assert.notEqual(known.key,request.key);
 }
});

test('same-language reading is an original result, with no manufactured translated no-op',()=>{
 for(const kind of ['global','local']){
  const source=original(kind),language=kind==='global'?'en':'ro',approval=grant(source,{targetLanguage:language});
  assert.ok(prepareEditorialReading(source,approval,language,VERSION,NOW));
  assert.equal(prepareEditorialTranslation(source,approval,language,VERSION,NOW),null);
  const detection=grant(source,{detect:true,targetLanguage:language}),request=prepareEditorialTranslation(source,detection,language,VERSION,NOW);
  const text=request.input.fields.title,response={...providerReply(request,{title:text},{title:language}),outcomes:{title:'original'}};
  const projection=acceptEditorialTranslation(source,detection,language,VERSION,NOW,response);assert.ok(projection);
  assert.equal(projection.outcomes.title,'original');assert.equal(projection.translated.title,text);
  for(const value of [
   {...response,outcomes:{title:'translated'}},{...response,outcomes:{title:'unchanged'}},
   {...response,fields:{title:text+' '}},{...response,sourceLanguages:{title:language==='en'?'ro':'en'}},
   {...response,sourceLanguages:{title:'und'}},{...response,sourceLanguages:{}},
   {key:response.key,targetLanguage:language,fields:response.fields,outcomes:response.outcomes},
  ])assert.equal(acceptEditorialTranslation(source,detection,language,VERSION,NOW,value),null);
 }
});

test('mixed-language fields preserve exact originals and have individual detected language and outcomes',()=>{
 const source=original('global',{title:'Un titlu in romana',summary:'An English excerpt.'}),approval=grant(source,{detect:true,fields:['title','summary']});
 const request=prepareEditorialTranslation(source,approval,'ro',VERSION,NOW),before=JSON.stringify(source);
 const response={...providerReply(request,{title:source.card.title,summary:'Un extras in romana.'},{title:'ro',summary:'en'}),
  outcomes:{title:'original',summary:'translated'}};
 const projection=acceptEditorialTranslation(source,approval,'ro',VERSION,NOW,response);assert.ok(projection);
 assert.deepEqual(projection.sourceLanguages,{title:'ro',summary:'en'});assert.deepEqual(projection.outcomes,response.outcomes);
 assert.equal(JSON.stringify(source),before);
 assert.equal(acceptEditorialTranslation(source,approval,'ro',VERSION,NOW,{...response,sourceLanguages:{title:'ro',summary:'ro'}}),null);
 assert.equal(acceptEditorialTranslation(source,approval,'ro',VERSION,NOW,{...response,outcomes:{title:'translated',summary:'translated'}}),null);
 assert.equal(acceptEditorialTranslation(source,approval,'ro',VERSION,NOW,{...response,sourceLanguages:{title:'ro',summary:'en',body:'en'}}),null);
});

test('bounded expanded CJK and RTL output is admitted without widening public input or enabling arbitrary markup',()=>{
 const source=original(),approval=grant(source,{fields:['title','summary']});
 const request=prepareEditorialTranslation(source,approval,'ro',VERSION,NOW);
 for(const fields of [{title:'漢'.repeat(5000),summary:'語'.repeat(2000)},{title:'عنوان '.repeat(1000),summary:'متن '.repeat(500)}]){
  const projection=acceptEditorialTranslation(source,approval,'ro',VERSION,NOW,providerReply(request,fields));assert.ok(projection);
  assert.deepEqual(projection.translated,fields);
 }
 for(const fields of [{title:'x'.repeat(12001),summary:'Summary'},{title:'Title',summary:'x'.repeat(4001)},
  {title:'Title',summary:'<svg onload=alert(1)>'},{title:'Title',summary:'hidden\u2066control'}])
  assert.equal(acceptEditorialTranslation(source,approval,'ro',VERSION,NOW,providerReply(request,fields)),null);
});
