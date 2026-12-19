import {NewsPageService} from '../.build/src/iceo/news-page.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {validNewsReadingPlan,newsReadingPlanDigest,newsReadingPlanScopeDigest,NEWS_READING_PLAN_TTL_MS} from '../.build/src/iceo/news-reading-plan.js';
import {createHash} from 'node:crypto';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {NEWS_SOURCES} from '../.build/src/iceo/news-sources.js';
import {createNewsReadingPlanStore} from '../.build/src/iceo/news-reading-plan-store.js';
import {createNewsCorpusStore} from '../.build/src/iceo/news-corpus-store.js';
import {validNewsGlobalCard} from '../.build/src/iceo/news-page-contracts.js';
import {NOW,article,epoch,local,hash,CorpusMemoryStore} from './fixtures/news-corpus.mjs';
import {planFixture} from './fixtures/news-reading-plan.mjs';
const writer='test-only-manifest-writer-key-123456789012345678901234567890';
const environment={DLKT_INFO_SUPABASE_PROJECT_REF:'a'.repeat(20),DLKT_INFO_SUPABASE_URL:'https://'+'a'.repeat(20)+'.supabase.co',DLKT_INFO_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'b'.repeat(30),DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:writer};
const json=value=>Response.json(value);
const handle=plan=>({id:newsReadingPlanDigest(plan),digest:newsReadingPlanDigest(plan),expiresAt:plan.expiresAt});
const commit=plan=>({handle:handle(plan),plan});
const geographicQuery={language:'en',cityId:null,countryCode:null,filter:'all',sourceScope:'all',period:'recent',cursor:null,geographicHome:true,pageLease:true,positionLease:true};
function publication(index,category,topic,publisher='DW',url,title){
 const original=article(index,{category}),sourceUrl=url??(publisher==='DW'?original.sourceUrl:'https://www.theguardian.com/news/2026/nov/22/controlled-article-'+index);
 const binding=NEWS_SOURCES.find(source=>source.topic===topic&&source.id!=='editorial-frontpage');
 assert.ok(binding);
 const card={...original,id:hash(sourceUrl).slice(0,24),identity:sourceUrl,sourceUrl,publisher,topic,title:title??original.title,sourceIds:[binding.id],attribution:'Source: '+publisher+'. Open the original publication.'};
 card.contentHash=hash(cardContent(card));return card;
}
async function geographicPlan(origin,query=geographicQuery){
 const store=new CorpusMemoryStore([origin]),put=store.plans.put;let plan;
 store.plans.put=async value=>{plan=structuredClone(value);return put(value);};
 const page=await new NewsPageService(store,writer,()=>NOW+60_000).read(query);
 assert.ok(plan);
 assert.equal(validNewsReadingPlan(plan,NOW+60_000),true);
 return {plan,page};
}
function groupedOriginals(){
 return [
  ['DW','https://www.dw.com/en/science/a-12516001','science'],['BBC','https://www.bbc.com/news/articles/controlled-16002','health'],
  ['Reuters','https://www.reuters.com/technology/research-16003/','technology'],['The Guardian','https://www.theguardian.com/science/2026/nov/22/research-16004','work-education'],
  ['CNBC','https://www.cnbc.com/2026/11/22/research-16005.html','travel'],
 ].map(([publisher,url,topic],index)=>publication(16001+index,'13000000',topic,publisher,url,'Researchers disclose CVE-2026-43111 in a browser security report '+index));
}

test('a fixed receipt outlives its old epoch without extending any original evidence',async()=>{
 const original=epoch([article(101),article(102)]),startedAt=NOW+3_500_000,plan=await planFixture(original,{startedAt});
 const clock=NOW+3_650_000;
 assert.equal(validNewsGlobalCard(original.corpus.cards[0],clock),false);
 assert.equal(validNewsReadingPlan(plan,clock),true);
 assert.equal(Date.parse(plan.expiresAt),startedAt+NEWS_READING_PLAN_TTL_MS);
 assert.equal(plan.groups.flatMap(group=>group.sources).every(source=>Date.parse(source.expiresAt)<clock),true);
 assert.deepEqual(new Set(plan.groups.flatMap(group=>group.sources.map(source=>source.url))),new Set(original.corpus.cards.map(card=>card.sourceUrl)));
 assert.equal(validNewsReadingPlan(plan,Date.parse(plan.expiresAt)),false);
 assert.equal(JSON.stringify(plan).includes('Quantum computing'),false);
});
test('closed plan contract rejects hidden content, fake evidence, changed counts and duplicate originals',async()=>{
 const plan=await planFixture(epoch([article(201),article(202)]));assert.equal(validNewsReadingPlan(plan,NOW+60_000),true);
 const mutations=[
  value=>{value.groups[0].sources[0].title='Hidden retained publisher wording';},
  value=>{value.groups[0].sources[0].summary='Hidden retained summary';},
  value=>{value.groups[0].nf.body='Hidden retained body';},
  value=>{value.context.cursor='should-not-be-persisted';},
  value=>{value.groups[1].sources[0]=value.groups[0].sources[0];},
  value=>{value.articleTotal++;},value=>{value.counts['13000000']++;},
  value=>{value.groups[0].sources[0].expiresAt=value.expiresAt;},
  value=>{value.expiresAt=new Date(Date.parse(value.expiresAt)+1).toISOString();},
  value=>{value.groups[0].eventWitness={kind:'global',id:'f'.repeat(24),revision:'a'.repeat(64)};},
  value=>{value.geographicPackages={title:'Hidden retained wording'};},
 ];
 for(const mutate of mutations){const invalid=structuredClone(plan);mutate(invalid);assert.equal(validNewsReadingPlan(invalid,NOW+60_000),false,mutate.toString());}
});
test('active receipts cannot merge geographic rounds with a repeated category, canonical publication or topic',async()=>{
 const pairs=[
  ['category',publication(10001,'13000000','science'),publication(10002,'13000000','technology','The Guardian')],
  ['publisher',publication(10003,'13000000','science'),publication(10004,'07000000','health')],
  ['topic',publication(10005,'13000000','technology'),publication(10006,'15000000','technology','The Guardian')],
 ];
 for(const [axis,first,second] of pairs){
  const {plan}=await geographicPlan(epoch([first,second]));
  assert.equal(plan.groups.length,2);
  assert.deepEqual(plan.geographicPackages.international,[1,1],axis);
  const wrong=structuredClone(plan);wrong.geographicPackages.international=[2];
  assert.equal(validNewsReadingPlan(wrong,NOW+60_000),false,axis);
  // Legitimate earlier manifests retain their existing historical schema.
  const historical={...plan,orderVersion:plan.orderVersion.replace(/-geo\d+$/u,'-geo19')};
  assert.equal(validNewsReadingPlan(historical,NOW+60_000),true);
 }
 const {plan}=await geographicPlan(epoch([publication(10007,'13000000','science'),publication(10008,'07000000','health','DW',undefined,'Hospitals reopen in Romania')]),
  {...geographicQuery,cityId:'683506',countryCode:'RO',cityConfirmed:true});
 assert.deepEqual(plan.geographicPackages,{local:[],national:[1],international:[0,1]});
 const acrossScopes=structuredClone(plan);acrossScopes.geographicPackages.international=[1];
 assert.equal(validNewsReadingPlan(acrossScopes,NOW+60_000),false,'a national and international card cannot reserve the same publication in one round');
});
test('active receipts bind every canonical publisher and verify the hidden original topics at resolution',async()=>{
 const originals=groupedOriginals();
 const origin=epoch(originals),{plan,page}=await geographicPlan(origin);
 assert.equal(plan.groups.length,1);assert.equal(page.items.length,1);
 assert.equal(page.items[0].story.sourceTotal,5);
 const visible=new Set([page.items[0].card.topic,...page.items[0].story.related.map(source=>source.card.topic)]);
 const hidden=originals.find(source=>!visible.has(source.topic));assert.ok(hidden);
 for(const invalidate of [
  keys=>keys.filter(key=>key!=='publisher:dw'),
  keys=>keys.map(key=>key==='publisher:dw'?'publisher:invented':key).sort(),
  keys=>keys.filter(key=>key.startsWith('publisher:')),
 ]){
  const wrong=structuredClone(plan);wrong.groups[0].citationKeys=invalidate(wrong.groups[0].citationKeys);
  assert.equal(validNewsReadingPlan(wrong,NOW+60_000),false,'unbound publisher or no topic');
 }
 const forged=new CorpusMemoryStore([origin]);
 forged.plans.put=async draft=>{
  const wrong=structuredClone(draft);wrong.groups[0].citationKeys=wrong.groups[0].citationKeys.filter(key=>key!=='topic:'+hidden.topic);
  assert.equal(validNewsReadingPlan(wrong,NOW+60_000),true,'topic identities require the actual source articles, not just receipt metadata');
  return commit(wrong);
 };
 await assert.rejects(new NewsPageService(forged,writer,()=>NOW+60_000).read(geographicQuery),{code:'NEWS_CORPUS_UNAVAILABLE',phase:'resolve',reason:'response-validation'});
});
test('active grouped receipts cannot fabricate category facets behind a truncated preview',async()=>{
 const origin=epoch(groupedOriginals()),{plan,page}=await geographicPlan(origin);
 assert.deepEqual(plan.groups[0].categories,['13000000']);
 assert.ok(page.items[0].story.related.length+1<page.items[0].story.sourceTotal);
 const forged=new CorpusMemoryStore([origin]);
 forged.plans.put=async draft=>{
  const wrong=structuredClone(draft);wrong.groups[0].categories.push('15000000');
  wrong.primaryCounts=structuredClone(wrong.counts);wrong.counts['15000000']++;
  assert.equal(validNewsReadingPlan(wrong,NOW+60_000),true,'otherwise valid shape and counts cannot prove hidden source category');
  return commit(wrong);
 };
 await assert.rejects(new NewsPageService(forged,writer,()=>NOW+60_000).read(geographicQuery),{code:'NEWS_CORPUS_UNAVAILABLE',phase:'resolve',reason:'response-validation'});
});
test('local source references preserve the existing five-minute evidence deadline and exact city',async()=>{
 const entry=local(2),plan=await planFixture(epoch([article(301)],[entry]),{context:{language:'ro',cityId:entry.city.id,countryCode:'RO',filter:'all',sourceScope:'all',period:'recent'}});
 assert.equal(validNewsReadingPlan(plan,NOW+60_000),true);
 assert.equal(validNewsReadingPlan(plan,NOW+360_000),true,'receipt remains history, not fresh local evidence');
 const wrong=structuredClone(plan);wrong.context.cityId='3165524';wrong.context.countryCode='IT';assert.equal(validNewsReadingPlan(wrong,NOW+60_000),false);
});
test('store uses existing authority, immutable digest admission and read-only continuation without touching retention',async()=>{
 const plan=await planFixture(epoch([article(401)])),calls=[];let saved=null,clock=NOW+60_000;
 const store=createNewsReadingPlanStore(environment,async(url,init)=>{
  const args=JSON.parse(init.body);calls.push({url:String(url),args,init});
  if(args.p_action==='put'){saved=args.p_plan;return json(commit(saved));}return json(saved);
 },()=>clock);
 assert.ok(store);assert.equal(createNewsReadingPlanStore({...environment,DLKT_INFO_SHARE_ARCHIVE_WRITE_KEY:undefined}),null);
 const accepted=await store.put(plan);assert.deepEqual(accepted,commit(plan));const receipt=accepted.handle;
 clock+=3_590_000;assert.deepEqual(await store.read(receipt),plan);assert.deepEqual(await store.read(receipt),plan);
 assert.deepEqual(calls.map(call=>call.args.p_action),['put'],'immutable cache avoids rereading the same manifest, without renewing it');
 assert.ok(calls.every(call=>call.url.endsWith('/dlkt_info_news_reading_plan')&&call.init.credentials==='omit'&&call.init.redirect==='error'&&call.init.cache==='no-store'&&call.init.headers['x-dlkt-share-write']===writer));
 assert.ok(calls.slice(1).every(call=>call.args.p_plan===null));
 assert.equal(Date.parse(receipt.expiresAt),NOW+3_660_000);
 assert.equal(JSON.stringify(receipt).includes(writer),false);
});
test('the legacy corpus still expires while the distinct receipt remains readable after that deadline',async()=>{
 const origin=epoch([article(501)]),plan=await planFixture(origin,{startedAt:NOW+3_500_000}),receipt=handle(plan);let clock=NOW+3_550_000;
 const calls=[],store=createNewsCorpusStore(environment,async(url,init)=>{
  calls.push([String(url),JSON.parse(init.body)]);
  if(String(url).endsWith('/dlkt_info_read_news_corpus'))return json(clock>=NOW+3_600_000?null:origin);
  return json(plan);
 },()=>clock);
 assert.equal((await store.read(origin.epoch)).epoch,origin.epoch);
 clock=NOW+3_650_000;assert.equal(await store.read(origin.epoch),null);assert.deepEqual(await store.plans.read(receipt),plan);
 assert.deepEqual(calls.map(call=>call[1].p_action??'legacy'),['legacy','legacy','read']);
});
test('transport snapshots input, verifies content digest and rejects non-JSON, oversize and private backend details',async()=>{
 const plan=await planFixture(epoch([article(601)])),original=structuredClone(plan);let release;
 const gate=new Promise(resolve=>{release=resolve;});
 const store=createNewsReadingPlanStore(environment,async(_url,init)=>{const sent=JSON.parse(init.body).p_plan;await gate;return json(commit(sent));},()=>NOW+60_000);
 const pending=store.put(plan);plan.groups[0].sources[0].publisher='Changed after dispatch';release();assert.deepEqual(await pending,commit(original));
 for(const response of [
  ()=>new Response('private backend detail',{status:403}),
  ()=>new Response('{}',{headers:{'content-type':'text/plain'}}),
  ()=>new Response('{}',{headers:{'content-type':'application/json','content-length':'5000000'}}),
  ()=>json({...original,secret:'never-retained'}),
  ()=>json({...original,orderVersion:'dlkt-forged-order'}),
 ]){
  const invalid=createNewsReadingPlanStore(environment,async()=>response(),()=>NOW+60_000);
  await assert.rejects(invalid.read(handle(original)),error=>error.message==='NEWS_READING_PLAN_UNAVAILABLE');
 }
});

test('admissible long publisher URLs are preserved and exact scope reuse adopts the first plan',async()=>{
 const original=article(701),url='https://www.dw.com/en/'+('valid-publisher-path-'.repeat(122))+'/a-12500701';
 assert.ok(url.length>2048&&url.length<3000);
 const card={...original,sourceUrl:url,identity:url,id:hash(url).slice(0,24)};
 card.contentHash=createHash('sha256').update(JSON.stringify(cardContent(card))).digest('hex');
 assert.equal(validNewsGlobalCard(card,NOW+60_000),true);
 const origin=epoch([card]),first=await planFixture(origin),later=await planFixture(origin,{startedAt:NOW+90_000});
 assert.equal(validNewsReadingPlan(first,NOW+60_000),true);assert.equal(newsReadingPlanScopeDigest(first),newsReadingPlanScopeDigest(later));
 let clock=NOW+90_000;
 const store=createNewsReadingPlanStore(environment,async()=>json(commit(first)),()=>clock);
 const accepted=await store.put(later);assert.deepEqual(accepted,commit(first));assert.notEqual(accepted.plan.startedAt,later.startedAt);
 assert.throws(()=>{accepted.plan.groups[0].sources[0].publisher='mutation';},TypeError);
 const different=structuredClone(later);different.context.language='ro';assert.notEqual(newsReadingPlanScopeDigest(first),newsReadingPlanScopeDigest(different));
 await assert.rejects(store.put(different),{code:'NEWS_READING_PLAN_UNAVAILABLE'});
 clock=Date.parse(first.expiresAt);await assert.rejects(store.read(handle(first)),{code:'NEWS_READING_PLAN_UNAVAILABLE'},'cached receipt expires at its fixed deadline');
});

test('immutable read cache is bounded to four plans and concurrent duplicate reads coalesce',async()=>{
 const plans=await Promise.all([801,802,803,804,805].map(async id=>planFixture(epoch([article(id)],[],{id:String(id)}))));
 const values=new Map(plans.map(plan=>[handle(plan).id,plan])),calls=[];let release;
 const gate=new Promise(resolve=>{release=resolve;});let blocked=true;
 const store=createNewsReadingPlanStore(environment,async(_url,init)=>{const args=JSON.parse(init.body);calls.push(args.p_id);if(blocked)await gate;return json(values.get(args.p_id)??null);},()=>NOW+60_000);
 const first=store.read(handle(plans[0])),same=store.read(handle(plans[0]));release();assert.deepEqual(await first,await same);assert.equal(calls.length,1);blocked=false;
 for(const plan of plans.slice(1))assert.deepEqual(await store.read(handle(plan)),plan);
 assert.equal(calls.length,5);await store.read(handle(plans[0]));assert.equal(calls.length,6,'oldest fifth receipt was evicted only from process cache');
 assert.ok(calls.every(id=>values.has(id)));
});

test('Bucharest JA repeat heads share a committed plan across start times and preserve authoritative continuation',async()=>{
 const corpus=new CorpusMemoryStore([epoch(Array.from({length:45},(_,i)=>article(900+i)))]),authority=corpus.plans;
 const query={language:'ja',sourceScope:'all',geographicHome:true,cityId:'683506',cityConfirmed:true,countryCode:'RO',
  filter:'all',cursor:null,period:'recent',pageLease:true,positionLease:true};
 let clock=NOW+60_000,writes=0;
 const remote=()=>createNewsReadingPlanStore(environment,async(_url,init)=>{
  const args=JSON.parse(init.body);
  if(args.p_action==='read')return json(await authority.read({id:args.p_id,digest:args.p_id}));
  if(++writes>1)throw new Error('redundant write unavailable');
  return json(await authority.put(args.p_plan));
 },()=>clock);
 const reader=()=>new NewsPageService({read:()=>corpus.read(),plans:{...remote(),capability:authority.capability}},writer,()=>clock);
 const service=reader(),first=await service.read(query);
 assert.ok(first.nextCursor);clock+=1000;
 const second=await service.read(query);
 assert.equal(second.startedAt,first.startedAt);assert.equal(second.editionExpiresAt,first.editionExpiresAt);
 assert.equal(second.nextCursor,first.nextCursor);assert.equal(writes,1);
 const next=await reader().read({...query,cursor:second.nextCursor});
 assert.equal(next.resolution.from,second.resolution.to);assert.equal(writes,1);
 corpus.latest=undefined;
 await assert.rejects(service.read(query),{code:'NEWS_CORPUS_UNAVAILABLE',phase:'corpus'});
});

test('overlapping identical drafts wait for one validated receipt and failures never prime a later put',async()=>{
 const origin=epoch([article(950)]),first=await planFixture(origin),second=await planFixture(origin,{startedAt:NOW+61_000});
 let calls=0,release,fail=true;
 const gate=new Promise(resolve=>{release=resolve;});
 const store=createNewsReadingPlanStore(environment,async()=>{
  calls++;await gate;if(fail)return json({...commit(first),handle:{...handle(first),digest:'0'.repeat(64)}});
  return json(commit(first));
 },()=>NOW+61_000);
 const pending=Promise.allSettled([store.put(first),store.put(second)]);
 release();const results=await pending;
 assert.ok(results.every(entry=>entry.status==='rejected'&&entry.reason.code==='NEWS_READING_PLAN_UNAVAILABLE'));
 assert.equal(calls,1);fail=false;
 const accepted=await Promise.all([store.put(first),store.put(second)]);
 assert.deepEqual(accepted,[commit(first),commit(first)]);assert.equal(calls,2);
 const forged=structuredClone(second);forged.groups[0].sources[0].immutableDigest='f'.repeat(64);
 assert.ok(validNewsReadingPlan(forged,NOW+61_000));fail=true;
 await assert.rejects(store.put(forged),{code:'NEWS_READING_PLAN_UNAVAILABLE'});assert.equal(calls,3);
});

test('put reuse is bounded by the existing cache, context and the exact server deadline',async()=>{
 const first=await planFixture(epoch([article(960)])),later=await planFixture(epoch([article(960)]),{startedAt:NOW+61_000});
 let calls=0,clock=NOW+61_000;
 const store=createNewsReadingPlanStore(environment,async(_url,init)=>{
  calls++;const plan=JSON.parse(init.body).p_plan;
  return json(commit(plan.context.language==='en'&&clock<Date.parse(first.expiresAt)?first:plan));
 },()=>clock);
 assert.deepEqual(await store.put(later),commit(first));assert.deepEqual(await store.put(later),commit(first));assert.equal(calls,1);
 for(const language of ['ro','ja','fr','de'])await store.put({...later,context:{...later.context,language}});
 assert.equal(calls,5);assert.deepEqual(await store.put(later),commit(first));assert.equal(calls,6);
 clock=Date.parse(first.expiresAt);
 assert.deepEqual(await store.put(later),commit(later));assert.equal(calls,7);
});

test('large edition can accept a slow authenticated acknowledgement without a second write',async t=>{
 const plan=await planFixture(epoch(Array.from({length:1100},(_,i)=>article(15000+i))));
 assert.ok(Buffer.byteLength(JSON.stringify(plan))>512*1024);
 t.mock.timers.enable({apis:['setTimeout']});
 let calls=0;
 const remote=createNewsReadingPlanStore(environment,async()=>{
  calls++;await new Promise(resolve=>setTimeout(resolve,4700));
  return json(commit(plan));
 },()=>NOW+60_000);
 const pending=remote.put(plan);
 t.mock.timers.tick(4701);
 const result=await pending;
 assert.equal(result.handle.id,newsReadingPlanDigest(plan));assert.equal(calls,1);
});

test('Tokyo opens and continues the exact edition after the authority saved a large plan but its acknowledgement never arrived',async t=>{
 const corpus=new CorpusMemoryStore([epoch(Array.from({length:1031},(_,i)=>article(20000+i)))]),authority=corpus.plans;
 const query={language:'ja',sourceScope:'all',geographicHome:true,cityId:'1850147',cityConfirmed:true,countryCode:'JP',
  filter:'all',cursor:null,period:'recent',pageLease:true,positionLease:true};
 const clock=()=>NOW+60_000,calls=[];
 let saved;
 const reader=()=>{
  const remote=createNewsReadingPlanStore(environment,async(_url,init)=>{
   const args=JSON.parse(init.body);
   calls.push({action:args.p_action,id:args.p_id,signal:init.signal,writer:init.headers['x-dlkt-share-write'],bytes:Buffer.byteLength(init.body)});
   if(args.p_action==='read'){
    assert.equal(args.p_plan,null);
    return json(await authority.read({id:args.p_id,digest:args.p_id}));
   }
   saved=await authority.put(args.p_plan);
   return new Promise(()=>{});
  },clock);
  return new NewsPageService({read:()=>corpus.read(),plans:{...remote,capability:authority.capability}},writer,clock);
 };
 t.mock.timers.enable({apis:['setTimeout']});
 const service=reader(),pending=service.read(query);
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(calls[0].bytes>512*1024);assert.ok(saved);
 t.mock.timers.tick(5999);assert.equal(calls.length,1);
 t.mock.timers.tick(1);
 const first=await pending;
 assert.ok(first.nextCursor);assert.equal(first.items.length,20);
 assert.equal(first.startedAt,saved.plan.startedAt);assert.equal(first.editionExpiresAt,saved.handle.expiresAt);
 assert.deepEqual(calls.map(c=>c.action),['put','read']);
 assert.equal(calls[0].signal.aborted,true);
 assert.equal((await service.read(query)).nextCursor,first.nextCursor);assert.equal(calls.length,2);
 const second=await reader().read({...query,cursor:first.nextCursor});
 assert.equal(second.resolution.from,first.resolution.to);
 assert.deepEqual(calls.map(c=>c.action),['put','read','read']);
 assert.ok(calls.every(c=>c.id===saved.handle.id&&c.writer===writer));
});

test('confirmation of a timed-out large plan rejects missing, mismatched and late evidence without repeating the write',async t=>{
 const plan=await planFixture(epoch(Array.from({length:720},(_,i)=>article(22000+i))));
 assert.ok(Buffer.byteLength(JSON.stringify(plan))>512*1024);
 const other={...plan,startedAt:new Date(Date.parse(plan.startedAt)+1).toISOString(),expiresAt:new Date(Date.parse(plan.expiresAt)+1).toISOString()};
 assert.ok(validNewsReadingPlan(other,NOW+61_000));assert.equal(newsReadingPlanScopeDigest(plan),newsReadingPlanScopeDigest(other));
 t.mock.timers.enable({apis:['setTimeout']});
 for(const mode of ['missing','other','timeout','refused']){
  const calls=[];
  const remote=createNewsReadingPlanStore(environment,async(_url,init)=>{
   const {p_action:action}=JSON.parse(init.body);calls.push({action,signal:init.signal});
   if(mode==='refused')return new Response(null,{status:403});
   if(action==='put'||mode==='timeout')return new Promise(()=>{});
   return json(mode==='missing'?null:other);
  },()=>NOW+61_000);
  const failure=assert.rejects(remote.put(plan),{code:'NEWS_READING_PLAN_UNAVAILABLE',reason:mode==='refused'?'http-status':'timeout-before-headers'});
  await new Promise(resolve=>setImmediate(resolve));
  t.mock.timers.tick(6000);await new Promise(resolve=>setImmediate(resolve));
  if(mode==='timeout'){
   t.mock.timers.tick(1499);assert.equal(calls[1].signal.aborted,false);
   t.mock.timers.tick(1);
  }
  await failure;
  assert.deepEqual(calls.map(c=>c.action),mode==='refused'?['put']:['put','read']);
  assert.ok(calls.every(c=>c.signal.aborted));
 }
});
