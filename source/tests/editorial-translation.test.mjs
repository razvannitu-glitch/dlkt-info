import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {ICEO_SOURCES} from '../.build/src/iceo/registry.js';
import {newsCard} from '../.build/src/local/service.js';
import {newsTopic,newsGeographicAnchors} from '../.build/src/local/news-policy.js';
import {local} from './fixtures/news-corpus.mjs';
import {normalizeEditorialTranslationSource,prepareEditorialTranslation,acceptEditorialTranslation,editorialTranslationFieldHash} from '../.build/src/iceo/editorial-translation.js';

const now=Date.parse('2026-12-02T12:00:00.000Z'),iso=value=>new Date(value).toISOString();
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ecb=ICEO_SOURCES.find(source=>source.id==='ecb-news');
assert.ok(ecb);
const card=(patch={})=>{
 const url='https://www.ecb.europa.eu/press/pr/date/2026/html/controlled-translation-fixture.en.html';
 const value={id:hash(url).slice(0,24),identity:url,title:'A controlled headline',summary:'A controlled excerpt.',topic:'business',kind:'publication',
  sourceUrl:url,publisher:ecb.publisher,sourceIds:[ecb.id],date:iso(now-10000),dateLabel:'Published',observedAt:iso(now-1000),
  boundary:'Synthetic translation fixture, not a publisher approval.',attribution:'Synthetic fixture.',sourceState:'verified',deadline:null,version:null,...patch};
 return Object.freeze({...value,contentHash:hash(cardContent(value))});
};
const localFixture=local(1,{now});
const localSource=(patch={})=>{
 const value={...localFixture.snapshot.articles[0],...patch};
 const article={...value,topic:newsTopic(value.title,value.summary),geoAnchors:newsGeographicAnchors(value.title,value.summary,value.sourceId,localFixture.city)};
 return {kind:'local',card:newsCard(article,localFixture.city)};
};
const normalized=original=>{
 const value=normalizeEditorialTranslationSource(original,now);assert.ok(value);return value;
};
/** Test-only synthetic approvals. No source-specific permission is installed by this suite. */
const grant=(original,patch={})=>{
 const source=normalized(original),{fields,availableUntil,...reference}=source;
 return {...reference,decisionId:'fixture-decision',sourceLanguage:source.kind==='global'?'en':'ro',targetLanguage:source.kind==='global'?'ro':'en',
  translatorVersion:'fixture-v1',fields:['title'],evidenceUrl:'https://example.com/fixture-rights',
  reviewedAt:iso(now-5000),expiresAt:iso(now+120000),transmissionApproved:true,publicationApproved:true,...patch};
};
const prepare=(original,approval,target=approval?.targetLanguage??'ro',version='fixture-v1',clock=now)=>prepareEditorialTranslation(original,approval,target,version,clock);
const accept=(original,approval,response,target=approval?.targetLanguage??'ro',clock=now,reviews=[])=>acceptEditorialTranslation(original,approval,target,'fixture-v1',clock,response,reviews);
const reply=(request,values)=>({key:request.key,targetLanguage:request.input.targetLanguage,fields:values,outcomes:Object.fromEntries(Object.keys(values).map(field=>[field,'translated']))});
const review=(request,field,value,patch={})=>({requestKey:request.key,field,outputHash:editorialTranslationFieldHash(field,value),
 decisionId:'fixture-unchanged-review',reviewerId:'fixture-human',reason:'proper-name',reviewedAt:iso(now-1000),expiresAt:iso(now+60000),approved:true,...patch});

test('one normalized reference covers bare and wrapped global originals without changing their public record',()=>{
 const original=card(),before=JSON.stringify(original),source=normalized(original);
 assert.deepEqual(normalized({kind:'global',card:original}),source);
 assert.equal(source.kind,'global');assert.equal(source.cityId,null);assert.equal(source.revision,original.contentHash);
 assert.equal(source.contentHash,original.contentHash);assert.equal(source.identity,original.identity);
 assert.deepEqual(source.fields,{title:original.title,summary:original.summary});
 assert.ok(Object.isFrozen(source));assert.ok(Object.isFrozen(source.fields));
 assert.equal(JSON.stringify(original),before);
});

test('default deny; only exact field-specific rights prepare minimal public input',()=>{
 const original=card(),approval=grant(original),request=prepare(original,approval);
 assert.equal(prepare(original,null),null);
 assert.deepEqual(request.input,{sourceLanguage:'en',targetLanguage:'ro',fields:{title:original.title}});
 assert.deepEqual(Object.keys(request.input).sort(),['fields','sourceLanguage','targetLanguage']);
 assert.ok(Object.isFrozen(request.input.fields));assert.ok(Object.isFrozen(request.reference));
 for(const patch of [{transmissionApproved:false},{publicationApproved:false},{fields:[]},{fields:Array(1)},{fields:Object.assign(Array(2),{0:'title'})},{fields:['title','title']},{fields:['fullArticle']},
  {sourceLanguage:'und'},{sourceLanguage:'und-Latn'},{sourceLanguage:'mul'},{sourceLanguage:'zxx'},{sourceLanguage:'ro'},{sourceLanguage:'en_us'},{evidenceUrl:'http://example.com/'},{reviewedAt:iso(now+1)},
  {reviewedAt:'2026-11-31T12:00:00Z'},{expiresAt:iso(now)},{identity:'substitution'},{contentHash:'b'.repeat(64)},{revision:'c'.repeat(64)},
  {sourceUrl:'https://www.ecb.europa.eu/other'},{cardId:'b'.repeat(24)},{kind:'local'},{cityId:'683506'},{unreviewedExtra:true}]){
  assert.equal(prepare(original,{...approval,...patch}),null,JSON.stringify(patch));
 }
 assert.equal(prepare(original,approval,'fr'),null);assert.equal(prepare(original,approval,'RO'),null);
 assert.equal(prepare(original,approval,'ro','other'),null);
 assert.equal(prepare(card({summary:undefined}),{...grant(card({summary:undefined})),fields:['summary']}),null);
});

test('forged, private, stale and non-public global originals fail before provider input exists',()=>{
 const original=card(),approval=grant(original);
 for(const invalid of [{...original,title:'Changed without hash'},card({id:'b'.repeat(24)}),card({sourceIds:['unknown-source']}),
  card({kind:'legal-document'}),card({sourceState:'stale'}),card({sourceState:'partial'}),card({observedAt:iso(now-3600000)}),
  card({date:iso(now-86400000)}),{...original,privateToken:'private'},null,{kind:'global',card:null},{kind:'local',card:null}]){
  assert.equal(normalizeEditorialTranslationSource(invalid,now),null);
  assert.equal(prepare(invalid,approval),null);
 }
 assert.equal(normalizeEditorialTranslationSource(original,NaN),null);
});

test('keys separate revisions, rights, field sets, source language, target and translator without field-order noise',()=>{
 const original=card(),approval=grant(original),request=prepare(original,approval),changed=card({title:'Different headline'});
 assert.equal(request.key,prepare(original,approval).key);
 const alternatives=[
  prepare(changed,grant(changed)),prepare(original,grant(original,{decisionId:'another-review'})),
  prepare(original,grant(original,{targetLanguage:'fr'})),prepare(original,grant(original,{sourceLanguage:'de'})),
  prepare(original,grant(original,{fields:['summary','title']})),
  prepare(original,grant(original,{translatorVersion:'fixture-v2'}),'ro','fixture-v2'),
  prepare(original,grant(original,{expiresAt:iso(now+120001)})),
 ];
 for(const item of alternatives){assert.ok(item);assert.notEqual(item.key,request.key);}
 assert.equal(prepare(original,grant(original,{fields:['summary','title']})).key,prepare(original,grant(original,{fields:['title','summary']})).key);
 const keys=new Set();
 for(const {code} of LOCALES){if(code==='en')continue;const value=prepare(original,grant(original,{targetLanguage:code}));assert.ok(value);keys.add(value.key);}
 assert.equal(keys.size,LOCALES.length-1);
});

test('reobserving unchanged content reuses a translation when the grant bounds both effective lifetimes',()=>{
 const original=card({observedAt:iso(now-60000)}),reobserved=card({observedAt:iso(now)});
 const approval=grant(original),first=prepare(original,approval),next=prepare(reobserved,approval);
 assert.equal(original.contentHash,reobserved.contentHash);
 assert.notEqual(normalized(original).availableUntil,normalized(reobserved).availableUntil);
 assert.equal(first.expiresAt,approval.expiresAt);assert.equal(next.expiresAt,first.expiresAt);
 assert.equal(next.key,first.key);
 const response=reply(first,{title:'Un titlu tradus pentru verificare.'});
 const projection=accept(reobserved,approval,response);
 assert.ok(projection);assert.equal(projection.key,first.key);assert.equal(projection.expiresAt,approval.expiresAt);
 const stale=card({observedAt:iso(now-3600000)});
 assert.equal(prepare(stale,approval),null);assert.equal(accept(stale,approval,response),null);
 assert.equal(accept(reobserved,{...approval,publicationApproved:false},response),null);
 assert.equal(accept(reobserved,approval,response,'ro',Date.parse(approval.expiresAt)),null);
});

test('different effective source expiries still isolate responses under a longer grant',()=>{
 const original=card({observedAt:iso(now-60000)}),reobserved=card({observedAt:iso(now)});
 const approval=grant(original,{expiresAt:iso(now+7200000)});
 const first=prepare(original,approval),next=prepare(reobserved,approval);
 assert.equal(original.contentHash,reobserved.contentHash);
 assert.notEqual(first.expiresAt,next.expiresAt);assert.notEqual(first.key,next.key);
 assert.equal(accept(reobserved,approval,reply(first,{title:'Un titlu tradus pentru verificare.'})),null);
});

test('local originals bind the article and feed revision and never translate the generated missing-excerpt fallback',()=>{
 const original=localSource(),before=JSON.stringify(original),source=normalized(original),approval=grant(original);
 assert.equal(source.kind,'local');assert.equal(source.cityId,localFixture.city.id);
 assert.equal(source.revision,original.card.news.documentHash);assert.notEqual(source.contentHash,source.revision);
 assert.equal(source.identity,original.card.sourceUrl);assert.deepEqual(source.fields,{title:original.card.news.title});
 assert.deepEqual(prepare(original,approval).input,{sourceLanguage:'ro',targetLanguage:'en',fields:{title:original.card.title}});
 assert.equal(prepare(original,{...approval,fields:['summary']}),null);
 assert.equal(JSON.stringify(source.fields).includes('Read the publisher report'),false);
 const excerpt=localSource({summary:'Programul ramane valabil.'}),both=prepare(excerpt,grant(excerpt,{fields:['title','summary']}));
 assert.deepEqual(both.input.fields,{title:excerpt.card.title,summary:excerpt.card.news.summary});
 assert.equal(JSON.stringify(original),before);
});

test('local revision and individual text substitutions cannot reuse a former grant',()=>{
 const original=localSource(),approval=grant(original),base=normalized(original);
 const changedFeed=localSource({documentHash:'d'.repeat(64)}),changedTitle=localSource({title:'Bucuresti: Metrorex publica programul liniei 99'});
 assert.notEqual(normalized(changedFeed).revision,base.revision);
 assert.equal(normalized(changedTitle).revision,base.revision);
 assert.notEqual(normalized(changedTitle).contentHash,base.contentHash);
 for(const candidate of [changedFeed,changedTitle]){
  assert.equal(prepare(candidate,approval),null);
  assert.notEqual(prepare(candidate,grant(candidate)).key,prepare(original,approval).key);
 }
 for(const change of [
  value=>{value.card.title='Substituted display title';},
  value=>{value.card.text='Invented excerpt';},
  value=>{value.card.news.cityId='3165524';},
  value=>{value.card.news.documentHash='x';},
  value=>{value.card.news.sourceId='unknown';},
  value=>{value.card.news.geoAnchors=[];},
  value=>{value.card.privateProfile='private';},
 ]){
  const invalid=structuredClone(original);change(invalid);assert.equal(prepare(invalid,approval),null);
 }
 assert.equal(prepare(original,{...approval,expiresAt:iso(now+600000)},'en','fixture-v1',Date.parse(original.card.validTo)),null);
});

test('responses for both kinds require exact current fields, target and explicit outcomes',()=>{
 for(const original of [card({summary:undefined}),localSource()]){
  const approval=grant(original),request=prepare(original,approval),before=JSON.stringify(original),response=reply(request,{title:approval.targetLanguage==='ro'?'Un titlu distinct, tradus pentru verificare.':'A distinct headline translated for verification.'});
  const projection=accept(original,approval,response);assert.ok(projection);
  assert.deepEqual(projection.translated,response.fields);assert.deepEqual(projection.outcomes,{title:'translated'});
  assert.deepEqual(projection.unchangedReviewIds,{});assert.equal(projection.kind,request.reference.kind);
  assert.equal(projection.revision,request.reference.revision);assert.equal(projection.contentHash,request.reference.contentHash);
  assert.ok(Object.isFrozen(projection.translated));assert.equal(JSON.stringify(original),before);
  for(const invalid of [{...response,key:'wrong'},{...response,targetLanguage:'fr'},{...response,fields:{}},
   {...response,fields:{title:'Title',summary:'Invented'}},{...response,outcomes:{}},{...response,outcomes:{title:'success'}},
   {key:response.key,targetLanguage:response.targetLanguage,fields:response.fields},{...response,extra:'untrusted'}]){
   assert.equal(accept(original,approval,invalid),null);
  }
  assert.equal(accept(original,approval,response,'fr'),null);assert.equal(accept(original,null,response),null);
  assert.equal(accept(original,{...approval,decisionId:'revoked-or-replaced'},response),null);
  assert.equal(accept(original,approval,response,approval.targetLanguage,Date.parse(approval.expiresAt)),null);
 }
});

test('unsafe outputs and normalized no-ops cannot be described as translated',()=>{
 const original=card(),approval=grant(original),request=prepare(original,approval);
 for(const value of [original.title,' '+original.title+' ','<script>bad</script>','text\u202e','text\u0000','\ud800','x'.repeat(12001),'']){
  assert.equal(accept(original,approval,reply(request,{title:value})),null,JSON.stringify(value));
 }
 const result=accept(original,approval,reply(request,{title:'Traducere cu apostrof, & si emoji 🌍'}));
 assert.ok(result);assert.equal(result.translated.title,'Traducere cu apostrof, & si emoji 🌍');
});

test('source availability bounds grant lifetime and a later source expiry invalidates the response',()=>{
 const original=localSource(),approval=grant(original,{expiresAt:iso(now+600000)}),request=prepare(original,approval);
 assert.equal(request.expiresAt,original.card.validTo);
 const response=reply(request,{title:'Bucharest transport fixture'});assert.ok(accept(original,approval,response));
 assert.equal(accept(original,approval,response,'en',Date.parse(original.card.validTo)),null);
});

test('unchanged proper names require explicit per-field provider outcome and separate current review',()=>{
 const original=card({title:'DLKT'}),approval=grant(original,{fields:['title','summary']}),request=prepare(original,approval);
 const response=reply(request,{title:'DLKT',summary:'Un extras controlat.'});
 const human=review(request,'title','DLKT');
 assert.equal(accept(original,approval,response,'ro',now,[human]),null);
 response.outcomes.title='unchanged';
 assert.equal(accept(original,approval,response),null);
 const projection=accept(original,approval,response,'ro',now,[human]);assert.ok(projection);
 assert.deepEqual(projection.outcomes,{title:'unchanged',summary:'translated'});
 assert.deepEqual(projection.unchangedReviewIds,{title:human.decisionId});
 assert.equal(projection.translated.title,'DLKT');assert.equal(projection.expiresAt,human.expiresAt);
 assert.equal(accept(original,approval,{...response,trustedUnchangedReviews:[human]}),null);
});

test('unchanged reviews cannot be replayed across requests, fields, bytes, times or approvals',()=>{
 const original=card({title:'DLKT'}),approval=grant(original),request=prepare(original,approval);
 const response={...reply(request,{title:'DLKT'}),outcomes:{title:'unchanged'}},human=review(request,'title','DLKT');
 for(const patch of [{requestKey:'x'.repeat(64)},{field:'summary'},{outputHash:'a'.repeat(64)},{approved:false},{reason:'no-change'},
  {reviewerId:''},{decisionId:''},{reviewedAt:iso(now+1)},{reviewedAt:iso(now-6000)},{expiresAt:iso(now)},
  {expiresAt:iso(now+120001)},{expiresAt:'2026-11-31T12:00:00Z'},{privateNote:'untrusted'}]){
  assert.equal(accept(original,approval,response,'ro',now,[{...human,...patch}]),null,JSON.stringify(patch));
 }
 assert.equal(accept(original,approval,response,'ro',now,[human,human]),null);
 assert.equal(accept(original,approval,{...response,fields:{title:'DLKT '}},'ro',now,[human]),null);
 assert.equal(accept(original,approval,{...response,fields:{title:'Changed'}},'ro',now,[human]),null);
 assert.equal(accept(original,approval,response,'ro',Date.parse(human.expiresAt),[human]),null);
 const other=grant(original,{targetLanguage:'fr'}),foreign=prepare(original,other);
 assert.equal(accept(original,other,{...response,key:foreign.key,targetLanguage:'fr'},'fr',now,[human]),null);
});

test('local names have the same explicit unchanged-review boundary as global names',()=>{
 const original=localSource({title:'Bucuresti'}),approval=grant(original),request=prepare(original,approval);
 const response={...reply(request,{title:'Bucuresti'}),outcomes:{title:'unchanged'}};
 assert.equal(accept(original,approval,response),null);
 const human=review(request,'title','Bucuresti');
 const projection=accept(original,approval,response,'en',now,[human]);assert.ok(projection);
 assert.equal(projection.kind,'local');assert.equal(projection.unchangedReviewIds.title,human.decisionId);
});
