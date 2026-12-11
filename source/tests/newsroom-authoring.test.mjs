import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';
import {bindReviewedReadings, buildReviewedCatalog, buildMultilingualCatalogs, pendingFrenchOriginals, pendingReviewedReadings, pendingMultilingualReadings} from '../../scripts/prepare-reviewed-readings.mjs';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {prepareReviewedEventBriefs, reviewedEventBrief, reviewedEvidenceDigest} from '../.build/src/iceo/reviewed-event-briefs.js';
import {extract} from '../.build/src/iceo/extract.js';
import {DAILY_FEEDS} from '../.build/src/iceo/daily-feeds.js';
import {CorpusMemoryStore, article, epoch, NOW} from './fixtures/news-corpus.mjs';

const sourceFixture = JSON.parse(readFileSync(new URL('./fixtures/worksite-fire-originals.json',import.meta.url)));
const program = fileURLToPath(new URL('../../scripts/prepare-reviewed-readings.mjs',import.meta.url));
const key = 'an-editorial-test-key-which-is-not-used-outside-the-test-suite';
function capture(cards, time = NOW, language = 'ro') {
 const snapshot = epoch(cards, [], {now: time});
 return new NewsPageService(new CorpusMemoryStore([snapshot]),key,()=>time + 1)
  .read({language,cityId:null,countryCode:'RO',filter:'all',sourceScope:'all',cursor:null});
}
function review(item,locale='ro') {
 const copy={ro:{title:'Consiliul local din București va aproba luni bugetul pentru școlile din oraș',summary:'Primăria București a publicat astăzi programul lucrărilor pentru ședința de luni, la care sunt așteptați reprezentanții tuturor școlilor.'},
  fr:{title:'Le conseil municipal a publié le programme de la prochaine réunion à la mairie.',summary:'Les habitants pourront participer à la réunion et poser leurs questions aux représentants des écoles.'},
  de:{title:'Der Stadtrat hat die Ergebnisse der öffentlichen Anhörung zu den neuen Verkehrsregeln veröffentlicht.',summary:'Die Einwohnerinnen und Einwohner können die vollständigen Unterlagen in der Stadtverwaltung einsehen und ihre Stellungnahmen bis zum Ende der Woche einreichen.'}};
 return {url:item.card.sourceUrl,...copy[locale],
  evidence:[item,...(item.story?.related ?? [])].map(x=>({url:x.card.sourceUrl,note:'Articolul identifică informația verificată.'}))};
}

test('both newsroom queues require two distinct confirmed native fields before skipping a French reading',async()=>{
 const title = 'Le conseil municipal publie les résultats de la consultation publique.';
 const french = 'Les habitants peuvent consulter les documents à la mairie dès lundi.';
 const english = 'Local residents can read the documents at the town hall on Monday.';
 const source=DAILY_FEEDS.find(feed=>feed.id==='ec-press');
 const url='https://ec.europa.eu/commission/presscorner/detail/en/ip_26_115';
 for (const [headline, summary, field] of [[title, english, 'title'], [english, french, 'summary'], [title, title, 'title'], [title, french, 'both']]) {
  const feed='<rss version="2.0"><channel><title>'+source.feed.title+'</title><link>'+source.endpoint+'</link><item><title>'+headline+
    '</title><link>'+url+'</link><pubDate>'+new Date(NOW-10000).toUTCString()+'</pubDate><description>'+summary+'</description></item></channel></rss>';
  const {cards}=extract(feed,source,NOW);assert.equal(cards.length,1);
  const page=await capture(cards,NOW,'fr');assert.equal(page.items.length,1);
  const proof=page.items[0].nativeReading;
  assert.ok(proof);assert.equal(proof.field??'both',field);assert.equal(proof.revision,cards[0].contentHash);
  const pending=field==='both'?0:1;
  assert.equal((await pendingReviewedReadings([page])).length,pending);
  assert.equal((await pendingFrenchOriginals([page])).length,pending);
  const stale=structuredClone(page);stale.items[0].nativeReading.revision='0'.repeat(64);
  await assert.rejects(pendingReviewedReadings([stale]),/Invalid edition capture/);
 }
});

test('structural binding in all thirty languages cannot certify a foreign-language editorial pair',async()=>{
 const page = await capture([article(111)]), item = page.items[0];
 for (const {code:locale} of LOCALES) {
  const localized = {...page,language:locale};
  const [missing] = await pendingReviewedReadings([localized]);
  assert.equal(missing.evidenceSha256, await reviewedEvidenceDigest([item]));
  const catalog = await buildReviewedCatalog([localized],[review(item)]);
  assert.equal(catalog.locale,locale);
  assert.equal(catalog.rows[0].evidenceSha256,missing.evidenceSha256);
  const remaining=await pendingReviewedReadings([localized],catalog);
  assert.equal(remaining.length,locale==='ro'?0:1,locale);
 }
 const french = {...page,language:'fr'};
 assert.deepEqual((await buildReviewedCatalog([french],[review(item)])).rows,await bindReviewedReadings([french],[review(item)]));
});

test('capture and previous catalog may not mix languages, conflicting source revisions, or unverified data',async()=>{
 const page = await capture([article(110),article(111,{category:'06000000'})]), [first,second] = page.items;
 const initial = await buildReviewedCatalog([page],[review(first)]);
 const appended = await buildReviewedCatalog([page],[review(second)],initial);
 assert.equal(appended.rows.length,2);
 assert.deepEqual(await buildReviewedCatalog([page],[review(first)],appended),appended);
 await assert.rejects(pendingReviewedReadings([page,{...page,language:'fr'}]),/mixed reading languages/);
 await assert.rejects(pendingReviewedReadings([page],{...initial,locale:'fr'}),/Invalid or oversized/);
 const corrupted = structuredClone(initial); corrupted.rows[0].title += '.';
 await assert.rejects(pendingReviewedReadings([page],corrupted),/revision/);
 await assert.rejects(buildReviewedCatalog([page],[{...review(first),note:'unexpected'}]),/fields/);
 await assert.rejects(buildReviewedCatalog([page],[{...review(first),summary:review(first).title}]),/Invalid newsroom row/);
 await assert.rejects(buildReviewedCatalog([page],[review(first),review(first)]),/repeated story/);
 const corrected = structuredClone(page); corrected.items[0].card.contentHash = 'c'.repeat(64);
 await assert.rejects(pendingReviewedReadings([page,corrected]),/Conflicting source revisions/);
 await assert.rejects(buildReviewedCatalog([page,corrected],[review(first)]),/Conflicting source revisions/);
 const queue = await pendingReviewedReadings([corrected],appended);
 assert.equal(queue.length,1);
 await assert.rejects(buildReviewedCatalog([corrected],[review(first)],appended),/current source revision/);
 const rebound = await buildReviewedCatalog([corrected],[{...review(first),evidenceSha256:queue[0].evidenceSha256}],appended);
 assert.deepEqual(await pendingReviewedReadings([corrected],rebound),[]);
 assert.notEqual(rebound.rows.find(row=>row.key===first.key).revision,initial.rows[0].revision);
});

test('a shared event binds all distinct originals independently of their representative; partial groups stay pending',async()=>{
 const time = Date.parse(sourceFixture.local.a.checkedAt)+1000;
 const page = await capture(sourceFixture.global,time,'de');
 const item = page.items.find(row=>row.story?.basis === 'shared-event');
 assert.ok(item);
 const draft = review(item,'de'), catalog = await buildReviewedCatalog([page],[draft]);
 const row = catalog.rows[0];
 assert.equal(row.key,item.story.key);
 assert.equal(row.evidenceSha256,await reviewedEvidenceDigest([item,...item.story.related]));
 await prepareReviewedEventBriefs([item],'de',300,catalog);
 assert.equal(reviewedEventBrief(item,'de',time + 1).title,draft.title);
 assert.ok(!(await pendingReviewedReadings([page],catalog)).some(missing=>missing.key===row.key));
 await assert.rejects(buildReviewedCatalog([page],[{...draft,evidence:draft.evidence.slice(1)}]),/each reviewed original/);
 const partial = structuredClone(page), group = partial.items.find(x=>x.story);
 group.story.sourceTotal++;
 group.story.nextSourcesCursor = 'cursor.' + 'a'.repeat(43);
 partial.articleTotal++;
 const unavailable = (await pendingReviewedReadings([partial],catalog)).find(x=>x.key===row.key);
 assert.equal(unavailable.reason,'incomplete-membership');
 assert.equal(unavailable.evidenceSha256,null);
 await assert.rejects(buildReviewedCatalog([partial],[draft]),/Incomplete/);
});

test('CLI emits JSON, accepts its own previous catalog, and retains the French row-array format',async t=>{
 const dir = mkdtempSync(join(tmpdir(),'dlkt-readings-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const page = await capture([article(80)],NOW,'fr'), draft = review(page.items[0],'fr');
 const pagesFile=join(dir,'pages.json'), draftsFile=join(dir,'drafts.json'), catalogFile=join(dir,'catalog.json');
 writeFileSync(pagesFile,JSON.stringify(page));
 writeFileSync(draftsFile,JSON.stringify([draft]));
 const run = (...args)=>JSON.parse(execFileSync(process.execPath,[program,...args],{encoding:'utf8'}));
 const catalog = run('--catalog',pagesFile,draftsFile);
 writeFileSync(catalogFile,JSON.stringify(catalog));
 assert.deepEqual(run(pagesFile,draftsFile),catalog.rows);
 assert.deepEqual(run('--catalog',pagesFile,draftsFile,catalogFile),catalog);
 assert.deepEqual(run('--pending',pagesFile,catalogFile),[]);
 assert.equal(run('--pending',pagesFile).length,1);
});

test('one captured edition binds distinct language variants for multiple stories and preserves prior catalogs',async()=>{
 const page=await capture([article(110),article(111,{category:'06000000'})],NOW,'ro');
 const [one,two]=page.items;
 const makeStory=async(item,readings)=>({url:item.card.sourceUrl,evidenceSha256:await reviewedEvidenceDigest([item]),
  evidence:review(item).evidence,readings});
 const first=await makeStory(one,[
  {locale:'de',title:'Der Bericht zur Lage ist erschienen',summary:'Die Auswertung erläutert die neuen Daten.'},
  {locale:'fr',title:'Le rapport sur la situation est paru',summary:'Les auteurs expliquent les nouvelles données.'}]);
 const second=await makeStory(two,[{locale:'de',title:'Der zweite Bericht ist erschienen',summary:'Der Bericht stellt eine weitere Untersuchung vor.'}]);
 const prior={de:{version:1,locale:'de',rows:[]},fr:await buildReviewedCatalog([await capture([two.card],NOW,'fr')],[review(two)])};
 const readPrior=locale=>prior[locale];
 const catalogs=await buildMultilingualCatalogs([page],[first,second],readPrior);
 assert.equal(page.language,'ro');
 assert.deepEqual(Object.keys(catalogs).sort(),['de','fr']);
 assert.equal(catalogs.de.rows.length,2);
 assert.equal(catalogs.fr.rows.length,2);
 assert.deepEqual(catalogs.fr.rows.find(row=>row.key===two.key),prior.fr.rows[0]);
 for(const variant of first.readings){
  const row=catalogs[variant.locale].rows.find(row=>row.key===one.key);
  assert.equal(row.title,variant.title);assert.equal(row.summary,variant.summary);
  assert.equal(row.evidenceSha256,first.evidenceSha256);
  assert.equal(row.revision.startsWith(variant.locale+'-'),true);
 }
 assert.deepEqual(await buildMultilingualCatalogs([page],[first,second],locale=>catalogs[locale]),catalogs);
 await assert.rejects(buildMultilingualCatalogs([page],[first,first],readPrior),/Repeated multilingual story/);
 await assert.rejects(buildMultilingualCatalogs([page],[{...first,evidenceSha256:'e'.repeat(64)}],readPrior),/exact current/);
 await assert.rejects(buildMultilingualCatalogs([page],[{...first,readings:[first.readings[0],first.readings[0]]}],readPrior),/Repeated language/);
 await assert.rejects(buildMultilingualCatalogs([page],[{...first,evidence:[]}],readPrior),/each reviewed original/);
 await assert.rejects(buildMultilingualCatalogs([page],[{...first,readings:[{...first.readings[0],locale:'../../foo'}]}],readPrior),/Invalid reading language/);
 await assert.rejects(buildMultilingualCatalogs([page],[first],()=>undefined),/Missing previous/);
 const partial=structuredClone(page);partial.items[0].card.contentHash='e'.repeat(64);
 await assert.rejects(buildMultilingualCatalogs([partial],[first],readPrior),/exact current/);
});

test('multilingual CLI writes all reviewed locales together and writes nothing if a later catalog is invalid',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'dlkt-multilingual-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const page=await capture([article(80)]), item=page.items[0], draft=review(item);
 const story={url:draft.url,evidenceSha256:await reviewedEvidenceDigest([item]),evidence:draft.evidence,readings:[
  {locale:'ro',title:draft.title,summary:draft.summary},
  {locale:'en',title:'The report is available',summary:'The authors explain the new results in detail.'}]};
 const pages=join(dir,'pages.json'), copy=join(dir,'copy.json');
 writeFileSync(pages,JSON.stringify(page));writeFileSync(copy,JSON.stringify([story]));
 for(const locale of ['ro','en'])writeFileSync(join(dir,locale+'.json'),JSON.stringify({version:1,locale,rows:[]}));
 const run=()=>spawnSync(process.execPath,[program,'--multilingual',pages,copy,dir],{encoding:'utf8'});
 const valid=run();assert.equal(valid.status,0,valid.stderr);
 const output=JSON.parse(valid.stdout);assert.equal(output.en.rows[0].summary,story.readings[1].summary);
 assert.deepEqual(output.ro,await buildReviewedCatalog([page],[draft]));
 const invalid={...output.en,rows:[{...output.en.rows[0],title:'Stale revision'}]};
 writeFileSync(join(dir,'en.json'),JSON.stringify(invalid));
 const rejected=run();assert.notEqual(rejected.status,0);assert.equal(rejected.stdout,'');assert.match(rejected.stderr,/Invalid catalog revision/);
 assert.equal(JSON.parse(readFileSync(join(dir,'ro.json'))).rows.length,0);
});

test('the preparation queue retains exact-source reviewed copy with wrong or mixed language fields',async()=>{
 const page=await capture([article(718)],NOW,'ro'),item=page.items[0],draft=review(item);
 for(const wrong of [
  {...draft,title:'The city council published the agenda for the next meeting',summary:'The council will discuss changes to public transport during the meeting.'},
  {...draft,summary:'The council will discuss changes to public transport during the meeting.'},
  {...draft,title:'Tokyo'},
 ]){
  const catalog=await buildReviewedCatalog([page],[wrong]);
  const pending=await pendingReviewedReadings([page],catalog);
  assert.equal(pending.length,1);
  assert.equal(pending[0].evidenceSha256,await reviewedEvidenceDigest([item]));
 }
 const catalog=await buildReviewedCatalog([page],[draft]);
 assert.deepEqual(await pendingReviewedReadings([page],catalog),[]);
});

test('one edition yields exact per-event preparation work across every configured locale, with no fabricated excerpt',async()=>{
 const page=await capture([article(719)],NOW,'ro'),item=page.items[0],catalog=await buildReviewedCatalog([page],[review(item)]);
 const catalogs=Object.fromEntries(LOCALES.map(({code})=>[code,{version:1,locale:code,rows:[]}]));
 catalogs.ro=catalog;
 const run=()=>pendingMultilingualReadings([page],locale=>catalogs[locale]);
 const plan=await run();
 assert.equal(plan.capture.capturedEvents,1);assert.equal(plan.coverage.length,30);
 assert.equal(plan.coverage.find(row=>row.locale==='ro').ready,1);
 assert.ok(plan.coverage.filter(row=>row.locale!=='ro').every(row=>row.ready===0&&row.pending===1));
 assert.equal(plan.pending.length,1);
 assert.equal(plan.pending[0].key,item.key);
 assert.equal(plan.pending[0].evidenceSha256,await reviewedEvidenceDigest([item]));
 assert.equal(plan.pending[0].originalHasDistinctExcerpt,false);
 assert.equal(plan.pending[0].variants.length,29);
 assert.ok(plan.pending[0].variants.every(row=>row.reason==='source-evidence-required'&&row.summaryStatus==='missing'));
 assert.deepEqual(await run(),plan);
 await assert.rejects(pendingMultilingualReadings([page,page],locale=>catalogs[locale]),/Repeated event/);
 await assert.rejects(pendingMultilingualReadings([page],locale=>locale==='ja'?undefined:catalogs[locale]),/Missing current catalog/);
 const foreign=await buildReviewedCatalog([{...page,language:'fr'}],[review(item)]);
 catalogs.fr=foreign;
 const updated=await run(),fr=updated.pending[0].variants.find(row=>row.locale==='fr');
 assert.equal(fr.reason,'reviewed-wording-unconfirmed');
 assert.equal(fr.titleStatus,'unverified-language');assert.equal(fr.summaryStatus,'unverified-language');
});

test('multilingual preparation never combines different reading leases of the same corpus epoch',async()=>{
 const snapshot=epoch(Array.from({length:25},(_,index)=>article(800+index)),[],{now:NOW});
 let time=NOW+1;
 const server=new NewsPageService(new CorpusMemoryStore([snapshot]),key,()=>time);
 const query={language:'ro',cityId:null,countryCode:'RO',filter:'all',sourceScope:'all',cursor:null};
 const first=await server.read(query);
 assert.ok(first.nextCursor);
 const second=await server.read({...query,cursor:first.nextCursor});
 assert.equal(second.nextCursor,null);
 const catalogs=locale=>({version:1,locale,rows:[]});
 const full=await pendingMultilingualReadings([first,second],catalogs);
 assert.equal(full.capture.complete,true);
 assert.equal(full.capture.capturedEvents,25);
 assert.equal(full.capture.startedAt,first.startedAt);
 assert.equal(full.capture.expiresAt,first.expiresAt);
 const partial=await pendingMultilingualReadings([first],catalogs);
 assert.equal(partial.capture.complete,false);
 time+=1000;
 const newer=await server.read(query);
 const later=await server.read({...query,cursor:newer.nextCursor});
 assert.equal(first.epoch,later.epoch);
 assert.equal(first.revision,later.revision);
 assert.notEqual(first.startedAt,later.startedAt);
 await assert.rejects(pendingMultilingualReadings([first,later],catalogs),/Expected one captured edition/);
 const shorter={...second,expiresAt:new Date(Date.parse(second.expiresAt)-1000).toISOString()};
 await assert.rejects(pendingMultilingualReadings([first,shorter],catalogs),/Expected one captured edition/);
});

test('the ordinary news page and preparation queue admit independently confirmed native Chinese pairs',async()=>{
 const source=DAILY_FEEDS.find(feed=>feed.id==='ec-press');
 const readings={
  'zh-Hans':{title:'芬兰与乌克兰召集峰会，讨论平民避难设施',summary:'芬兰政府表示，12月8日的会议旨在筹集资金，并为支持乌克兰修建避难所的联盟争取更多成员。'},
  'zh-Hant':{title:'芬蘭與烏克蘭召開峰會，討論平民避難設施',summary:'芬蘭政府表示，12月8日的會議旨在籌措資金，並為支持烏克蘭興建避難所的聯盟招募新成員。'},
 };
 const cardFor=(title,summary)=>{
  const rss='<rss version="2.0"><channel><title>'+source.feed.title+'</title><link>'+source.endpoint+'</link><item><title>'+title+
   '</title><link>https://ec.europa.eu/commission/presscorner/detail/en/ip_26_115</link><pubDate>'+new Date(NOW-10000).toUTCString()+'</pubDate><description>'+summary+'</description></item></channel></rss>';
  const {cards}=extract(rss,source,NOW);assert.equal(cards.length,1);return cards[0];
 };
 for(const [locale,copy] of Object.entries(readings)){
  const wrong=readings[locale==='zh-Hans'?'zh-Hant':'zh-Hans'];
  const card=cardFor(copy.title,copy.summary),page=await capture([card],NOW,locale);
  assert.equal(page.items.length,1);
  assert.deepEqual(page.items[0].nativeReading,{locale,sourceId:card.id,revision:card.contentHash});
  assert.deepEqual(await pendingReviewedReadings([page]),[]);
  const mixed=await capture([cardFor(copy.title,wrong.summary)],NOW,locale);
  assert.equal(mixed.items[0].nativeReading?.field,'title');
  assert.equal((await pendingReviewedReadings([mixed])).length,1);
  const foreign=await capture([cardFor(wrong.title,wrong.summary)],NOW,locale);
  assert.equal(foreign.items[0].nativeReading,null);
  assert.equal((await pendingReviewedReadings([foreign])).length,1);
 }
});
