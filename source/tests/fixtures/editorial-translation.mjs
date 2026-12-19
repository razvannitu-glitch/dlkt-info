import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cardContent} from '../../.build/src/iceo/card-validation.js';
import {ICEO_SOURCES} from '../../.build/src/iceo/registry.js';
import {newsCard} from '../../.build/src/local/service.js';
import {newsTopic,newsGeographicAnchors} from '../../.build/src/local/news-policy.js';
import {normalizeEditorialTranslationSource,prepareEditorialReading} from '../../.build/src/iceo/editorial-translation.js';
import {readEditorialTranslationConfiguration,editorialTranslationRoot,editorialTranslationBudgetRoot,EDITORIAL_TRANSLATION_TRANSLATOR_VERSION} from '../../.build/src/iceo/editorial-translation-configuration.js';
import {EDITORIAL_TRANSLATION_PROVIDER,EDITORIAL_TRANSLATION_VERSION} from '../../.build/src/iceo/editorial-translation-contracts.js';
import {EDITORIAL_TRANSLATION_REGISTRY_VERSION} from '../../.build/src/iceo/editorial-translation-registry.js';
import {editorialTranslationInitialBudget} from '../../.build/src/iceo/editorial-translation-store.js';
import {InMemoryOperationalLedgerStorage} from '../../.build/src/operational-ledger/storage.js';
import {local} from './news-corpus.mjs';

export const NOW=Date.parse('2026-12-02T12:00:00.000Z');
export const iso=value=>new Date(value).toISOString();
export const sha=value=>createHash('sha256').update(value,'utf8').digest('hex');
export const hash=value=>sha(JSON.stringify(value));
export const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
export const until=async predicate=>{for(let turn=0;turn<100;turn++){if(predicate())return;await new Promise(resolve=>setImmediate(resolve));}assert.fail('Expected fixture event did not occur');};
export function original(kind='global',{now=NOW,...patch}={}){
 if(kind==='global'){
  const source=ICEO_SOURCES.find(value=>value.id==='ecb-news');assert.ok(source);
  const url='https://www.ecb.europa.eu/press/pr/date/2026/html/editorial-runtime-fixture.en.html';
  const value={id:hash(url).slice(0,24),identity:url,title:'A controlled headline',summary:'A controlled excerpt.',topic:'business',kind:'publication',
   sourceUrl:url,publisher:source.publisher,sourceIds:[source.id],date:iso(now-10000),dateLabel:'Published',observedAt:iso(now-1000),
   boundary:'Synthetic translation fixture, never a publisher approval.',attribution:'Synthetic fixture.',sourceState:'verified',deadline:null,version:null,...patch};
  return {kind,card:Object.freeze({...value,contentHash:hash(cardContent(value))})};
 }
 const fixture=local(1,{now}),value={...fixture.snapshot.articles[0],...patch};
 const article={...value,topic:newsTopic(value.title,value.summary),geoAnchors:newsGeographicAnchors(value.title,value.summary,value.sourceId,fixture.city)};
 return {kind,card:newsCard(article,fixture.city)};
}
/** Synthetic test-only authority. Nothing in this helper provisions a real grant, key, account or storage object. */
export function grant(source,{now=NOW,detect=false,...patch}={}){
 const normalized=normalizeEditorialTranslationSource(source,now);assert.ok(normalized);
 const {fields,availableUntil,...reference}=normalized;
 return {...reference,decisionId:'fixture-decision',...(detect?{sourceMode:'detect',detectionApproved:true}:{sourceLanguage:source.kind==='global'?'en':'ro'}),
  targetLanguage:source.kind==='global'?'ro':'en',translatorVersion:EDITORIAL_TRANSLATION_TRANSLATOR_VERSION,fields:['title'],
  evidenceUrl:'https://example.com/synthetic-fixture-rights',reviewedAt:iso(now-5000),expiresAt:iso(now+120000),
  transmissionApproved:true,publicationApproved:true,...patch};
}
export function environment(patch={}){
 return {
  DLKT_INFO_TRANSLATION_ENABLED:'1',DLKT_INFO_TRANSLATION_INSTANCE_ID:'11111111-1111-4111-8111-111111111111',
  DLKT_INFO_TRANSLATION_BUDGET_ID:'22222222-2222-4222-8222-222222222222',DLKT_INFO_TRANSLATION_PROJECT_ID:'dlkt-fixture-project',
  DLKT_INFO_TRANSLATION_REGISTRY_SHA256:'a'.repeat(64),DLKT_INFO_TRANSLATION_PROVIDER_APPROVAL_ID:'fixture-provider-approval',
  DLKT_INFO_TRANSLATION_GOOGLE_API_KEY:'fixture_key_is_not_a_credential_12345',
  DLKT_INFO_TRANSLATION_BLOB_TOKEN:'vercel_blob_rw_fixture_only_not_a_credential_0123456789',
  DLKT_INFO_TRANSLATION_DAILY_CODEPOINT_LIMIT:'100000',DLKT_INFO_TRANSLATION_MONTHLY_CODEPOINT_LIMIT:'200000',
  DLKT_INFO_TRANSLATION_MINUTE_CODEPOINT_LIMIT:'10000',DLKT_INFO_TRANSLATION_MINUTE_PROVIDER_REQUEST_LIMIT:'50',
  DLKT_INFO_TRANSLATION_MINUTE_READ_LIMIT:'200',DLKT_INFO_TRANSLATION_MONTHLY_READ_LIMIT:'10000',
  DLKT_INFO_TRANSLATION_ALLOWED_ORIGINS:'["https://reader.example"]',...patch,
 };
}
export function configuration(env=environment()){const value=readEditorialTranslationConfiguration(env);assert.equal(value.state,'ready');return value;}
export function registry(config,grants,{now=NOW,...patch}={}){
 return {version:EDITORIAL_TRANSLATION_REGISTRY_VERSION,instanceId:config.instanceId,budgetId:config.budgetId,revision:1,
  reviewedAt:iso(now-4000),expiresAt:iso(now+600000),provider:{id:EDITORIAL_TRANSLATION_PROVIDER,projectId:config.projectId,
   decisionId:config.providerApprovalId,reviewedAt:iso(now-6000),expiresAt:iso(now+3600000),transmissionApproved:true,billingApproved:true,storageApproved:true},
  grants,unchangedReviews:[],...patch};
}
const fixtureTitles=Object.freeze({en:'A headline translated for verification.',ro:'Titlu tradus pentru verificare.',it:'Un titolo tradotto per la verifica.'});
export const providerReply=(request,fields={title:fixtureTitles[request.input.targetLanguage]??'Titlu tradus pentru verificare.'},sourceLanguages)=>({
 key:request.key,targetLanguage:request.input.targetLanguage,fields,outcomes:Object.fromEntries(Object.keys(fields).map(field=>[field,'translated'])),
 ...(sourceLanguages===undefined?{}:{sourceLanguages}),
});
export function success(query,fields={title:'Titlu tradus pentru verificare.'},patch={}){
 return {version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query,key:'b'.repeat(64),expiresAt:iso(NOW+60000),provider:EDITORIAL_TRANSLATION_PROVIDER,
  fields,outcomes:Object.fromEntries(Object.keys(fields).map(field=>[field,'translated'])),sourceLanguages:Object.fromEntries(Object.keys(fields).map(field=>[field,'en'])),...patch};
}
export async function fixture({kind='global',now=NOW,originalPatch={},grantPatch={},envPatch={},registryPatch={},sourceOverride,storage=new InMemoryOperationalLedgerStorage()}={}){
 const source=sourceOverride??original(kind,{now,...originalPatch}),approval=grant(source,{now,...grantPatch});
 const env=environment(envPatch),initial=configuration(env),rights=registry(initial,[approval],{now,...registryPatch});
 const body=JSON.stringify(rights);env.DLKT_INFO_TRANSLATION_REGISTRY_SHA256=sha(body);const config=configuration(env);
 const rightsPath=editorialTranslationRoot(config.instanceId)+'/rights.json',budgetPath=editorialTranslationBudgetRoot(config.projectId)+'/ledger.json';
 await storage.create(rightsPath,body);await storage.create(budgetPath,editorialTranslationInitialBudget(config,now));
 const query={id:approval.cardId,revision:approval.revision,cityId:approval.cityId,epoch:'1',targetLanguage:approval.targetLanguage};
 const request=prepareEditorialReading(source,approval,query.targetLanguage,EDITORIAL_TRANSLATION_TRANSLATOR_VERSION,now);assert.ok(request);
 let current=source,time=now;
 const lookups=[],corpus={async lookup(reference,epoch){lookups.push({reference,epoch});return current;}};
 const replaceRights=async value=>{const stored=await storage.read(rightsPath);assert.ok(stored);await storage.compareAndSwap(rightsPath,JSON.stringify(value),stored.etag);};
 const budget=async()=>JSON.parse((await storage.read(budgetPath)).body);
 return {source,approval,env,config,rights,rightsPath,budgetPath,query,request,storage,corpus,lookups,replaceRights,budget,
  clock:()=>time,advance:amount=>{time+=amount;},setSource:value=>{current=value;}};
}
