import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {article,epoch,CorpusMemoryStore,NOW} from './fixtures/news-corpus.mjs';
import {buildReviewedCatalog,pendingMultilingualReadings} from '../../scripts/prepare-reviewed-readings.mjs';
import {localModelConfiguration,openLocalReadingCache,prepareLocalReadingBatch,assembleApprovedLocalCatalogs} from '../../scripts/prepare-local-readings.mjs';

const modelId='a'.repeat(64),clock=()=>NOW+1;
const en={title:'The city council published the agenda for the next meeting',summary:'The council will discuss changes to public transport during the meeting.'};
const ro={title:'Consiliul local din București va aproba luni bugetul pentru școlile din oraș',summary:'Primăria București a publicat astăzi programul lucrărilor pentru ședința de luni, la care sunt așteptați reprezentanții tuturor școlilor.'};
const fr={title:'Le conseil municipal a publié le programme de la prochaine réunion à la mairie.',summary:'Les habitants pourront participer à la réunion et poser leurs questions aux représentants des écoles.'};
async function setup(){
 const page=await new NewsPageService(new CorpusMemoryStore([epoch([article(8101)])]),'local-reading-preparation-test-key-'.repeat(3),clock)
  .read({language:'en',cityId:null,countryCode:'RO',filter:'all',sourceScope:'all',cursor:null});
 const item=page.items[0],catalogs=Object.fromEntries(LOCALES.map(({code})=>[code,{version:1,locale:code,rows:[]}]));
 const draft={url:item.card.sourceUrl,...en,evidence:[{url:item.card.sourceUrl,note:'Controlled editorial test evidence.'}]};
 catalogs.en=await buildReviewedCatalog([page],[draft]);
 return {page,item,catalogs,draft,currentFor:locale=>catalogs[locale]};
}
function temporaryCache(t){
 const dir=mkdtempSync(join(tmpdir(),'iceo-local-drafts-'));
 let cache=openLocalReadingCache(dir);
 t.after(()=>{cache.close();rmSync(dir,{recursive:true,force:true});});
 return {get cache(){return cache;},reopen(){cache.close();cache=openLocalReadingCache(dir);}};
}
test('local model maps the entire actual DLKT locale catalog, including Telugu, Filipino and both Chinese scripts',()=>{
 const config=localModelConfiguration();
 assert.deepEqual(Object.keys(config.targets),LOCALES.map(({code})=>code));
 assert.equal(config.targets.te.tag,'te');assert.equal(config.targets.fil.tag,'fil');
 assert.deepEqual(config.targets['zh-Hans'],{tag:'zh',conversion:'t2s'});
 assert.deepEqual(config.targets['zh-Hant'],{tag:'zh',conversion:'s2t'});
});
test('a complete reviewed master generates only missing variants, persists exact drafts across restarts and does not increase delivery coverage',async t=>{
 const value=await setup(),storage=temporaryCache(t),calls=[];
 const adapter={id:modelId,translateBatch(jobs){
  calls.push(jobs);
  return jobs.map(job=>job.targetLocale==='ro'?{id:job.id,...ro}:job.targetLocale==='fr'?{id:job.id,...fr}:{id:job.id,status:'failed'});
 }};
 const run=()=>prepareLocalReadingBatch([value.page],value.currentFor,{adapter,cache:storage.cache,maxPairs:2,clock});
 const first=await run();
 assert.equal(first.eligiblePairs,29);assert.equal(first.generated,2);assert.equal(first.reused,0);
 assert.equal(first.awaitingReview,2);assert.equal(first.masterRequired.length,0);
 assert.deepEqual(calls[0].map(job=>job.targetLocale),['ro','fr']);
 assert.ok(calls[0].every(job=>Object.keys(job).sort().join(',')==='id,summary,targetLocale,title'));
 assert.equal(first.coverage.find(row=>row.locale==='ro').ready,0,'drafts are not delivered');
 const original=first.reviewPage.drafts;
 storage.reopen();
 const second=await run();
 assert.equal(second.reused,2);assert.equal(second.generated,0);
 assert.equal(second.failures.length,2);
 assert.ok(calls[1].every(job=>!calls[0].some(previous=>previous.id===job.id)));
 assert.deepEqual(second.reviewPage.drafts,original);
 assert.equal(value.catalogs.ro.rows.length,0);
});
test('no reviewed master means no inference, and wrong-language output never enters the draft cache',async t=>{
 const value=await setup(),storage=temporaryCache(t);
 let called=0;
 const adapter={id:modelId,translateBatch(jobs){called++;return jobs.map(job=>({id:job.id,...en}));}};
 value.catalogs.en={version:1,locale:'en',rows:[]};
 const run=()=>prepareLocalReadingBatch([value.page],value.currentFor,{adapter,cache:storage.cache,maxPairs:2,clock});
 const missing=await run();assert.equal(called,0);assert.equal(missing.masterRequired.length,1);assert.equal(missing.eligiblePairs,0);
 value.catalogs.en=await buildReviewedCatalog([value.page],[value.draft]);
 const rejected=await run();assert.equal(called,1);assert.equal(rejected.generated,0);assert.equal(rejected.failures.length,2);
 assert.equal((await run()).reused,0);
});
test('an independently approved exact draft uses the existing catalog writer; changed master, tampered wording and expired capture fail closed',async t=>{
 const value=await setup(),storage=temporaryCache(t);
 const adapter={id:modelId,translateBatch(jobs){return jobs.map(job=>({id:job.id,...ro}));}};
 const first=await prepareLocalReadingBatch([value.page],value.currentFor,{adapter,cache:storage.cache,maxPairs:1,clock});
 const [draft]=first.reviewPage.drafts;
 assert.equal(draft.targetLocale,'ro');
 const approval={id:draft.id,outputSha256:draft.outputSha256,reviewer:'controlled-independent-review-fixture',reviewedAt:new Date(clock()).toISOString(),decision:'approved'};
 const assemble=(drafts=[draft],approvals=[approval],time=clock)=>assembleApprovedLocalCatalogs([value.page],value.currentFor,{modelId,drafts,approvals,clock:time});
 const result=await assemble();
 assert.equal(result.ro.rows[0].title,ro.title);assert.equal(result.ro.rows[0].summary,ro.summary);
 assert.equal((await pendingMultilingualReadings([value.page],locale=>result[locale]??value.catalogs[locale])).coverage.find(row=>row.locale==='ro').ready,1);
 await assert.rejects(assemble([{...draft,summary:draft.summary+' Alt text.'}]),/LOCAL_READING_REVIEW_STALE/);
 await assert.rejects(assemble([draft],[{...approval,outputSha256:'0'.repeat(64)}]),/LOCAL_READING_REVIEW_STALE/);
 await assert.rejects(assemble([draft],[approval],()=>Date.parse(value.page.expiresAt)),/LOCAL_READING_CAPTURE_EXPIRED/);
 value.catalogs.en=await buildReviewedCatalog([value.page],[{...value.draft,title:'The city council will publish the agenda for its meeting on Monday'}],value.catalogs.en);
 await assert.rejects(assemble(),/LOCAL_READING_REVIEW_STALE/);
 const second=await prepareLocalReadingBatch([value.page],value.currentFor,{adapter,cache:storage.cache,maxPairs:1,clock});
 assert.equal(second.reused,0);assert.notEqual(second.reviewPage.drafts[0].id,draft.id);
});
test('malformed model protocol rolls back the private batch without partially caching a result',async t=>{
 const value=await setup(),storage=temporaryCache(t);
 const broken={id:modelId,translateBatch(jobs){return [{id:jobs[0].id,...ro}];}};
 await assert.rejects(prepareLocalReadingBatch([value.page],value.currentFor,{adapter:broken,cache:storage.cache,maxPairs:2,clock}),/LOCAL_READING_MODEL_PROTOCOL/);
 const normal={id:modelId,translateBatch(jobs){return jobs.map(job=>({id:job.id,...(job.targetLocale==='ro'?ro:fr)}));}};
 const result=await prepareLocalReadingBatch([value.page],value.currentFor,{adapter:normal,cache:storage.cache,maxPairs:2,clock});
 assert.equal(result.reused,0);assert.equal(result.generated,2);
});

test('a failed locale is deferred without blocking unattempted languages, and a newly approved earlier locale never changes the canonical master',async t=>{
 const value=await setup(),storage=temporaryCache(t),calls=[];
 const adapter={id:modelId,translateBatch(jobs){calls.push(jobs);return jobs.map(job=>({id:job.id,status:'failed'}));}};
 const run=()=>prepareLocalReadingBatch([value.page],value.currentFor,{adapter,cache:storage.cache,maxPairs:1,clock});
 const first=await run();assert.equal(first.failures[0].targetLocale,'ro');
 const second=await run();assert.equal(second.failures[0].targetLocale,'fr');
 assert.notEqual(calls[0][0].id,calls[1][0].id);

 // Establish a Romanian master when English has not been authored.
 const other=temporaryCache(t),page={...value.page,language:'ro',items:value.page.items.map(item=>({...item,nativeReading:null}))};
 const copy={...value.draft,...ro};
 value.catalogs.en={version:1,locale:'en',rows:[]};value.catalogs.ro=await buildReviewedCatalog([page],[copy]);
 const localCalls=[],translated={id:modelId,translateBatch(jobs){localCalls.push(jobs);return jobs.map(job=>({id:job.id,...en}));}};
 const batch=()=>prepareLocalReadingBatch([page],value.currentFor,{adapter:translated,cache:other.cache,maxPairs:1,clock});
 const before=await batch();const [draft]=before.reviewPage.drafts;assert.equal(draft.sourceLocale,'ro');assert.equal(draft.targetLocale,'en');
 const approval={id:draft.id,outputSha256:draft.outputSha256,reviewer:'controlled-independent-review-fixture',reviewedAt:new Date(clock()).toISOString(),decision:'approved'};
 const assembled=await assembleApprovedLocalCatalogs([page],value.currentFor,{modelId,drafts:[draft],approvals:[approval],clock});
 value.catalogs.en=assembled.en;other.reopen();
 await batch();
 assert.equal(localCalls[1][0].targetLocale,'fr');assert.equal(localCalls[1][0].title,ro.title);
});
