import assert from 'node:assert/strict';
import test from 'node:test';
import {ContinuousSnapshotService,validDailySnapshot} from '../.build/src/iceo/daily-cache.js';
import {publicSnapshotDigest,RefreshLedgerError} from '../.build/src/iceo/refresh-ledger.js';
import {handleIceo} from '../.build/api/iceo.js';
import {ICEO_SOURCES} from '../.build/src/iceo/registry.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {article,hash,snapshot} from './fixtures/news-corpus.mjs';

const START=Date.parse('2026-11-21T12:00:00.000Z');
const iso=now=>new Date(now).toISOString();
const transport=()=>new RefreshLedgerError('REFRESH_LEDGER_UNAVAILABLE','transport');
function fixture(value=snapshot([article(900000,{now:START,published:START-3_600_000})],START)) {
 let now=Date.parse(value.generatedAt),reads=0,writes=0,error=null;
 const envelope={version:'iceo-shared-snapshot-1',snapshot:value,digest:publicSnapshotDigest(value),revision:7,refreshedAt:value.generatedAt,
  lastAttemptAt:value.generatedAt,lastScheduledAttemptAt:value.generatedAt,lastScheduledSuccessAt:value.generatedAt,status:'ready',retryAt:null};
 const ledger={writable:false,async read(){reads++;if(error)throw error;return structuredClone(envelope);}};
 const cache={async read(){return null;},async write(){writes++;}};
 const service=new ContinuousSnapshotService(ledger,async()=>assert.fail('Public fallback never collects'),cache,()=>now);
 return {value,service,envelope,clock:()=>now,at:time=>{now=time;},error:value=>{error=value;},counts:()=>({reads,writes})};
}
const response=()=>({statusCode:0,headers:{},body:'',setHeader(k,v){this.headers[k]=v;},end(body=''){this.body=body;}});
async function probe(f,headers={},method='GET',load=()=>f.service.read()) {
 const res=response();await handleIceo({method,url:'/api/iceo',headers},res,load,f.clock);return res;
}

test('one bounded last-good read survives a transport error without republish, restamp, or false 304',async()=>{
 const f=fixture(),first=await probe(f);assert.equal(first.statusCode,200);assert.equal(f.counts().reads,1);
 f.at(START+60_001);f.error(transport());assert.equal(validDailySnapshot(f.value,f.clock()),true);
 const retained=await probe(f,{'if-none-match':first.headers.ETag});assert.equal(retained.statusCode,200);assert.equal(retained.headers['X-ICEO-Read-State'],'degraded');
 assert.equal(retained.headers['Cache-Control'],'no-store');assert.equal(retained.headers['X-ICEO-Read-Expires-At'],iso(START+240_000));assert.equal(retained.headers['X-ICEO-Revision'],'7');assert.equal(retained.headers['X-ICEO-Source-Checked-At'],iso(START));
 assert.equal(retained.headers['X-ICEO-Refreshed-At'],iso(START));assert.equal(retained.headers['X-ICEO-Last-Scheduled-Success-At'],iso(START));
 assert.equal(retained.body,first.body);assert.deepEqual(f.counts(),{reads:2,writes:1});
 const head=await probe(f,{'if-none-match':first.headers.ETag},'HEAD');assert.equal(head.statusCode,200);assert.equal(head.body,'');assert.equal(head.headers['X-ICEO-Read-State'],'degraded');
 await assert.rejects(f.service.snapshot(),/CONTINUOUS_SNAPSHOT_UNAVAILABLE/u,'plain loaders outside /api/iceo cannot silently serve a degraded result');
 f.at(START+239_999);assert.equal((await probe(f)).statusCode,200);f.at(START+240_000);assert.equal((await probe(f)).statusCode,503);
 assert.equal(f.counts().writes,1,'fallback never installs a fresh cache record');
 f.error(null);const recovered=await probe(f);assert.equal(recovered.statusCode,200);assert.notEqual(recovered.headers['X-ICEO-Read-State'],'degraded');
 assert.equal(recovered.headers['X-ICEO-Source-Checked-At'],iso(START));assert.equal(f.counts().writes,2);
});

test('no last-good read on cold transport, rejected, invalid or server-error authoritative reads',async()=>{
 const cold=fixture();cold.error(transport());assert.equal((await probe(cold)).statusCode,503);
 for(const reason of ['rejected','invalid-response','server-error']){
  const f=fixture();await f.service.read();f.at(START+60_001);f.error(new RefreshLedgerError('REFRESH_LEDGER_UNAVAILABLE',reason));
  assert.equal((await probe(f)).statusCode,503,reason);f.error(transport());assert.equal((await probe(f)).statusCode,503,'known invalid authority cannot become fallback later');
 }
 const invalid=fixture();await invalid.service.read();invalid.at(START+60_001);invalid.envelope.digest='0'.repeat(64);
 assert.equal((await probe(invalid)).statusCode,503);invalid.error(transport());assert.equal((await probe(invalid)).statusCode,503);
});

test('coalesced transport-failed public reads share one bounded attempt and never extend fallback lifetime',async()=>{
 const f=fixture();await f.service.read();f.at(START+120_000);f.error(transport());
 const results=await Promise.all(Array.from({length:15},()=>f.service.read()));
 assert.ok(results.every(result=>result.degradedUntil===START+240_000&&result.snapshot.generatedAt===iso(START)));
 assert.deepEqual(f.counts(),{reads:2,writes:1});f.at(START+240_000);await assert.rejects(f.service.read());
});

test('public CDN expiry also respects snapshot hard age and conditional responses cannot cross it',async()=>{
 const f=fixture();f.at(START+3_599_000);const first=await probe(f);assert.equal(first.statusCode,200);
 assert.equal(first.headers['Cache-Control'],'public, max-age=0, s-maxage=1, must-revalidate');
 f.at(START+3_599_500);const marginal=await probe(f);assert.equal(marginal.statusCode,200);assert.equal(marginal.headers['Cache-Control'],'no-store');
 f.at(START+3_600_000);const expired=await probe(f,{'if-none-match':first.headers.ETag},'GET',async()=>f.value);assert.equal(expired.statusCode,503);
});

test('degraded reads project expired rights instead of renewing them',async()=>{
 const feeds=ICEO_SOURCES.filter(source=>['govuk-products','govuk-news'].includes(source.id)).sort((a,b)=>a.rightsReviewBy.localeCompare(b.rightsReviewBy));
 const [expiring,healthy]=feeds,reviewEnd=Date.parse(expiring.rightsReviewBy+'T00:00:00.000Z')+86_400_000,created=reviewEnd-120_000;
 assert.ok(Date.parse(healthy.rightsReviewBy+'T00:00:00.000Z')+86_400_000>reviewEnd);
 const make=(id,source)=>{const sourceUrl=new URL(source.feed.articlePaths[0]+'degraded-rights-test-'+id,source.feed.homeOrigin).href;
  const card={...article(id,{now:created}),id:hash(sourceUrl).slice(0,24),identity:sourceUrl,sourceUrl,topic:source.topic,dateLabel:source.feed.dateLabel,publisher:source.publisher,sourceIds:[source.id],attribution:source.attribution,boundary:source.feed.boundary};card.contentHash=hash(cardContent(card));return card;};
 const old=make(70101,expiring),safe=make(70102,healthy),f=fixture(snapshot([old,safe],created));
 const prime=await probe(f);assert.equal(JSON.parse(prime.body).cards.length,2);f.at(reviewEnd-1000);f.error(transport());
 const beforeExpiry=await probe(f);assert.equal(beforeExpiry.headers['X-ICEO-Read-Expires-At'],iso(reviewEnd));assert.equal(JSON.parse(beforeExpiry.body).cards.length,2);
 f.at(reviewEnd);const retained=await probe(f);assert.equal(retained.statusCode,200);assert.equal(retained.headers['X-ICEO-Read-State'],'degraded');assert.equal(retained.headers['Cache-Control'],'no-store');
 assert.deepEqual(JSON.parse(retained.body).cards,[safe]);assert.equal(JSON.parse(retained.body).sources.find(row=>row.id===expiring.id).error,'RIGHTS_REVIEW_EXPIRED');
 assert.equal(f.envelope.digest,publicSnapshotDigest(f.value));
});

test('compiled startup and automatic refresh retain an explicitly degraded snapshot without granting freshness',async()=>{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
 const {SnapshotProgress}=await import('../.build/src/iceo/saved-updates.js');
 const source=readFileSync(new URL('../.build/src/iceo/browser.js',import.meta.url),'utf8'),start=source.indexOf('async function load('),end=source.indexOf('/** Reuse unchanged article nodes',start);
 assert.ok(start>=0&&end>start);
 const f=fixture();const first=await probe(f);f.at(START+60_001);f.error(transport());const retained=await probe(f);
 const response=res=>new Response(res.statusCode===304?null:res.body,{status:res.statusCode,headers:res.headers});
 let next=()=>response(retained),applied=0,timer=null;
 const box=()=>({children:['previous compatibility card'],replaceChildren(){this.children=[];},textContent:'old'});
 const context={loading:false,publicRefreshTimer:undefined,lastPublicCheckAttempt:0,initialCheckStarted:false,automaticPublicLoad:false,refresh:{disabled:false},
  briefing:{setAttribute(){}},status:{textContent:'',dataset:{}},savedView:false,publicEtag:null,snapshot:null,lastLoadFailed:true,lastLoadRegressed:false,
  publicRefreshFailures:0,applyPublicUpdate:false,changesView:false,discoveryLoading:{begin(){},finish(){}},Date:class extends Date{static now(){return f.clock();}},AbortSignal,
  degradedReadExpiresAt:null,degradedReadTimer:undefined,PUBLIC_SNAPSHOT_DEGRADED_MAX_AGE_MS:240_000,LiveEdition:class{},liveEdition:{},
  health:box(),cards:box(),checked:box(),count:box(),empty:{},emptyCopy:{},finish:{},more:{},heading:{},
  setTimeout(callback,delay){timer={callback,delay};return timer;},clearTimeout(value){if(value===timer)timer=null;},renderReturnBrief(){},renderComparison(){},
  fetch:async()=>next(),valid:()=>true,snapshotProgress:new SnapshotProgress(),renderDiscovery(){if(context.applyPublicUpdate)applied++;context.applyPublicUpdate=false;},
  render(){context.renderDiscovery();},renderHealth(){},savedCards(){},memoryControls(){},schedulePublicRefresh(){},formatted:time=>time,tr:key=>key};
 const helperStart=source.indexOf('function discardExpiredDegradedRead('),helperEnd=source.indexOf('function schedulePublicRefresh(',helperStart);
 assert.ok(helperStart>=0&&helperEnd>helperStart);runInNewContext(source.slice(helperStart,helperEnd)+'\n'+source.slice(start,end),context);
 await context.load(false,true);assert.equal(context.snapshot.generatedAt,f.value.generatedAt);assert.equal(context.lastLoadFailed,true);assert.equal(applied,0);
 assert.equal(context.status.textContent,'homeRefreshRetained');assert.equal(context.status.dataset.level,'warning');
 await context.load(true,true);assert.equal(context.lastLoadFailed,true);assert.equal(context.publicRefreshFailures,2);assert.equal(applied,0);
 assert.equal(context.status.textContent,'homeRefreshRetained');assert.equal(context.degradedReadExpiresAt,START+240_000);assert.equal(timer.delay,179_999);
 f.at(START+240_000);timer.callback();assert.equal(context.snapshot,null);assert.equal(context.publicEtag,null);assert.deepEqual(context.cards.children,[]);
 assert.deepEqual(context.health.children,[]);assert.equal(context.checked.textContent,'');assert.equal(context.status.textContent,'storiesUnavailable');assert.equal(context.lastLoadFailed,true);
 // A new cold response without a valid explicit deadline is rejected.
 next=()=>new Response(retained.body,{status:200,headers:{'X-ICEO-Read-State':'degraded'}});await context.load(false,true);assert.equal(context.snapshot,null);assert.equal(context.lastLoadFailed,true);assert.equal(applied,0);
 // The ordinary success path restores saved/checkpoint eligibility only after recovery.
 f.error(null);next=()=>response(first);await context.load(false,true);assert.equal(context.lastLoadFailed,false);assert.equal(context.publicRefreshFailures,0);assert.equal(applied,1);
 // Repeated renders after a failed read use the same localized retention state.
 const render=source.slice(source.indexOf('function render()'),start);assert.match(render,/lastLoadFailed \? tr\('homeRefreshRetained'\)/u);assert.match(render,/status\.dataset\.level = lastLoadFailed \|\|/u);
});

test('compiled personal and daily readers reject degraded topic data rather than persisting a fresh edition',async()=>{
 const {readFileSync}=await import('node:fs'),{runInNewContext}=await import('node:vm');
 for(const [area,error,delimiter] of [['daily','DAILY_SOURCE_UNAVAILABLE','function controls()'],['personal','PERSONAL_SOURCE_UNAVAILABLE','async function localCorpus(']]){
  const source=readFileSync(new URL(`../.build/src/${area}/browser.js`,import.meta.url),'utf8'),start=source.indexOf('async function json('),end=source.indexOf(delimiter,start);
  assert.ok(start>=0&&end>start,area);
  const context={fetch:async()=>new Response('{}',{headers:{'Content-Type':'application/json','X-ICEO-Read-State':'degraded'}}),TextDecoder};
  runInNewContext(source.slice(start,end),context);
  await assert.rejects(context.json('/api/iceo',new AbortController().signal),new RegExp(error));
 }
});

test('public browser ships the same degraded expiry constant as the strict compiled contract',async()=>{
 const {readFileSync}=await import('node:fs');
 const compiled=readFileSync(new URL('../.build/src/iceo/contracts.js',import.meta.url),'utf8').replace(/^\/\/# sourceMappingURL=.*\r?\n?/gmu,'');
 const published=readFileSync(new URL('../public/contracts.js',import.meta.url),'utf8');
 assert.equal(published,compiled);
 const contract=await import('../public/contracts.js');
 assert.equal(contract.PUBLIC_SNAPSHOT_DEGRADED_MAX_AGE_MS,240_000);
 assert.match(readFileSync(new URL('../public/iceo.js',import.meta.url),'utf8'),/import\s*\{\s*PUBLIC_SNAPSHOT_DEGRADED_MAX_AGE_MS\s*\}\s*from\s*['"]\.\/contracts\.js['"]/u);
});
