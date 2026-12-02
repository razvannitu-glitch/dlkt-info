import test from 'node:test';
import assert from 'node:assert/strict';
import {
 parseEditorialTranslationQuery,validEditorialTranslationQuery,editorialTranslationUrl,validEditorialTranslationReply,
 editorialSameLanguage,editorialLanguage,editorialTranslationFailure,
} from '../.build/src/iceo/editorial-translation-contracts.js';
import {readEditorialTranslationConfiguration,editorialTranslationBudgetRoot} from '../.build/src/iceo/editorial-translation-configuration.js';
import {createEditorialTranslationRightsRegistry} from '../.build/src/iceo/editorial-translation-registry.js';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {NOW,iso,sha,environment,configuration,fixture,success,registry} from './fixtures/editorial-translation.mjs';

test('strict exact query carries only server-resolved identifiers across every target locale',async()=>{
 for(const kind of ['global','local']){
  const item=await fixture({kind});
  for(const {code} of LOCALES){
   const query={...item.query,targetLanguage:code};
   assert.equal(validEditorialTranslationQuery(query),true);assert.deepEqual(parseEditorialTranslationQuery(editorialTranslationUrl(query)),query);
  }
  for(const patch of [{targetLanguage:null},{targetLanguage:'en-US'},{targetLanguage:'tl'},{targetLanguage:'RO'},{targetLanguage:'und'},
   {revision:'x'},{id:'https://example.com'},{epoch:'01'},{epoch:'9007199254740992'},{cityId:'../1'},{text:'untrusted input'},{sourceUrl:'https://example.com'}])
   assert.equal(validEditorialTranslationQuery({...item.query,...patch}),false,JSON.stringify(patch));
  const path=editorialTranslationUrl(item.query);
  for(const url of [path+'&text=Hello',path+'&target=ro',path+'&revision='+item.query.revision,path+'#other',
   'https://reader.example'+path,'//reader.example'+path,path.replace('/api/news-translate','/api/other'),path+'&epoch=2',
   path.replace('target=','target=%00'),path.replace('revision=','revision=x')])
   assert.throws(()=>parseEditorialTranslationQuery(url),{code:'TRANSLATION_INVALID_REQUEST'},url);
 }
});

test('public replies reject wrong correlation, fields, outcomes, language, expiry, HTML and invalid failure shapes',async()=>{
 const {query}=await fixture(),good=success(query);assert.equal(validEditorialTranslationReply(good,query,NOW),true);
 for(const patch of [{query:{...query,epoch:'2'}},{query:{...query,targetLanguage:'fr'}},{key:'x'},{expiresAt:iso(NOW)},
  {expiresAt:'2026-02-31T12:00:00.000Z'},{provider:'untrusted'},{fields:{body:'full article'}},{fields:{title:'<b>unsafe</b>'}},
  {fields:{title:'x'.repeat(12001)}},{outcomes:{title:'success'}},{outcomes:{title:'original'}},{sourceLanguages:{title:'und'}},
  {sourceLanguages:{title:'ro'}},{sourceLanguages:{}},{extra:'private'}])
  assert.equal(validEditorialTranslationReply({...good,...patch},query,NOW),false,JSON.stringify(patch));
 assert.equal(validEditorialTranslationReply({...good,fields:{title:'新'.repeat(5000)}},query,NOW),true);
 assert.equal(validEditorialTranslationReply({...good,fields:{title:'متن '.repeat(1200)}},query,NOW),true);
 for(const code of ['TRANSLATION_DISABLED','TRANSLATION_PENDING','TRANSLATION_RATE_LIMITED','TRANSLATION_OUTPUT_REJECTED']){
  const failure=editorialTranslationFailure(code);assert.equal(validEditorialTranslationReply(failure,query,NOW),true);
  assert.equal(validEditorialTranslationReply({...failure,extra:'private'},query,NOW),false);
  assert.equal(validEditorialTranslationReply({...failure,retryAfter:0},query,NOW),false);
 }
 assert.equal(validEditorialTranslationReply({...editorialTranslationFailure('TRANSLATION_DISABLED'),status:'pending'},query,NOW),false);
});

test('item language is explicit and Chinese writing systems are not conflated',()=>{
 for(const value of ['und','und-Latn','mul','zxx','en_us','EN','',null])assert.equal(editorialLanguage(value),false);
 for(const value of ['en','en-US','zh-Hant-TW','fa','ur'])assert.equal(editorialLanguage(value),true);
 for(const [source,target,expected] of [['en-GB','en',true],['en','ro',false],['zh-Hant-TW','zh-Hant',true],
  ['zh-Hans-TW','zh-Hant',false],['zh-TW','zh-Hant',true],['zh-CN','zh-Hans',true],['zh-Latn','zh-Hans',false]])
  assert.equal(editorialSameLanguage(source,target),expected,source+' -> '+target);
});

test('configuration is disabled by default and incomplete or loosely parsed activation cannot enable work',()=>{
 assert.equal(readEditorialTranslationConfiguration({}).state,'disabled');
 for(const flag of ['0',''])assert.equal(readEditorialTranslationConfiguration({DLKT_INFO_TRANSLATION_ENABLED:flag}).state,'disabled');
 const env=environment();assert.equal(readEditorialTranslationConfiguration(env).state,'ready');
 for(const key of Object.keys(env)){
  const incomplete={...env};delete incomplete[key];
  assert.notEqual(readEditorialTranslationConfiguration(incomplete).state,'ready',key);
 }
 for(const patch of [
  {DLKT_INFO_TRANSLATION_ENABLED:'true'},{DLKT_INFO_TRANSLATION_GOOGLE_API_KEY:'invalid secret with spaces'},
  {DLKT_INFO_TRANSLATION_PROJECT_ID:'bad/url'},{DLKT_INFO_TRANSLATION_REGISTRY_SHA256:'bad'},
  {DLKT_INFO_TRANSLATION_DAILY_CODEPOINT_LIMIT:'1e5'},{DLKT_INFO_TRANSLATION_MINUTE_CODEPOINT_LIMIT:'-1'},
  {DLKT_INFO_TRANSLATION_MONTHLY_CODEPOINT_LIMIT:'99999'},{DLKT_INFO_TRANSLATION_MONTHLY_READ_LIMIT:'199'},
  {DLKT_INFO_TRANSLATION_MINUTE_READ_LIMIT:'49'},{DLKT_INFO_TRANSLATION_MINUTE_PROVIDER_REQUEST_LIMIT:'101'},
  {DLKT_INFO_TRANSLATION_ALLOWED_ORIGINS:'["http://reader.example"]'},
  {DLKT_INFO_TRANSLATION_ALLOWED_ORIGINS:'["https://reader.example/"]'},
  {DLKT_INFO_TRANSLATION_ALLOWED_ORIGINS:'["https://reader.example","https://reader.example"]'},
  {DLKT_INFO_TRANSLATION_BLOB_TOKEN:'not a credential'},
 ])assert.equal(readEditorialTranslationConfiguration({...env,...patch}).state,'blocked',Object.keys(patch)[0]);
 const rotated=configuration({...env,DLKT_INFO_TRANSLATION_INSTANCE_ID:'33333333-3333-4333-8333-333333333333'});
 assert.equal(editorialTranslationBudgetRoot(rotated.projectId),editorialTranslationBudgetRoot(configuration(env).projectId));
 const oidc={...env,DLKT_INFO_TRANSLATION_BLOB_TOKEN:undefined,DLKT_INFO_TRANSLATION_STORE_ID:'fixture_store_123',VERCEL_OIDC_TOKEN:'fixture_oidc_not_a_credential_123'};
 assert.equal(configuration(oidc).auth.mode,'oidc');
});

test('read-only registry requires exact provider approval, pinned body, current times and distinct instance/budget',async()=>{
 const item=await fixture(),reader=createEditorialTranslationRightsRegistry(item.storage,item.config);
 const good=await reader.read(NOW);assert.equal(good.revision,1);assert.equal(Object.isFrozen(good.grants),true);
 const before=item.storage.list();await reader.read(NOW);assert.deepEqual(item.storage.list(),before);
 await item.replaceRights({...item.rights,revision:2});await assert.rejects(reader.read(NOW),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'});
 for(const patch of [{revision:0},{instanceId:'33333333-3333-4333-8333-333333333333'},{budgetId:'33333333-3333-4333-8333-333333333333'},
  {expiresAt:iso(NOW)},{reviewedAt:iso(NOW+1)},{grants:[null]},{unchangedReviews:[null]},{extra:'private'},
  {provider:{...item.rights.provider,billingApproved:false}},{provider:{...item.rights.provider,storageApproved:false}},
  {provider:{...item.rights.provider,transmissionApproved:false}},{provider:{...item.rights.provider,projectId:'other-fixture'}},
  {provider:{...item.rights.provider,decisionId:'other'}},{provider:{...item.rights.provider,expiresAt:iso(NOW+1)}}
 ]){
  const value=registry(item.config,[item.approval],patch),body=JSON.stringify(value);
  await item.replaceRights(value);const config={...item.config,registrySha256:sha(body)};
  await assert.rejects(createEditorialTranslationRightsRegistry(item.storage,config).read(NOW),{code:'TRANSLATION_RIGHTS_UNAVAILABLE'},JSON.stringify(patch));
 }
 assert.equal(item.storage.list().length,2);
});
