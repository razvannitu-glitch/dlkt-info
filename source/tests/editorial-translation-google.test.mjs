import test from 'node:test';
import assert from 'node:assert/strict';
import {
 createGoogleEditorialTranslationProvider,GOOGLE_TRANSLATION_ENDPOINT,GOOGLE_TRANSLATION_TARGETS,
 googleSourceLanguage,googleDetectedLanguage,editorialInputCodepoints,
} from '../.build/src/iceo/editorial-translation-google.js';
import {prepareEditorialReading} from '../.build/src/iceo/editorial-translation.js';
import {EDITORIAL_TRANSLATION_TRANSLATOR_VERSION as VERSION} from '../.build/src/iceo/editorial-translation-configuration.js';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {NOW,original,grant,fixture,deferred,until} from './fixtures/editorial-translation.mjs';

const KEY='fixture_google_key_never_a_credential';
const json=(value,options={})=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'},...options});
const translated=(text,extra={})=>({data:{translations:[{translatedText:text,model:'nmt',...extra}]}});

test('all30 shipped targets have explicit reviewed Google codes and each fixed request sends only approved fields',async()=>{
 assert.deepEqual(Object.keys(GOOGLE_TRANSLATION_TARGETS).sort(),LOCALES.map(value=>value.code).sort());
 const source=original(),seen=[];
 for(const {code} of LOCALES){
  const approval=grant(source,{sourceLanguage:code==='en'?'ro':'en',targetLanguage:code});
  const request=prepareEditorialReading(source,approval,code,VERSION,NOW);
  const provider=createGoogleEditorialTranslationProvider(KEY,async(url,options)=>{
   seen.push({url,options});return json(translated('Distinct fixture '+code));
  });
  const result=await provider.translate(request),call=seen.at(-1),body=JSON.parse(call.options.body);
  assert.equal(call.url,GOOGLE_TRANSLATION_ENDPOINT);assert.equal(call.options.method,'POST');
  assert.equal(call.options.headers['x-goog-api-key'],KEY);assert.equal(call.options.credentials,'omit');
  assert.equal(call.options.redirect,'error');assert.equal(call.options.cache,'no-store');
  assert.deepEqual(body,{q:[source.card.title],target:GOOGLE_TRANSLATION_TARGETS[code],format:'text',model:'nmt',source:approval.sourceLanguage});
  assert.equal(call.url.includes(KEY),false);assert.equal(JSON.stringify(body).includes(source.card.sourceUrl),false);
  assert.deepEqual(result.fields,{title:'Distinct fixture '+code});assert.deepEqual(result.outcomes,{title:'translated'});
  assert.equal(Object.hasOwn(result,'sourceLanguages'),false);
 }
 assert.equal(seen.length,30);
 assert.equal(GOOGLE_TRANSLATION_TARGETS['zh-Hans'],'zh-CN');assert.equal(GOOGLE_TRANSLATION_TARGETS['zh-Hant'],'zh-TW');
 for(const code of ['fil','fa','ur','he'])assert.equal(GOOGLE_TRANSLATION_TARGETS[code],code);
});

test('source mapping preserves explicit Chinese scripts, supports documented aliases and rejects discarded scripts',()=>{
 for(const [input,output] of [['zh-Hant-TW','zh-TW'],['zh-Hans-TW','zh-CN'],['zh-Hant-HK','zh-TW'],['zh-Hans-CN','zh-CN'],
  ['zh-HK','zh-TW'],['zh-MO','zh-TW'],['en-US','en'],['fil-PH','fil'],['pt-BR','pt-BR'],['ms-Arab','ms-Arab']])
  assert.equal(googleSourceLanguage(input),output,input);
 for(const value of ['zh-Latn','en-Cyrl-US','und','bad-url','en_us'])assert.equal(googleSourceLanguage(value),null,value);
 for(const [input,output] of [['zh','zh-Hans'],['zh-CN','zh-Hans'],['zh-TW','zh-Hant'],['iw','he'],['tl','fil'],['jw','jv'],['fa','fa'],['ur','ur']])
  assert.equal(googleDetectedLanguage(input),output);
 for(const value of ['und','unknown','en-US','ro<script>',null])assert.equal(googleDetectedLanguage(value),null);
});

test('detection is explicitly requested and each returned field keeps its own language and truthful outcome',async()=>{
 const item=await fixture({originalPatch:{title:'Un titlu in romana',summary:'An English excerpt.'},grantPatch:{detect:true,fields:['title','summary']}});
 let body;
 const provider=createGoogleEditorialTranslationProvider(KEY,async(_url,options)=>{
  body=JSON.parse(options.body);return json({data:{translations:[
   {translatedText:item.source.card.title,model:'nmt',detectedSourceLanguage:'ro'},
   {translatedText:'Un extras in romana.',model:'nmt',detectedSourceLanguage:'en'},
  ]}});
 });
 const response=await provider.translate(item.request);
 assert.equal(Object.hasOwn(body,'source'),false);assert.deepEqual(body.q,[item.source.card.title,item.source.card.summary]);
 assert.deepEqual(response.sourceLanguages,{title:'ro',summary:'en'});assert.deepEqual(response.outcomes,{title:'original',summary:'translated'});
 const noOp=createGoogleEditorialTranslationProvider(KEY,async()=>json({data:{translations:[
  {translatedText:item.source.card.title,model:'nmt',detectedSourceLanguage:'en'},
  {translatedText:item.source.card.summary,model:'nmt',detectedSourceLanguage:'en'},
 ]}}));
 assert.deepEqual((await noOp.translate(item.request)).outcomes,{title:'unchanged',summary:'unchanged'});
});

test('explicit sources preserve approved evidence when Google annotates some or all result rows',async()=>{
 const item=await fixture({grantPatch:{sourceLanguage:'en-US',fields:['title','summary']},originalPatch:{summary:'An English excerpt.'}});
 for(const secondAnnotation of [{},{detectedSourceLanguage:'en'}]){
  const provider=createGoogleEditorialTranslationProvider(KEY,async(_url,options)=>{
   const body=JSON.parse(options.body);assert.equal(body.source,'en');assert.equal(body.model,'nmt');
   return json({data:{translations:[{translatedText:'Un titlu tradus',model:'nmt',detectedSourceLanguage:'en'},
    {translatedText:'Un rezumat tradus',model:'nmt',...secondAnnotation}]}});
  });
  const response=await provider.translate(item.request);
  assert.deepEqual(response.fields,{title:'Un titlu tradus',summary:'Un rezumat tradus'});
  assert.deepEqual(response.outcomes,{title:'translated',summary:'translated'});
  assert.equal(Object.hasOwn(response,'sourceLanguages'),false);
 }
 const mixed=createGoogleEditorialTranslationProvider(KEY,async()=>json({data:{translations:[
  {translatedText:'Un titlu tradus',model:'nmt',detectedSourceLanguage:'en'},
  {translatedText:'Un rezumat tradus',model:'nmt',detectedSourceLanguage:'fr'},
 ]}}));
 await assert.rejects(mixed.translate(item.request),{code:'TRANSLATION_PROVIDER_INVALID'});
});

test('known-source annotations must match the source language and script on every row',async()=>{
 for(const [sourceLanguage,annotation,accepted] of [
  ['he','iw',true],['zh-Hant','zh-TW',true],['zh-Hant','zh-CN',false],['ms-Arab','ms',false],
  ['pt-PT','pt',true],['pt-PT','pt-BR',false],['en','fr',false],['en',null,false],
  ['en',{},false],['en','',false],['en','unknown',false],['en','en<script>',false],
 ]){
  const {request}=await fixture({grantPatch:{sourceLanguage}});
  const result=createGoogleEditorialTranslationProvider(KEY,async()=>json(translated('Un titlu tradus',{detectedSourceLanguage:annotation}))).translate(request);
  if(accepted)assert.equal((await result).fields.title,'Un titlu tradus');
  else await assert.rejects(result,{code:'TRANSLATION_PROVIDER_INVALID'});
 }
});

test('format=text is kept literal, bounded and never interpreted as HTML',async()=>{
 const {request}=await fixture(),text="An apostrophe ' & literal &amp; and &#39; with emoji 🌍";
 const provider=createGoogleEditorialTranslationProvider(KEY,async()=>json(translated(text)));
 assert.equal((await provider.translate(request)).fields.title,text);
 assert.equal(editorialInputCodepoints({...request,input:{...request.input,fields:{title:'A🌍B',summary:'e\u0301'}}}),5);
 for(const value of [
  translated('<script>unsafe</script>'),translated('hidden\u202econtrol'),translated('\ud800'),translated(''),translated('x'.repeat(12001)),
  translated('Title',{model:'base'}),translated('Title',{detectedSourceLanguage:'fr'}),translated('Title',{untrusted:'extra'}),
  {data:{translations:[]}},{data:{translations:[null]}},{data:{translations:[{translatedText:'Title'}]}},
  {data:{translations:[{translatedText:'Title',model:'nmt'}]},extra:'private'},
 ]){
  await assert.rejects(createGoogleEditorialTranslationProvider(KEY,async()=>json(value)).translate(request),{code:'TRANSLATION_PROVIDER_INVALID'});
 }
});

test('unsupported input and invalid detection never bypass admission with silent language assumptions',async()=>{
 const item=await fixture();let calls=0;
 const provider=createGoogleEditorialTranslationProvider(KEY,async()=>{calls++;return json(translated('Changed'));});
 for(const input of [{sourceLanguage:'und'},{sourceLanguage:'zh-Latn'},{sourceLanguage:'ro'}]){
  await assert.rejects(provider.translate({...item.request,input:{...item.request.input,...input}}),{code:'TRANSLATION_LANGUAGE_UNSUPPORTED'});
 }
 await assert.rejects(provider.translate({...item.request,input:{...item.request.input,fields:{title:'x'.repeat(4001)}}}),{code:'TRANSLATION_PROVIDER_INVALID'});
 assert.equal(calls,0);
 const detection=await fixture({grantPatch:{detect:true}});
 for(const extra of [{detectedSourceLanguage:'und'},{detectedSourceLanguage:'unknown'}])
  await assert.rejects(createGoogleEditorialTranslationProvider(KEY,async()=>json(translated('Changed',extra))).translate(detection.request),{code:'TRANSLATION_LANGUAGE_UNSUPPORTED'});
 await assert.rejects(createGoogleEditorialTranslationProvider(KEY,async()=>json(translated('Changed'))).translate(detection.request),{code:'TRANSLATION_PROVIDER_INVALID'});
});

test('HTTP, oversized streams and provider exceptions are bounded and credentials never enter failures',async()=>{
 const {request}=await fixture();
 for(const response of [
  new Response('private provider error',{status:429}),new Response('private provider error',{status:503}),
  new Response('not json',{headers:{'content-type':'text/html'}}),
 ]){
  await assert.rejects(createGoogleEditorialTranslationProvider(KEY,async()=>response).translate(request),{code:'TRANSLATION_PROVIDER_UNAVAILABLE'});
 }
 for(const response of [
  new Response('x'.repeat(65537),{headers:{'content-type':'application/json'}}),
  new Response('{}',{headers:{'content-type':'application/json','content-length':'65537'}}),
  new Response(new Uint8Array([0xc3,0x28]),{headers:{'content-type':'application/json'}}),
 ]){
  await assert.rejects(createGoogleEditorialTranslationProvider(KEY,async()=>response).translate(request),{code:'TRANSLATION_PROVIDER_INVALID'});
 }
 await assert.rejects(createGoogleEditorialTranslationProvider(KEY,async()=>{throw Error(KEY);}).translate(request),
  error=>error.code==='TRANSLATION_PROVIDER_UNAVAILABLE'&&!error.message.includes(KEY));
});

test('external cancellation aborts the only attempt and a provider ignoring abort cannot return late output',async()=>{
 const {request}=await fixture(),pending=deferred(),controller=new AbortController();let calls=0,signal;
 const provider=createGoogleEditorialTranslationProvider(KEY,async(_url,options)=>{calls++;signal=options.signal;return pending.promise;});
 const result=provider.translate(request,controller.signal);await until(()=>calls===1);controller.abort();
 await assert.rejects(result,{code:'TRANSLATION_PROVIDER_TIMEOUT'});assert.equal(signal.aborted,true);assert.equal(calls,1);
 pending.resolve(json(translated('Late response')));await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,1);
});

test('provider deadline is enforced even when fetch ignores cancellation',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {request}=await fixture(),hold=deferred();let signal,calls=0;
 const provider=createGoogleEditorialTranslationProvider(KEY,async(_url,options)=>{signal=options.signal;calls++;return hold.promise;});
 const pending=provider.translate(request),rejection=assert.rejects(pending,{code:'TRANSLATION_PROVIDER_TIMEOUT'});
 await until(()=>calls===1);t.mock.timers.tick(12000);await rejection;assert.equal(signal.aborted,true);assert.equal(calls,1);
 hold.resolve(json(translated('Late ignored response')));await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,1);
});
