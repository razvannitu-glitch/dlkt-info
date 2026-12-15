import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,readFileSync,statSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {prepareOwnEditorialDossier,buildMultilingualCatalogs} from '../../scripts/prepare-reviewed-readings.mjs';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {reviewedEvidenceDigest} from '../.build/src/iceo/reviewed-event-briefs.js';
import {findCity} from '../.build/src/local/cities.js';
import {normalizeNewsEditionContext,newsEditionPageQuery} from '../.build/src/iceo/news-edition-context.js';
import * as contracts from '../.build/src/iceo/own-editorial-pilot-contracts.js';
import * as gateway from '../.build/src/iceo/own-editorial-gateway.js';
import {OwnEditorialPilot} from '../.build/src/iceo/own-editorial-pilot.js';
import {handleOwnEditorialPilot} from '../.build/src/admin/own-editorial-pilot.js';
import {InMemoryOperationalLedgerStorage,OperationalLedgerConflictError} from '../.build/src/operational-ledger/storage.js';
import {article,epoch,CorpusMemoryStore,NOW,hash} from './fixtures/news-corpus.mjs';

const operator='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const city=findCity('683506'),release={gitCommitSha:'a'.repeat(40),manifestSha256:'b'.repeat(64)};
const signing='own-editorial-pilot-offline-fixture-signing-key-'.repeat(2);
const byteHash=value=>createHash('sha256').update(value,'utf8').digest('hex');
const textTitle='The city council approved a detailed plan to improve public transport services';
const textSummary='The decision follows a public consultation and provides additional routes and more frequent services for residents throughout the city.';
const variants=()=>contracts.OWN_PILOT_LOCALES.map(locale=>({locale,title:textTitle,summary:textSummary}));
const generationId=number=>'gen_'+String(number).padStart(26,'0');
const reply=number=>({id:generationId(number),model:contracts.OWN_PILOT_MODEL,
 choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:JSON.stringify({readings:variants()})}}],
 usage:{prompt_tokens:100,completion_tokens:100,total_tokens:200}});
const usage=number=>({data:{id:generationId(number),model:contracts.OWN_PILOT_MODEL,provider_name:'vertex',is_byok:false,
 streamed:false,finish_reason:'stop',total_cost:0.00028,gateway_cost:0.00028,usage:0.00028,market_cost:0.00028,
 surcharge_cost:0,upstream_inference_cost:0,tokens_prompt:100,tokens_completion:100,native_tokens_prompt:100,
 native_tokens_completion:100,native_tokens_reasoning:0,native_tokens_cached:0,native_tokens_cache_creation:0,billable_web_search_calls:0}});
const model=()=>({data:{id:contracts.OWN_PILOT_MODEL,endpoints:[{provider_name:'vertex',context_length:1_000_000,max_completion_tokens:65_000,
 supported_parameters:['max_tokens','response_format'],supports_implicit_caching:true,
 pricing:{prompt:'0.0000003',completion:'0.0000025',input_cache_read:'0.00000003',internal_reasoning:'0'}}]}});
// Synthetic credit fixture, not a live balance or paid-tier access assertion.
const credits={balance:'3.00',total_used:'0.00'};
const empty=locale=>({version:1,locale,rows:[]});

async function captured({count=1,matching=false,now=NOW,observed=now}={}){
 const cards=Array.from({length:count},(_,index)=>{
  const card={...article(index+1000,{now,published:Math.min(now,observed)-10_000,observed}),title:count===1?textTitle:
   matching?'Researchers independently confirm a detailed quantum computing result at the international laboratory':
   'COP31: New draft deal aims to avert collapse of talks at climate summit'};
  return {...card,contentHash:hash(cardContent(card))};
 });
 const service=new NewsPageService(new CorpusMemoryStore([epoch(cards,[],{now})]),signing,()=>now);
 const context=normalizeNewsEditionContext({language:'ro',cityId:city.id,city,countryCode:city.countryCode,cityConfirmed:true,
  geographicHome:true,filter:'all',period:'recent',sourceScope:'all',selection:'browse',pageLease:true,positionLease:true});
 const request=newsEditionPageQuery(context,null).toString(),query=parseNewsPageRequest('/api/news-page?'+request),pages=[];
 let cursor=null;
 do{
  const page=await service.read({...query,cursor}),record={cursor,receivedAt:now,page,sources:[]};
  for(const item of page.items){
   if(!item.story?.nextSourcesCursor)continue;
   const group={itemKey:item.key,pages:[]};let next=item.story.nextSourcesCursor;
   do{const sourcePage=await service.readSources(next);group.pages.push({cursor:next,receivedAt:now,page:sourcePage});next=sourcePage.nextCursor;}while(next);
   record.sources.push(group);
  }
  pages.push(record);cursor=page.nextCursor;
 }while(cursor);
 const capture={version:'dlkt-reading-edition-capture-1',release,request,city,pages},item=pages[0].page.items[0];
 const sources=[{kind:item.kind,card:item.card},...(item.story?.related??[]),...pages[0].sources.flatMap(group=>group.pages.flatMap(record=>record.page.sources))];
 const review={url:item.card.sourceUrl,evidenceSha256:await reviewedEvidenceDigest(sources),
  facts:[{claim:'The reports describe the same event and provide the source evidence for editorial review.',sourceUrls:sources.map(source=>source.card.sourceUrl)}],
  evidence:sources.map(source=>({url:source.card.sourceUrl,note:'Operator-reviewed factual evidence; the draft still requires semantic review.'}))};
 return {capture,review,sources};
}
async function fixture(captureOptions={}){
 const source=await captured(captureOptions),dossier=await prepareOwnEditorialDossier(source.capture,source.review,{clock:()=>NOW});
 const approval={version:'dlkt-own-editorial-pilot-approval-1',decisionId:'c'.repeat(64),projectId:contracts.OWN_PILOT_PROJECT,
  operatorId:operator,dossierSha256:contracts.ownEditorialDossierHash(dossier),policy:contracts.OWN_PILOT_POLICY,
  approvedAt:new Date(NOW).toISOString(),expiresAt:new Date(NOW+1_800_000).toISOString(),maxDispatches:2,maxNanoUsd:1_000_000_000};
 const storage=new InMemoryOperationalLedgerStorage(),calls={preflight:0,generate:0,lookup:0};
 const transport={async preflight(){calls.preflight++;return gateway.checkedOwnPilotPreflight(model(),credits);},
  async generate(body){calls.generate++;const persisted=JSON.parse(storage.list()[0].body);
   assert.equal(persisted.attempts.at(-1).state,'reserved');assert.equal(persisted.attempts.at(-1).requestSha256,byteHash(body));
   return reply(calls.generate);},
  async generation(id){calls.lookup++;return usage(Number(id.slice(4)));}};
 const create=(extra={})=>new OwnEditorialPilot({approval,storage,gateway:transport,clock:()=>NOW,...extra});
 return {...source,dossier,approval,storage,calls,transport,create};
}

test('complete real source continuation binds all 27 originals without changing the raw capture',async()=>{
 const {capture,review,sources}=await captured({count:27}),before=JSON.stringify(capture);
 assert.equal(capture.pages[0].sources[0].pages.length,2);
 const dossier=await prepareOwnEditorialDossier(capture,review,{clock:()=>NOW});
 assert.equal(dossier.sources.length,27);assert.equal(dossier.evidenceSha256,await reviewedEvidenceDigest(sources));
 assert.equal(dossier.capture.sha256,byteHash(before));assert.equal(JSON.stringify(capture),before);
 for(const change of [value=>value.pages[0].sources[0].pages.pop(),value=>{value.pages[0].sources[0].pages[0].cursor='wrong';}]){
  const broken=structuredClone(capture);change(broken);await assert.rejects(prepareOwnEditorialDossier(broken,review,{clock:()=>NOW}));
 }
 const short={...review,evidence:review.evidence.slice(0,-1)};
 await assert.rejects(prepareOwnEditorialDossier(capture,short,{clock:()=>NOW}),/PILOT_SOURCE_MEMBERSHIP/);
 await assert.rejects(prepareOwnEditorialDossier(capture,review,{clock:()=>NOW+3_600_001}),/PILOT_SOURCE_INVALID/);
 const headline=await captured({count:27,matching:true});
 await assert.rejects(prepareOwnEditorialDossier(headline.capture,headline.review,{clock:()=>NOW}),/complete source evidence/);
});

test('the actual offline CLI writes an exclusive private dossier and cannot authorize or overwrite it',async()=>{
 const {capture,review}=await captured({now:Date.now()}),directory=mkdtempSync(join(tmpdir(),'dlkt-own-pilot-cli-'));
 try{
  const capturePath=join(directory,'capture.json'),factsPath=join(directory,'facts.json'),output=join(directory,'dossier.json');
  writeFileSync(capturePath,JSON.stringify(capture));writeFileSync(factsPath,JSON.stringify(review));
  const script=fileURLToPath(new URL('../../scripts/prepare-own-editorial-pilot.mjs',import.meta.url)),args=[script,capturePath,factsPath,output];
  const result=JSON.parse(execFileSync(process.execPath,args,{encoding:'utf8',stdio:['ignore','pipe','pipe']})),raw=readFileSync(output,'utf8');
  assert.equal(result.status,'prepared-not-authorized');assert.equal(result.inferenceCalls,0);assert.equal(result.automaticPublication,false);
  assert.equal(result.requiredPairs,30);assert.equal(result.dossierSha256,contracts.ownEditorialDossierHash(JSON.parse(raw)));
  assert.equal(statSync(output).mode&0o777,0o600);assert.equal(Object.hasOwn(JSON.parse(raw),'approval'),false);
  assert.throws(()=>execFileSync(process.execPath,args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}),/EEXIST/);
  assert.equal(readFileSync(output,'utf8'),raw);
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test('missing approval, wrong operator and altered approved facts perform no storage write or provider work',async()=>{
 const f=await fixture();
 assert.equal((await f.create({approval:null}).perform('advance',f.dossier,operator)).status,'disabled');
 await assert.rejects(f.create().perform('advance',f.dossier,other),/PILOT_OPERATOR_FORBIDDEN/);
 const altered=structuredClone(f.dossier);altered.facts[0].claim='Different operator wording has not been approved.';
 await assert.rejects(f.create().perform('advance',altered,operator),/PILOT_DOSSIER_CHANGED/);
 assert.deepEqual(f.calls,{preflight:0,generate:0,lookup:0});assert.equal(f.storage.list().length,0);
});

test('two stages require persisted reservations and reconciled real usage; extra attempts never dispatch',async()=>{
 const f=await fixture(),pilot=f.create();
 let result=await pilot.perform('advance',f.dossier,operator);
 assert.equal(result.status,'awaiting-cost');assert.equal(result.attempts,1);assert.equal(result.chargedNanoUsd,null);
 await pilot.perform('advance',f.dossier,operator);assert.equal(f.calls.generate,1);
 result=await pilot.perform('reconcile',f.dossier,operator);assert.equal(result.status,'draft-ready');
 assert.equal(result.draft.requiredPairs,30);assert.ok(result.draft.confirmedPairs<30);assert.ok(result.draft.pending.includes('ja'));
 assert.equal(result.draft.status,'requires-editorial-review');
 await pilot.perform('advance',f.dossier,operator);assert.equal(f.calls.generate,2);
 result=await pilot.perform('reconcile',f.dossier,operator);
 assert.equal(result.status,'review-ready');assert.equal(result.attempts,2);assert.equal(result.automaticPublication,false);
 assert.equal(result.reservedNanoUsd,956_825_600);assert.equal(result.chargedNanoUsd,560_000);
 await pilot.perform('advance',f.dossier,operator);assert.equal(f.calls.generate,2);
 const en=result.draft.story.readings.find(reading=>reading.locale==='en');assert.ok(en);
 const catalogs=await buildMultilingualCatalogs(f.capture,[{...result.draft.story,readings:[en]}],empty);
 assert.equal(catalogs.en.rows.length,1);assert.equal(catalogs.en.rows[0].evidenceSha256,f.dossier.evidenceSha256);
 assert.equal(f.storage.list().length,1);assert.match(f.storage.list()[0].pathname,/^dlkt-info\/own-editorial-pilot\/v1\//);
});

test('concurrent clients produce one reservation and one generation, not two independent budgets',async()=>{
 const f=await fixture(),out=await Promise.allSettled([f.create().perform('advance',f.dossier,operator),f.create().perform('advance',f.dossier,operator)]);
 assert.equal(f.calls.generate,1);assert.equal(JSON.parse(f.storage.list()[0].body).attempts.length,1);
 assert.ok(out.some(value=>value.status==='fulfilled'));assert.ok(out.every(value=>value.status==='fulfilled'||value.reason instanceof OperationalLedgerConflictError));
});

test('a lost reservation acknowledgement and a lost completion write cannot replay the generation',async()=>{
 for(const point of ['reserve','completion']){
  const f=await fixture(),delegate=f.storage;let once=true;
  const storage={read:delegate.read.bind(delegate),async create(path,body){const saved=await delegate.create(path,body);
   if(point==='reserve'&&once){once=false;throw Error('ack lost');}return saved;},
   async compareAndSwap(path,body,etag){if(point==='completion'&&once){once=false;throw Error('write unavailable');}
    return delegate.compareAndSwap(path,body,etag);}};
  await assert.rejects(f.create({storage}).perform('advance',f.dossier,operator));
  const result=await f.create({storage}).perform('advance',f.dossier,operator);
  assert.equal(result.status,'unknown');assert.equal(f.calls.generate,point==='reserve'?0:1);
  assert.equal(result.attempts,1);assert.equal(result.chargedNanoUsd,null);
 }
});

test('timeouts, malformed results and unknown cost consume the slot and never trigger retry or a second generation',async()=>{
 for(const kind of ['timeout','malformed','cost']){
  const f=await fixture(),controller=new AbortController();
  const transport={...f.transport,
   async generate(body,signal){f.calls.generate++;
    if(kind==='timeout'){controller.abort();return new Promise(()=>{});}
    return kind==='malformed'?{...reply(1),choices:[]} : reply(1);},
   async generation(){f.calls.lookup++;return null;}};
  const pilot=f.create({gateway:transport});
  const result=await pilot.perform('advance',f.dossier,operator,controller.signal);
  assert.equal(result.status,kind==='cost'?'awaiting-cost':'unknown');
  if(kind==='cost')for(let i=0;i<4;i++)await pilot.perform('reconcile',f.dossier,operator);
  await pilot.perform('advance',f.dossier,operator);assert.equal(f.calls.generate,1);
  assert.equal(f.calls.lookup,kind==='cost'?2:0);
 }
});

test('cost can be reconciled after evidence expires, but expired evidence cannot start another stage',async()=>{
 const f=await fixture();await f.create().perform('advance',f.dossier,operator);
 const late=f.create({clock:()=>NOW+3_600_001});
 const result=await late.perform('reconcile',f.dossier,operator);
 assert.equal(result.status,'draft-ready');assert.equal(f.calls.lookup,1);
 await assert.rejects(late.perform('advance',f.dossier,operator),/PILOT_APPROVAL_INVALID/);assert.equal(f.calls.generate,1);
});

test('source mutation and expiry during preflight block dispatch while approval remains valid',async()=>{
 const altered=await fixture();const changed=structuredClone(altered.dossier);changed.sources[0].card.title='An altered original without a matching content hash';
 await assert.rejects(altered.create().perform('advance',changed,operator),/PILOT_SOURCE_CHANGED/);
 assert.deepEqual(altered.calls,{preflight:0,generate:0,lookup:0});assert.equal(altered.storage.list().length,0);
 const f=await fixture({observed:NOW-3_590_000});let now=NOW;
 const transport={...f.transport,async preflight(){now=NOW+20_000;return gateway.checkedOwnPilotPreflight(model(),credits);}};
 assert.ok(Date.parse(f.approval.expiresAt)>NOW+20_000);
 await assert.rejects(f.create({gateway:transport,clock:()=>now}).perform('advance',f.dossier,operator),/PILOT_SOURCE_INVALID/);
 assert.equal(f.storage.list().length,0);assert.equal(f.calls.generate,0);
});

test('preflight covers normal and cached input prices, context ceilings and output limits',()=>{
 assert.equal(contracts.OWN_PILOT_RESERVE_NANO_USD,1_048_576*300+65_536*2500);
 assert.ok(2*contracts.OWN_PILOT_RESERVE_NANO_USD<1_000_000_000);
 assert.ok(gateway.checkedOwnPilotPreflight(model(),credits));
 for(const mutate of [data=>{data.endpoints[0].pricing.prompt='0.000003';},data=>{data.endpoints[0].pricing.input_cache_read='0.000003';},
  data=>{data.endpoints[0].context_length=2_000_000;},data=>{data.endpoints[0].max_completion_tokens=100_000;},
  data=>{data.endpoints[0].pricing.input_tiers=[{min:200000,cost:'0.000003'}];},data=>{data.endpoints[0].provider_name='google';}]){
  const changed=model();mutate(changed.data);assert.throws(()=>gateway.checkedOwnPilotPreflight(changed,credits));
 }
 assert.throws(()=>gateway.checkedOwnPilotPreflight(model(),{balance:'0.00'}),/PILOT_CREDITS_UNAVAILABLE/);
});

test('request is fixed to global Vertex standard, one completion, bounded JSON, with only operator facts',async()=>{
 const f=await fixture(),body=gateway.ownPilotRequestBody(f.dossier),request=JSON.parse(body);
 assert.equal(request.model,contracts.OWN_PILOT_MODEL);assert.equal(request.max_tokens,16384);assert.equal(request.stream,false);
 assert.deepEqual(request.providerOptions.gateway,{only:['vertex'],serviceTier:'default',inferenceRegion:{scope:'global'}});
 for(const key of ['tools','web_search','maps_search','n','max_completion_tokens','user','tags'])assert.equal(Object.hasOwn(request,key),false);
 assert.ok(Buffer.byteLength(body)<=contracts.OWN_PILOT_MAX_BODY_BYTES);
 assert.doesNotMatch(request.messages[1].content,/sourceState|observedAt|contentHash/);
 assert.ok(JSON.parse(request.messages[1].content).facts.length);
 let calls=0;const transport=gateway.createOwnEditorialGateway({resolveOidcToken:()=>{calls++;throw Error('must not resolve identity');},
  fetch:async()=>{calls++;throw Error('must not fetch');}});
 for(const change of [value=>{value.model='google/other';},value=>{value.max_tokens=65536;},value=>{value.tools=[];},
  value=>{value.providerOptions.gateway.only=['google'];},value=>{value.providerOptions.gateway.inferenceRegion={scope:'zone',geoRegion:'eu'};}]){
  const broken=structuredClone(request);change(broken);assert.throws(()=>transport.generate(JSON.stringify(broken),AbortSignal.timeout(1000)),/PILOT_REQUEST_INVALID/);
 }
 assert.equal(calls,0);
});

test('actual OpenAI message metadata rejects nondefault tier or regional routing; absent default metadata is valid',()=>{
 assert.ok(gateway.checkedOwnPilotCompletion(reply(1)));
 for(const metadata of [{serviceTier:'priority'},
  {routing:{finalProvider:'vertex',modelAttempts:[{providerAttempts:[{provider:'vertex',inferenceEndpoint:{scope:'zone',geoRegion:'eu'}}]}]}},
  {routing:{finalProvider:'google',modelAttempts:[{providerAttempts:[{provider:'google'}]}]}}]){
  const value=reply(1);value.choices[0].message.provider_metadata={gateway:metadata};assert.throws(()=>gateway.checkedOwnPilotCompletion(value));
 }
 const global=reply(1);global.choices[0].message.provider_metadata={gateway:{routing:{finalProvider:'vertex',modelAttempts:[{providerAttempts:[{provider:'vertex',inferenceEndpoint:{scope:'global'}}]}]}}};
 assert.ok(gateway.checkedOwnPilotCompletion(global));
 for(const mutate of [data=>{data.model='google/other';},data=>{data.provider_name='google';},data=>{data.surcharge_cost=0.1;},
  data=>{data.is_byok=true;},data=>{data.billable_web_search_calls=1;},data=>{data.total_cost=2;},data=>{data.tokens_prompt=101;}]){
  const value=usage(1);mutate(value.data);assert.throws(()=>gateway.checkedOwnPilotUsage(value,gateway.checkedOwnPilotCompletion(reply(1))));
 }
});

test('OIDC is resolved afresh on each operation and a denied Gateway call is not retried',async()=>{
 let token=0;const calls=[];
 const transport=gateway.createOwnEditorialGateway({resolveOidcToken:()=>('fixture-token-'+(++token)).padEnd(32,'x'),
  fetch:async(url,init)=>{calls.push({url,auth:init.headers.Authorization});assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
   return new Response('{}',{status:403,headers:{'Content-Type':'application/json'}});}});
 await assert.rejects(transport.generation(generationId(1),AbortSignal.timeout(1000)),/PILOT_GATEWAY_HTTP_403/);
 await assert.rejects(transport.generation(generationId(1),AbortSignal.timeout(1000)),/PILOT_GATEWAY_HTTP_403/);
 assert.equal(calls.length,2);assert.notEqual(calls[0].auth,calls[1].auth);
 let unexpected=0;
 const missing=gateway.createOwnEditorialGateway({resolveOidcToken:()=>{throw Error('missing');},fetch:async()=>{unexpected++;throw Error('must not fetch');}});
 await assert.rejects(missing.generation(generationId(1),AbortSignal.timeout(1000)),/PILOT_OIDC_UNAVAILABLE/);assert.equal(unexpected,0);
});

const sessionToken='aaaaaaaa.bbbbbbbb.cccccccc';
const environment={NODE_ENV:'production',VERCEL_PROJECT_ID:contracts.OWN_PILOT_PROJECT,DLKT_INFO_TRANSLATION_STORE_ID:'fixture_private_store',
 DLKT_INFO_ADMIN_ENABLED:'1',DLKT_INFO_ADMIN_USER_IDS:operator,DLKT_INFO_ACCOUNT_BRIDGE_ENABLED:'1',DLKT_INFO_AUTH_EMAIL_READY:'1',
 DLKT_INFO_SUPABASE_PROJECT_REF:'abcdefghijklmnopqrst',DLKT_INFO_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',
 DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(30),DLKT_INFO_DATA_FOUNDATION_READY:'1',DLKT_INFO_AUTH_ENABLED:'1'};
const provisioning={configured:true,schemaVerified:true,capabilities:{auth:true,persistence:true}};
function request(body,changes={}){
 const req=Readable.from([JSON.stringify(body)]);return Object.assign(req,{method:'POST',url:'/internal-own-editorial-pilot',headers:{host:'www.dlkt.info',
  origin:'https://www.dlkt.info','sec-fetch-site':'same-origin','content-type':'application/json','x-dlkt-info-request':'own-editorial-pilot-v1',
  cookie:'__Host-dlkt_info_at='+sessionToken,...changes}});
}
function response(){return {statusCode:0,headers:new Map(),body:'',setHeader(key,value){this.headers.set(key,value);},end(value){this.body=value;}};}
test('dormant handler rejects auth/CSRF attacks before storage or model work and reuses verified operator identity',async()=>{
 const f=await fixture(),body={action:'advance',dossier:f.dossier};let identityCalls=0;
 const base={environment,provisioning,storage:f.storage,gateway:f.transport,clock:()=>NOW,
  activation:{approval:f.approval,storeId:environment.DLKT_INFO_TRANSLATION_STORE_ID},
  fetch:async()=>{identityCalls++;return new Response(JSON.stringify({id:operator,email:'fixture@example.test'}),{headers:{'Content-Type':'application/json'}});}};
 let res=response();await handleOwnEditorialPilot(request(body),res,{...base,activation:null});assert.equal(res.statusCode,404);assert.equal(identityCalls,0);
 for(const [headers,status]of [[{cookie:''},401],[{origin:'https://evil.example'},403],[{'sec-fetch-site':'cross-site'},403],
  [{'x-dlkt-info-request':'wrong'},403],[{host:'evil.example'},403]]){
  res=response();await handleOwnEditorialPilot(request(body,headers),res,base);assert.equal(res.statusCode,status);
 }
 assert.equal(identityCalls,0);assert.equal(f.calls.generate,0);
 res=response();await handleOwnEditorialPilot(request(body),res,{...base,fetch:async()=>new Response(JSON.stringify({id:other,email:'normal@example.test',user_metadata:{id:operator,role:'admin'}}),{headers:{'Content-Type':'application/json'}})});
 assert.equal(res.statusCode,403);assert.equal(f.calls.generate,0);
 res=response();await handleOwnEditorialPilot(request({...body,approval:f.approval}),res,base);assert.equal(res.statusCode,400);
 res=response();await handleOwnEditorialPilot(request(body),res,base);assert.equal(res.statusCode,200);assert.equal(f.calls.generate,1);
 assert.equal(res.headers.get('Cache-Control'),'private, no-store');assert.doesNotMatch(res.body,/sb_publishable_|aaaaaaaa|balance/);
});
