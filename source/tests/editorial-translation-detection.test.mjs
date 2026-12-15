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


test('bounded expanded CJK and RTL output requires the corresponding target without widening input or markup limits',()=>{
 const source=original();
 const examples=[
  ['zh-Hans',{title:'中国政府公布了一项新的公共交通计划。'.repeat(250),summary:'当地居民将获得更多公共交通服务。'.repeat(100)}],
  ['ar',{title:'أعلنت الحكومة اليوم عن خطة جديدة لتحسين خدمات النقل العام. '.repeat(85),summary:'سيتم تحسين خدمات النقل العام في المناطق السكنية. '.repeat(30)}],
 ];
 for(const [target,fields] of examples){
  assert.ok(fields.title.length>4000&&fields.title.length<=12000);
  assert.ok(fields.summary.length>1000&&fields.summary.length<=4000);
  const approval=grant(source,{targetLanguage:target,fields:['title','summary']});
  const request=prepareEditorialTranslation(source,approval,target,VERSION,NOW);
  const projection=acceptEditorialTranslation(source,approval,target,VERSION,NOW,providerReply(request,fields));assert.ok(projection);
  assert.deepEqual(projection.translated,fields);
  const romanian=grant(source,{fields:['title','summary']}),wrong=prepareEditorialTranslation(source,romanian,'ro',VERSION,NOW);
  assert.equal(acceptEditorialTranslation(source,romanian,'ro',VERSION,NOW,providerReply(wrong,fields)),null,'provider locale cannot legalize a foreign script');
 }
 const approval=grant(source,{fields:['title','summary']}),request=prepareEditorialTranslation(source,approval,'ro',VERSION,NOW);
 for(const fields of [{title:'x'.repeat(12001),summary:'Summary'},{title:'Title',summary:'x'.repeat(4001)},
  {title:'Title',summary:'<svg onload=alert(1)>'},{title:'Title',summary:'hidden\u2066control'}])
  assert.equal(acceptEditorialTranslation(source,approval,'ro',VERSION,NOW,providerReply(request,fields)),null);
});
test('a provider cannot present a clearly English translated field or a contradicted detected original as Romanian',()=>{
 const english='The city council approved a new public transport plan after a lengthy debate on Tuesday.';
 const source=original(),approval=grant(source),request=prepareEditorialTranslation(source,approval,'ro',VERSION,NOW);
 assert.equal(acceptEditorialTranslation(source,approval,'ro',VERSION,NOW,providerReply(request,{title:english})),null);
 const detectedSource=original('global',{title:english}),detected=grant(detectedSource,{detect:true}),same=prepareEditorialTranslation(detectedSource,detected,'ro',VERSION,NOW);
 const response={...providerReply(same,{title:english},{title:'ro'}),outcomes:{title:'original'}};
 assert.equal(acceptEditorialTranslation(detectedSource,detected,'ro',VERSION,NOW,response),null);
});
