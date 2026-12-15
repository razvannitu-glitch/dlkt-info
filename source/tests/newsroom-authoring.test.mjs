import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';
import {bindReviewedReadings, buildReviewedCatalog, buildMultilingualCatalogs, preflightMultilingualCandidates, pendingFrenchOriginals, pendingReviewedReadings, pendingMultilingualReadings} from '../../scripts/prepare-reviewed-readings.mjs';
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
 const fields={ro:{title:'Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.',summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.'},
  fr:{title:'Le conseil municipal publie les résultats de la consultation publique.',summary:'Les habitants peuvent consulter les documents à la mairie dès lundi.'},
  de:{title:'Der Stadtrat hat nach einer langen Debatte einen neuen Plan für den öffentlichen Nahverkehr beschlossen.',summary:'Die Einwohner erhalten im Rahmen des neuen Investitionsprogramms zusätzliche öffentliche Verkehrsmittel.'}}[locale];
 return {url:item.card.sourceUrl,...fields,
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

test('all thirty home languages bind copy to an exact source revision without a network or provider',async()=>{
 const page = await capture([article(111)]), item = page.items[0];
 for (const {code:locale} of LOCALES) {
  const localized = {...page,language:locale};
  const [missing] = await pendingReviewedReadings([localized]);
  assert.equal(missing.evidenceSha256, await reviewedEvidenceDigest([item]));
  const catalog = await buildReviewedCatalog([localized],[review(item)]);
  assert.equal(catalog.locale,locale);
  assert.equal(catalog.rows[0].evidenceSha256,missing.evidenceSha256);
  const pending=await pendingReviewedReadings([localized],catalog);
  assert.equal(pending.length,locale==='ro'?0:1,locale+' actual field language, not a row label');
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
 for(const field of ['title','summary']){
  writeFileSync(draftsFile,JSON.stringify([{...draft,[field]:review(page.items[0],'ro')[field]}]));
  const rejected=spawnSync(process.execPath,[program,'--catalog',pagesFile,draftsFile,catalogFile],{encoding:'utf8'});
  assert.notEqual(rejected.status,0);
  assert.match(rejected.stderr,/Unconfirmed editorial language: fr/);
  assert.equal(rejected.stdout,'');
  assert.deepEqual(JSON.parse(readFileSync(catalogFile,'utf8')),catalog);
 }
});

test('one captured edition binds distinct language variants for multiple stories and preserves prior catalogs',async()=>{
 const page=await capture([article(110),article(111,{category:'06000000'})],NOW,'ro');
 const [one,two]=page.items;
 const makeStory=async(item,readings)=>({url:item.card.sourceUrl,evidenceSha256:await reviewedEvidenceDigest([item]),
  evidence:review(item).evidence,readings});
 const first=await makeStory(one,[
  {locale:'de',title:review(one,'de').title,summary:review(one,'de').summary},
  {locale:'fr',title:review(one,'fr').title,summary:review(one,'fr').summary}]);
 const second=await makeStory(two,[{locale:'de',title:review(two,'de').title,summary:review(two,'de').summary}]);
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
  {locale:'en',title:'The city council approved a new public transport plan after a lengthy debate on Tuesday.',summary:'Local residents will receive additional public transport services under the new investment programme.'}]};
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


test('P0 upstream multilingual worklist checks all actual language pairs against one exact source inventory',async()=>{
 const page=await capture([article(180)],NOW,'ro'),item=page.items[0],before=JSON.stringify(page);
 const ro=await buildReviewedCatalog([page],[review(item)]);
 const french=await buildReviewedCatalog([{...page,language:'fr'}],[review(item,'fr')]);
 // The binding tool preserves a reviewed row identity even if its copy is
 // wrongly labelled. Neither a valid digest nor a target label is readiness.
 const wrong=await buildReviewedCatalog([{...page,language:'en'}],[review(item)]);
 const catalogs=Object.fromEntries(LOCALES.map(({code})=>[code,{version:1,locale:code,rows:[]}]));
 Object.assign(catalogs,{ro,fr:french,en:wrong});
 const result=await pendingMultilingualReadings([page],locale=>catalogs[locale]);
 assert.equal(result.eventCount,1);assert.equal(result.requiredPairs,30);assert.equal(result.missingPairs,28);
 assert.equal(result.pending.length,1);assert.equal(result.pending[0].key,item.key);
 assert.equal(result.pending[0].evidenceSha256,await reviewedEvidenceDigest([item]));
 assert.deepEqual(result.pending[0].sourceUrls,[item.card.sourceUrl]);
 assert.deepEqual(result.pending[0].missingLocales,LOCALES.map(x=>x.code).filter(x=>x!=='ro'&&x!=='fr'));
 assert.equal(JSON.stringify(page),before);
 await assert.rejects(pendingMultilingualReadings([page],locale=>locale==='sw'?undefined:catalogs[locale]),/Missing previous catalog for sw/);
 const revised=structuredClone(page);revised.items[0].card.contentHash='e'.repeat(64);
 const changed=await pendingMultilingualReadings([revised],locale=>catalogs[locale]);
 assert.equal(changed.missingPairs,30,'a changed original cannot reuse the previous review');
});

test('P0 upstream single-locale queue independently recognises expanded native Swahili without needing editorial copy',async()=>{
 const source=DAILY_FEEDS.find(feed=>feed.id==='ec-press');
 const title='Kwa mujibu wa serikali ya Uingereza, majukwaa yanayohusika yatalazimika kuthibitisha umri wa watumiaji na kuwazuia walio chini ya miaka 16 kuyatumia.';
 const summary='Serikali imesema kwamba sheria hizo mpya zitaanza kutekelezwa mwaka ujao ili kuhakikisha usalama wa watoto wanaotumia mitandao ya kijamii.';
 const feed='<rss version="2.0"><channel><title>'+source.feed.title+'</title><link>'+source.endpoint+'</link><item><title>'+title+'</title><link>https://ec.europa.eu/commission/presscorner/detail/en/ip_26_181</link><pubDate>'+new Date(NOW-10000).toUTCString()+'</pubDate><description>'+summary+'</description></item></channel></rss>';
 const {cards}=extract(feed,source,NOW);assert.equal(cards.length,1);
 const page=await capture(cards,NOW,'sw');
 assert.equal(page.items.length,1);assert.equal(page.items[0].nativeReading,null);
 assert.deepEqual(await pendingReviewedReadings([page],{version:1,locale:'sw',rows:[]}),[]);
});


test('P0 multilingual authoring rejects a wrong-language or ambiguous submitted variant before emitting a batch',async()=>{
 const page=await capture([article(181),article(182,{category:'06000000'})],NOW,'ro');
 const [first,other]=page.items;
 const original=review(first),french=review(first,'fr');
 const story={url:original.url,evidenceSha256:await reviewedEvidenceDigest([first]),evidence:original.evidence,readings:[
  {locale:'ro',title:original.title,summary:original.summary},
  {locale:'fr',title:french.title,summary:french.summary}]};
 const prior={ro:await buildReviewedCatalog([page],[review(other)]),
  fr:{version:1,locale:'fr',rows:[]}};
 const before=JSON.stringify(prior),sourceBefore=JSON.stringify(page);
 const good=await buildMultilingualCatalogs([page],[story],locale=>prior[locale]);
 assert.equal(good.ro.rows.length,2);
 assert.deepEqual(good.ro.rows.find(row=>row.key===other.key),prior.ro.rows[0]);
 assert.equal(good.fr.rows[0].title,french.title);
 assert.deepEqual(await buildMultilingualCatalogs([page],[story],locale=>good[locale]),good);
 for(const fields of [{title:original.title},{summary:original.summary},{summary:'DLKT'}]){
  const broken={...story,readings:[story.readings[0],{...story.readings[1],...fields}]};
  await assert.rejects(buildMultilingualCatalogs([page],[broken],locale=>prior[locale]),/Unconfirmed editorial language: fr/);
 }
 assert.equal(JSON.stringify(prior),before);
 assert.equal(JSON.stringify(page),sourceBefore);
});

test('P0 multilingual CLI emits no catalog when a later submitted language is not independently confirmed',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'dlkt-language-gate-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const page=await capture([article(183)],NOW,'ro'),item=page.items[0],draft=review(item);
 const story={url:draft.url,evidenceSha256:await reviewedEvidenceDigest([item]),evidence:draft.evidence,readings:[
  {locale:'ro',title:draft.title,summary:draft.summary},
  {locale:'en',title:draft.title,summary:draft.summary}]};
 const pages=join(dir,'pages.json'),copy=join(dir,'copy.json');
 writeFileSync(pages,JSON.stringify(page));writeFileSync(copy,JSON.stringify([story]));
 for(const locale of ['ro','en'])writeFileSync(join(dir,locale+'.json'),JSON.stringify({version:1,locale,rows:[]}));
 const result=spawnSync(process.execPath,[program,'--multilingual',pages,copy,dir],{encoding:'utf8'});
 assert.notEqual(result.status,0);assert.equal(result.stdout,'');
 assert.match(result.stderr,/Unconfirmed editorial language: en/);
 for(const locale of ['ro','en'])assert.equal(JSON.parse(readFileSync(join(dir,locale+'.json'))).rows.length,0);
});

test('candidate preflight never stitches fields across reviewed alternatives and selects the first complete pair',async()=>{
 const page=await capture([article(184),article(185,{category:'06000000'})],NOW,'ro');
 const [item,other]=page.items,ro=review(item,'ro'),fr=review(item,'fr');
 const {title,summary}=ro,base={url:ro.url,evidenceSha256:await reviewedEvidenceDigest([item]),evidence:ro.evidence};
 const mixed={locale:'ro',title,summary:fr.summary,alternatives:[{title:fr.title,summary}]};
 const incomplete=await preflightMultilingualCandidates([page],[{...base,readings:[mixed]}]);
 assert.equal(incomplete.complete,false);assert.equal(incomplete.stories,null);
 assert.deepEqual(incomplete.findings[0].attempts,[
  {candidate:0,fields:['title'],ready:false},{candidate:1,fields:['summary'],ready:false}]);
 assert.equal(incomplete.findings[0].selected,null);
 const mixedBatch=await preflightMultilingualCandidates([page],[{...base,readings:[{locale:'fr',title:fr.title,summary:fr.summary},mixed]}]);
 assert.equal(mixedBatch.complete,false);assert.equal(mixedBatch.stories,null);
 assert.equal(mixedBatch.findings[0].selected,0);assert.equal(mixedBatch.findings[1].selected,null);
 const input={...base,readings:[{...mixed,alternatives:[...mixed.alternatives,{title,summary},{title:'Consiliul local a publicat programul de modernizare a transportului public.',summary}]},{locale:'fr',title:fr.title,summary:fr.summary}]};
 const before=JSON.stringify(input),result=await preflightMultilingualCandidates([page],[input]);
 assert.equal(result.complete,true);assert.equal(JSON.stringify(input),before);
 assert.deepEqual(result.stories[0].readings,[{locale:'ro',title,summary},{locale:'fr',title:fr.title,summary:fr.summary}]);
 assert.equal(result.findings[0].candidateCount,4);assert.equal(result.findings[0].selected,2);
 assert.equal(result.findings[0].attempts.length,3,'no inference for lower-ranked candidates after success');
 const prior={ro:await buildReviewedCatalog([page],[review(other)]),fr:{version:1,locale:'fr',rows:[]}};
 const catalogs=await buildMultilingualCatalogs([page],result.stories,locale=>prior[locale]);
 assert.equal(catalogs.ro.rows.length,2);
 assert.deepEqual(catalogs.ro.rows.find(row=>row.key===other.key),prior.ro.rows[0]);
 assert.equal(catalogs.ro.rows.find(row=>row.key===item.key).summary,summary);
 assert.equal(catalogs.fr.rows[0].title,fr.title);
});
test('candidate preflight rejects invalid envelope, duplicates, stale source, missing citation and excessive alternatives',async()=>{
 const page=await capture([article(186)],NOW,'ro'),item=page.items[0],ro=review(item,'ro');
 const {title,summary}=ro,base={url:ro.url,evidenceSha256:await reviewedEvidenceDigest([item]),evidence:ro.evidence};
 const reading={locale:'ro',title,summary};
 const run=(story)=>preflightMultilingualCandidates([page],[story]);
 for(const [variant,pattern] of [
  [{...reading,locale:'RO'},/Invalid reading language/],
  [{...reading,alternatives:[]},/bounded editorial alternatives/],
  [{...reading,alternatives:[{title,summary}]},/Repeated editorial candidate/],
  [{...reading,alternatives:[{title:title.replace(' ','  '),summary}]},/Repeated editorial candidate/],
  [{...reading,alternatives:[{title,summary,locale:'ro'}]},/Invalid editorial candidate/],
  [{...reading,alternatives:[{title:'',summary}]},/Invalid newsroom row/],
  [{...reading,alternatives:Array.from({length:4},()=>({title,summary}))},/bounded editorial alternatives/]
 ])await assert.rejects(run({...base,readings:[variant]}),pattern);
 await assert.rejects(run({...base,readings:[reading,reading]}),/Repeated language variant/);
 await assert.rejects(run({...base,evidenceSha256:'0'.repeat(64),readings:[reading]}),/exact current evidence digest/);
 await assert.rejects(run({...base,evidence:[],readings:[reading]}),/Evidence must include/);
});
test('candidate preflight enforces the aggregate alternative ceiling before model work',async()=>{
 const page=await capture([article(188),article(189,{category:'06000000'})],NOW,'ro');
 const stories=await Promise.all(page.items.map(async(item,index)=>{
  const ro=review(item,'ro'),{title,summary}=ro;
  const locales=index===0?LOCALES.map(row=>row.code):['ro'];
  return {url:ro.url,evidenceSha256:await reviewedEvidenceDigest([item]),evidence:ro.evidence,
   readings:locales.map(locale=>({locale,title,summary,alternatives:[1,2,3].map(n=>({title:title+' '+n,summary}))}))};
 }));
 assert.equal(stories.reduce((count,row)=>count+row.readings.length*3,0),93);
 await assert.rejects(preflightMultilingualCandidates([page],stories),/Too many editorial alternatives in batch/);
});
test('candidate preflight CLI returns no publishable stories for an incomplete locale',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'dlkt-candidate-preflight-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const page=await capture([article(187)],NOW,'ro'),item=page.items[0],ro=review(item,'ro');
 const draft={url:ro.url,evidenceSha256:await reviewedEvidenceDigest([item]),evidence:ro.evidence,readings:[{locale:'en',title:ro.title,summary:ro.summary}]};
 const capturePath=join(dir,'capture.json'),draftPath=join(dir,'candidate.json');
 writeFileSync(capturePath,JSON.stringify(page));writeFileSync(draftPath,JSON.stringify([draft]));
 const result=spawnSync(process.execPath,[program,'--preflight-multilingual',capturePath,draftPath],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);const report=JSON.parse(result.stdout);
 assert.equal(report.complete,false);assert.equal(report.stories,null);assert.equal(report.findings[0].selected,null);
});

test('historical real-capture pilot reports every requested language and never emits a partial selection',async()=>{
 const page={"version":"dlkt-news-page-5","epoch":"14927","revision":14295,"generatedAt":"2026-12-15T14:56:58.528Z","startedAt":"2026-12-15T14:58:24.326Z","expiresAt":"2026-12-15T15:06:42.554Z","language":"ro","sourceScope":"all","selection":"nf","cityId":null,"countryCode":null,"coverage":{"local":0,"national":0,"international":12},"period":"recent","day":null,"filter":"all","items":[{"kind":"global","key":"article:166e24659e843c701a005597","category":"03000000","card":{"id":"166e24659e843c701a005597","date":"2026-12-14T15:14:00.000Z","kind":"publication","title":"Earthquake kills 62, injures 129 in China's freezing northwest","topic":"weather","version":null,"boundary":"Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.","deadline":null,"identity":"https://www.channelnewsasia.com/visual-stories/earthquake-kills-62-injures-129-in-chinas-freezing-northwest-6715516","dateLabel":"Published","publisher":"CNA","sourceIds":["news-weather"],"sourceUrl":"https://www.channelnewsasia.com/visual-stories/earthquake-kills-62-injures-129-in-chinas-freezing-northwest-6715516","observedAt":"2026-12-15T14:06:42.554Z","attribution":"Source: CNA. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.","contentHash":"939838043a8c9f0d92167b82e4b9b17aa9fb725ad2d9f31cd6a44c95a27579b8","sourceState":"verified"},"nf":{"version":"dlkt-nf-1","development":3,"essential":true,"localReference":false,"relevance":0,"discovered":true,"headline":0,"frontpage":false,"publishedAt":"2026-12-14T15:14:00.000Z","sourceId":"166e24659e843c701a005597"},"nativeReading":null},{"kind":"global","key":"article:6df7947ec6498d6a9fce0d90","category":"11000000","card":{"id":"6df7947ec6498d6a9fce0d90","date":"2026-12-15T14:38:45.000Z","kind":"publication","title":"European leaders at G20 summit confront Vladimir Putin over Ukraine","topic":"world","version":null,"boundary":"Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.","deadline":null,"identity":"https://www.theguardian.com/world/2026/dec/14/european-leaders-at-g20-summit-confront-vladimir-putin-over-ukraine","dateLabel":"Published","publisher":"The Guardian","sourceIds":["news-world","editorial-frontpage"],"sourceUrl":"https://www.theguardian.com/world/2026/dec/14/european-leaders-at-g20-summit-confront-vladimir-putin-over-ukraine","observedAt":"2026-12-15T14:50:41.548Z","attribution":"Source: The Guardian. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.","contentHash":"a3972ae48796613ebf685a733714c02c32da12844650adb896ec443b9fc22b9f","sourceState":"verified"},"nf":{"version":"dlkt-nf-1","development":2,"essential":false,"localReference":false,"relevance":0,"discovered":true,"headline":2,"frontpage":true,"publishedAt":"2026-12-15T14:38:45.000Z","sourceId":"6df7947ec6498d6a9fce0d90"},"nativeReading":null},{"kind":"global","key":"article:4f1151bb51b7114512720c36","category":"02000000","card":{"id":"4f1151bb51b7114512720c36","date":"2026-12-15T12:58:58.207Z","kind":"publication","title":"Police investigate East Midlands Ambulance Service cyber-incident","topic":"public-affairs","version":null,"boundary":"Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.","deadline":null,"identity":"https://www.bbc.com/news/articles/c6d91320nj4zo","dateLabel":"Published","publisher":"BBC","sourceIds":["news-public-affairs"],"sourceUrl":"https://www.bbc.com/news/articles/c6d91320nj4zo","observedAt":"2026-12-15T14:56:39.779Z","attribution":"Source: BBC. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.","contentHash":"1fd90c43f07b65be7af813ad6dd7da51e59a11362fa165df11a07f012fbac56b","sourceState":"verified"},"nf":{"version":"dlkt-nf-1","development":2,"essential":false,"localReference":false,"relevance":0,"discovered":true,"headline":2,"frontpage":false,"publishedAt":"2026-12-15T12:58:58.207Z","sourceId":"4f1151bb51b7114512720c36"},"nativeReading":null},{"kind":"global","key":"article:5666386ce0ea6f51a9c7fae3","category":"04000000","card":{"id":"5666386ce0ea6f51a9c7fae3","date":"2026-12-15T13:43:57.000Z","kind":"publication","title":"Canada inflation cools to 2.4%, boosting odds of a rate hike pause — for now","topic":"business","version":null,"boundary":"Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.","deadline":null,"identity":"https://www.cnbc.com/2026/12/15/canada-inflation-bank-of-canada-interest-rates.html","dateLabel":"Published","publisher":"CNBC","sourceIds":["news-business"],"sourceUrl":"https://www.cnbc.com/2026/12/15/canada-inflation-bank-of-canada-interest-rates.html","observedAt":"2026-12-15T14:22:40.515Z","attribution":"Source: CNBC. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.","contentHash":"dd6c8f2a10730130cb215b584d5824f64433e43b473d3e024d8cb88be65b3233","sourceState":"verified","articleSubject":{"basis":"publisher-jsonld","keywords":["Articles","Breaking News: Markets","Canada","Central Banks","Central banking","Economy","Inflation","Interest Rates","Markets","Prices","cnbc","source:tagname:CNBC Europe Source"],"sections":["Markets"],"articleUrl":"https://www.cnbc.com/2026/12/15/canada-inflation-bank-of-canada-interest-rates.html"}},"nf":{"version":"dlkt-nf-1","development":2,"essential":false,"localReference":false,"relevance":0,"discovered":true,"headline":1,"frontpage":false,"publishedAt":"2026-12-15T13:43:57.000Z","sourceId":"5666386ce0ea6f51a9c7fae3"},"nativeReading":null},{"kind":"global","key":"article:d4c6c8c6033bd1aee2dc3f51","category":"15000000","card":{"id":"d4c6c8c6033bd1aee2dc3f51","date":"2026-12-15T13:30:21.000Z","kind":"publication","title":"„Eroul lui Gigi Becali” din Champions League a băgat 3.000.000 de euro într-o afacere: „A devenit realitate visul după 20 de ani”","topic":"sport","version":null,"boundary":"Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.","deadline":null,"identity":"https://www.prosport.ro/diverse/eroul-lui-gigi-becali-din-champions-league-a-inaugurat-o-noua-baza-sportiva-de-3-milioane-de-euro-20589161","dateLabel":"Published","publisher":"ProSport","sourceIds":["news-sport"],"sourceUrl":"https://www.prosport.ro/diverse/eroul-lui-gigi-becali-din-champions-league-a-inaugurat-o-noua-baza-sportiva-de-3-milioane-de-euro-20589161","observedAt":"2026-12-15T14:26:40.590Z","attribution":"Source: ProSport. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.","contentHash":"83f0e5993cc4b2e97b6df861e3a82d71629b952a4e60c5f4613a41fdd955c944","sourceState":"verified","articleSubject":{"basis":"publisher-jsonld","keywords":["Valentin Badea","alexandria","o noua baza sportiva"],"sections":["Diverse"],"articleUrl":"https://www.prosport.ro/diverse/eroul-lui-gigi-becali-din-champions-league-a-inaugurat-o-noua-baza-sportiva-de-3-milioane-de-euro-20589161"}},"nf":{"version":"dlkt-nf-1","development":2,"essential":false,"localReference":false,"relevance":0,"discovered":true,"headline":1,"frontpage":false,"publishedAt":"2026-12-15T13:30:21.000Z","sourceId":"d4c6c8c6033bd1aee2dc3f51"},"nativeReading":{"locale":"ro","sourceId":"d4c6c8c6033bd1aee2dc3f51","revision":"83f0e5993cc4b2e97b6df861e3a82d71629b952a4e60c5f4613a41fdd955c944","field":"title"}},{"kind":"global","key":"article:090b5effa1a5b8c6e90624c0","category":"13000000","card":{"id":"090b5effa1a5b8c6e90624c0","date":"2026-12-15T11:00:00.000Z","kind":"publication","title":"Astronomers discover 2 supermassive black holes are locked in a record-breaking cosmic embrace","topic":"science","version":null,"boundary":"Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.","deadline":null,"identity":"https://www.space.com/astronomy/black-holes/astronomers-discover-2-supermassive-black-holes-are-locked-in-a-record-breaking-cosmic-embrace","dateLabel":"Published","publisher":"Space.com","sourceIds":["news-science"],"sourceUrl":"https://www.space.com/astronomy/black-holes/astronomers-discover-2-supermassive-black-holes-are-locked-in-a-record-breaking-cosmic-embrace","observedAt":"2026-12-15T14:10:48.756Z","attribution":"Source: Space.com. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.","contentHash":"99473054a2fce37266a3a14033bff8866fdcc1b82f92be27e454134c4c29c867","sourceState":"verified","articleSubject":{"basis":"publisher-jsonld","keywords":[],"sections":["Black Holes"],"articleUrl":"https://www.space.com/astronomy/black-holes/astronomers-discover-2-supermassive-black-holes-are-locked-in-a-record-breaking-cosmic-embrace"}},"nf":{"version":"dlkt-nf-1","development":2,"essential":false,"localReference":false,"relevance":0,"discovered":true,"headline":1,"frontpage":false,"publishedAt":"2026-12-15T11:00:00.000Z","sourceId":"090b5effa1a5b8c6e90624c0"},"nativeReading":null},{"kind":"global","key":"article:619685e7e8c852bc08833d65","category":null,"card":{"id":"619685e7e8c852bc08833d65","date":"2026-12-15T14:47:14.000Z","kind":"publication","title":"Programul magazinelor Kaufland de Crăciun 2026 și Anul Nou. Lanțul vine cu o veste bună pentru clienți - HotNews.ro","topic":"other","version":null,"boundary":"Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.","deadline":null,"identity":"https://hotnews.ro/programul-magazinelor-kaufland-de-craciun-2026-si-anul-nou-lantul-vine-cu-o-veste-buna-pentru-clienti-2433084","dateLabel":"Published","publisher":"HotNews.ro","sourceIds":["news-unclassified"],"sourceUrl":"https://hotnews.ro/programul-magazinelor-kaufland-de-craciun-2026-si-anul-nou-lantul-vine-cu-o-veste-buna-pentru-clienti-2433084","observedAt":"2026-12-15T14:56:39.779Z","attribution":"Source: HotNews.ro. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.","contentHash":"347d38f696e0dc5bf18bde9698ea25784609197e734bcda5f2ce26c4ff49fe9a","sourceState":"verified"},"nf":{"version":"dlkt-nf-1","development":1,"essential":false,"localReference":false,"relevance":0,"discovered":true,"headline":0,"frontpage":false,"publishedAt":"2026-12-15T14:47:14.000Z","sourceId":"619685e7e8c852bc08833d65"},"nativeReading":{"locale":"ro","sourceId":"619685e7e8c852bc08833d65","revision":"347d38f696e0dc5bf18bde9698ea25784609197e734bcda5f2ce26c4ff49fe9a","field":"title"}},{"kind":"global","key":"article:c411bbae39d78490feca9703","category":"10000000","card":{"id":"c411bbae39d78490feca9703","date":"2026-12-15T13:57:31.000Z","kind":"publication","title":"Saros actor Rahul Kohli isn't looking for another videogame role after toxic fans have put him off the industry: 'I don't like the community'","topic":"culture","version":null,"boundary":"Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.","deadline":null,"identity":"https://www.pcgamer.com/gaming-industry/saros-actor-rahul-kohli-isnt-looking-for-another-videogame-role-after-toxic-fans-have-put-him-off-the-industry-i-dont-like-the-community/","dateLabel":"Published","publisher":"PC Gamer","sourceIds":["news-gaming"],"sourceUrl":"https://www.pcgamer.com/gaming-industry/saros-actor-rahul-kohli-isnt-looking-for-another-videogame-role-after-toxic-fans-have-put-him-off-the-industry-i-dont-like-the-community/","observedAt":"2026-12-15T14:06:42.554Z","attribution":"Source: PC Gamer. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.","contentHash":"ee881a81cf4431689085e28c10c873d39cfc49d025ee86405a2972ce482a8956","sourceState":"verified","articleSubject":{"basis":"publisher-jsonld","keywords":[],"sections":["Gaming Industry"],"articleUrl":"https://www.pcgamer.com/gaming-industry/saros-actor-rahul-kohli-isnt-looking-for-another-videogame-role-after-toxic-fans-have-put-him-off-the-industry-i-dont-like-the-community/"}},"nf":{"version":"dlkt-nf-1","development":1,"essential":false,"localReference":false,"relevance":0,"discovered":true,"headline":0,"frontpage":false,"publishedAt":"2026-12-15T13:57:31.000Z","sourceId":"c411bbae39d78490feca9703"},"nativeReading":null},{"kind":"global","key":"article:9e4f2962adcae1e3b761e5b6","category":"06000000","card":{"id":"9e4f2962adcae1e3b761e5b6","date":"2026-12-15T13:51:24.000Z","kind":"publication","title":"Nandyal earns national recognition for efficient water usage, conservation","topic":"environment","version":null,"boundary":"Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.","deadline":null,"identity":"https://www.thehindu.com/news/national/andhra-pradesh/nandyal-earns-national-recognition-for-efficient-water-usage-conservation/article71818056.ece","dateLabel":"Published","publisher":"The Hindu","sourceIds":["news-environment"],"sourceUrl":"https://www.thehindu.com/news/national/andhra-pradesh/nandyal-earns-national-recognition-for-efficient-water-usage-conservation/article71818056.ece","observedAt":"2026-12-15T14:12:40.556Z","attribution":"Source: The Hindu. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.","contentHash":"db556ff1312a8d46340141df3d71aa6f12e05e3b6b6bfa4fe6d80f7961f571ca","sourceState":"verified","articleSubject":{"basis":"publisher-jsonld","keywords":["andhra pradesh water conservation","nandyal water conservation awards Union Ministry of Jal Shakti"],"sections":["Andhra Pradesh"],"articleUrl":"https://www.thehindu.com/news/national/andhra-pradesh/nandyal-earns-national-recognition-for-efficient-water-usage-conservation/article71818056.ece"}},"nf":{"version":"dlkt-nf-1","development":1,"essential":false,"localReference":false,"relevance":0,"discovered":true,"headline":0,"frontpage":false,"publishedAt":"2026-12-15T13:51:24.000Z","sourceId":"9e4f2962adcae1e3b761e5b6"},"nativeReading":null},{"kind":"global","key":"article:c8c4aa8917feb10821569aab","category":"05000000","card":{"id":"c8c4aa8917feb10821569aab","date":"2026-12-15T11:58:08.000Z","kind":"publication","title":"Un student militar din Sibiu, suspectat că a ucis o tânără de 21 de ani și a tâlhărit-o. Ce au descoperit anchetatorii","topic":"work-education","version":null,"boundary":"Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.","deadline":null,"identity":"https://stirileprotv.ro/stiri/actualitate/un-student-militar-suspectat-ca-a-ucis-o-tanara-de-21-de-ani-si-a-talharit-o-ce-au-descoperit-anchetatorii.html","dateLabel":"Published","publisher":"Știrile ProTV","sourceIds":["news-education"],"sourceUrl":"https://stirileprotv.ro/stiri/actualitate/un-student-militar-suspectat-ca-a-ucis-o-tanara-de-21-de-ani-si-a-talharit-o-ce-au-descoperit-anchetatorii.html","observedAt":"2026-12-15T14:42:38.791Z","attribution":"Source: Știrile ProTV. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.","contentHash":"3f6bdfd0c5c92e0af6f867cbdf43549fcaba4b99a2dc57a94d547a483f2073ca","sourceState":"verified","articleSubject":{"basis":"publisher-jsonld","keywords":[],"sections":["Știri Actuale"],"articleUrl":"https://stirileprotv.ro/stiri/actualitate/un-student-militar-suspectat-ca-a-ucis-o-tanara-de-21-de-ani-si-a-talharit-o-ce-au-descoperit-anchetatorii.html"}},"nf":{"version":"dlkt-nf-1","development":1,"essential":false,"localReference":false,"relevance":0,"discovered":true,"headline":0,"frontpage":false,"publishedAt":"2026-12-15T11:58:08.000Z","sourceId":"c8c4aa8917feb10821569aab"},"nativeReading":{"locale":"ro","sourceId":"c8c4aa8917feb10821569aab","revision":"3f6bdfd0c5c92e0af6f867cbdf43549fcaba4b99a2dc57a94d547a483f2073ca","field":"title"}},{"kind":"global","key":"article:fd3fcb24082c5c540bcdcb09","category":"01000000","card":{"id":"fd3fcb24082c5c540bcdcb09","date":"2026-12-15T10:04:30.000Z","kind":"publication","title":"Soul legend Dionne Warwick announces retirement at 86 years old: ‘My feet are getting a little tired’","topic":"money","version":null,"boundary":"Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.","deadline":null,"identity":"https://www.euronews.com/2026/12/15/soul-legend-dionne-warwick-announces-retirement-at-86-years-old-my-feet-are-getting-a-litt","dateLabel":"Published","publisher":"Euronews","sourceIds":["news-money"],"sourceUrl":"https://www.euronews.com/2026/12/15/soul-legend-dionne-warwick-announces-retirement-at-86-years-old-my-feet-are-getting-a-litt","observedAt":"2026-12-15T14:54:39.671Z","attribution":"Source: Euronews. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.","contentHash":"50071df0b164824f19d0a651478f124bc1cd65fae994b46162b8f9ef0d31bef0","sourceState":"verified","articleSubject":{"basis":"publisher-jsonld","keywords":["Celebrity News","Music","Pop music","Retirement","Soul music"],"sections":["Culture news"],"articleUrl":"https://www.euronews.com/2026/12/15/soul-legend-dionne-warwick-announces-retirement-at-86-years-old-my-feet-are-getting-a-litt"}},"nf":{"version":"dlkt-nf-1","development":1,"essential":false,"localReference":false,"relevance":0,"discovered":true,"headline":0,"frontpage":false,"publishedAt":"2026-12-15T10:04:30.000Z","sourceId":"fd3fcb24082c5c540bcdcb09"},"nativeReading":null},{"kind":"global","key":"article:9c7ab613122bf40d8a990c08","category":"07000000","card":{"id":"9c7ab613122bf40d8a990c08","date":"2026-12-15T13:00:00.000Z","kind":"publication","title":"Brain recordings captured in the 'twilight' between life and death are revealing more about what happens when we die","topic":"health","version":null,"boundary":"Original publisher headline and publication metadata checked. Discovery uses GDELT and reviewed publisher news indexes; not independent corroboration of the reported facts.","deadline":null,"identity":"https://www.livescience.com/health/neuroscience/brain-recordings-captured-in-the-twilight-between-life-and-death-are-revealing-more-about-what-happens-when-we-die","dateLabel":"Published","publisher":"Live Science","sourceIds":["news-health"],"sourceUrl":"https://www.livescience.com/health/neuroscience/brain-recordings-captured-in-the-twilight-between-life-and-death-are-revealing-more-about-what-happens-when-we-die","observedAt":"2026-12-15T14:52:49.804Z","attribution":"Source: Live Science. News discovery: GDELT (https://www.gdeltproject.org/) and public publisher indexes. No article body or images republished.","contentHash":"d551f22af8bd7a090f42e36288da794d61e7fc4f74667a7988924582ed77d441","sourceState":"verified","articleSubject":{"basis":"publisher-jsonld","keywords":[],"sections":["Neuroscience"],"articleUrl":"https://www.livescience.com/health/neuroscience/brain-recordings-captured-in-the-twilight-between-life-and-death-are-revealing-more-about-what-happens-when-we-die"}},"nf":{"version":"dlkt-nf-1","development":1,"essential":false,"localReference":false,"relevance":0,"discovered":false,"headline":0,"frontpage":false,"publishedAt":"2026-12-15T13:00:00.000Z","sourceId":"9c7ab613122bf40d8a990c08"},"nativeReading":null}],"total":12,"articleTotal":12,"filteredTotal":12,"counts":{"10000000":1,"11000000":1,"12000000":0,"13000000":1,"14000000":0,"15000000":1,"16000000":0,"17000000":0,"other":1,"01000000":1,"02000000":1,"03000000":1,"04000000":1,"05000000":1,"06000000":1,"07000000":1,"08000000":0,"09000000":0},"nextCursor":null};
 const story={"url":"https://www.space.com/astronomy/black-holes/astronomers-discover-2-supermassive-black-holes-are-locked-in-a-record-breaking-cosmic-embrace","evidenceSha256":"e7b44053854250dce2ed148a153f8dfac487a459f7293157d866cac67125c9ec","evidence":[{"url":"https://www.space.com/astronomy/black-holes/astronomers-discover-2-supermassive-black-holes-are-locked-in-a-record-breaking-cosmic-embrace","note":"Exact DLKT original, checked in public finite edition 14927/14295 on 15 December 2026; no publisher excerpt reproduced."},{"url":"https://chandra.cfa.harvard.edu/press/26_releases/press_120926.html","note":"9 December 2026 release confirms the projected separation and cosmic age; reports Chandra and MUSE analyses."},{"url":"https://www.nasa.gov/image-article/close-black-hole-pair-confirmed-by-chandra/","note":"NASA, 11 December 2026, corroborates the observations and approximate separation from the same research."},{"url":"https://iopscience.iop.org/article/10.3847/1538-4357/aeaed4","note":"9 December 2026 research article: projected separation 175 parsecs; exact astronomical system confirmed."}],"readings":[{"locale":"ro","title":"Astronomii confirmă o pereche neobișnuit de apropiată de găuri negre supermasive","summary":"Observațiile în raze X ale telescopului Chandra și măsurătorile optice ale instrumentului MUSE indică o distanță proiectată de aproximativ 570 de ani-lumină între cele două obiecte. Le vedem așa cum erau când Universul avea aproximativ două miliarde de ani."},{"locale":"en","title":"Astronomers confirm an unusually close pair of supermassive black holes","summary":"X-ray observations from Chandra and optical measurements from MUSE indicate a projected separation of about 570 light-years between the two objects. We see them as they were when the universe was approximately two billion years old."},{"locale":"fr","title":"Des astronomes confirment l’existence de deux trous noirs supermassifs exceptionnellement proches","summary":"Les observations en rayons X de Chandra et les mesures optiques de MUSE indiquent une séparation projetée d’environ 570 années-lumière entre les deux objets. Nous les observons tels qu’ils étaient lorsque l’Univers avait environ deux milliards d’années."},{"locale":"de","title":"Astronomen bestätigen ein ungewöhnlich enges Paar supermassereicher Schwarzer Löcher","summary":"Röntgenbeobachtungen mit Chandra und optische Messungen mit MUSE weisen auf einen projizierten Abstand von etwa 570 Lichtjahren hin. Wir sehen die beiden Objekte so, wie sie waren, als das Universum ungefähr zwei Milliarden Jahre alt war."},{"locale":"es","title":"Los astrónomos comprueban que dos agujeros negros supermasivos están extraordinariamente cerca el uno del otro","summary":"Gracias a los datos del telescopio espacial Chandra, que capta rayos X, y a las mediciones ópticas obtenidas con el instrumento MUSE, los investigadores calculan que hay unos 570 años luz entre ambos objetos en el plano del cielo. Los vemos tal y como eran cuando el universo apenas tenía unos dos mil millones de años."},{"locale":"it","title":"Gli astronomi confermano una coppia di buchi neri supermassicci insolitamente vicini","summary":"Le osservazioni a raggi X di Chandra e le misurazioni ottiche di MUSE indicano una separazione proiettata di circa 570 anni luce. Vediamo i due oggetti com’erano quando l’universo aveva circa due miliardi di anni."},{"locale":"pt","title":"Astrônomos confirmam a existência de dois buracos negros supermassivos excepcionalmente próximos","summary":"Observações de raios X do Chandra e medições ópticas do MUSE indicam uma separação projetada de cerca de 570 anos-luz. Vemos os dois objetos como eram quando o Universo tinha aproximadamente dois bilhões de anos."},{"locale":"nl","title":"Astronomen bevestigen een uitzonderlijk dicht paar superzware zwarte gaten","summary":"Röntgenwaarnemingen met Chandra en optische metingen met MUSE wijzen op een geprojecteerde afstand van ongeveer 570 lichtjaar. We zien de twee objecten zoals ze waren toen het heelal ongeveer twee miljard jaar oud was."},{"locale":"pl","title":"Astronomowie potwierdzili istnienie wyjątkowo bliskiej pary supermasywnych czarnych dziur","summary":"Obserwacje rentgenowskie teleskopu Chandra i pomiary optyczne instrumentu MUSE wskazują na rzutowaną odległość około 570 lat świetlnych. Widzimy oba obiekty takimi, jakimi były, gdy Wszechświat miał około dwóch miliardów lat."},{"locale":"ru","title":"Астрономы подтвердили существование необычайно тесной пары сверхмассивных чёрных дыр","summary":"Рентгеновские наблюдения обсерватории Chandra и оптические измерения прибора MUSE указывают на расстояние в проекции около 570 световых лет. Мы видим оба объекта такими, какими они были, когда возраст Вселенной составлял около двух миллиардов лет."},{"locale":"uk","title":"Астрономи підтвердили існування надзвичайно близької пари надмасивних чорних дір","summary":"Рентгенівські спостереження обсерваторії Chandra та оптичні вимірювання приладу MUSE вказують на відстань у проєкції близько 570 світлових років. Ми бачимо обидва об’єкти такими, якими вони були, коли Всесвіту було близько двох мільярдів років."},{"locale":"tr","title":"Gök bilimciler birbirine olağanüstü yakın iki süper kütleli kara deliği doğruladı","summary":"Chandra'nın X ışını gözlemleri ve MUSE cihazının optik ölçümleri, iki cisim arasında yaklaşık 570 ışık yılı izdüşümsel ayrım olduğunu gösteriyor. Bu cisimleri evren yaklaşık iki milyar yaşındayken bulundukları hâlleriyle görüyoruz."},{"locale":"ar","title":"علماء الفلك يؤكدون وجود زوج من الثقوب السوداء فائقة الكتلة متقارب بشكل استثنائي","summary":"تشير أرصاد مرصد تشاندرا بالأشعة السينية والقياسات الضوئية بأداة ميوز إلى أن المسافة المسقطة بين الجرمين تبلغ نحو 570 سنة ضوئية. ونراهما كما كانا عندما بلغ عمر الكون نحو ملياري سنة."},{"locale":"he","title":"אסטרונומים אישרו את קיומם של שני חורים שחורים על־מסיביים הקרובים זה לזה באופן יוצא דופן","summary":"תצפיות בקרני רנטגן של צ'נדרה ומדידות אופטיות של מכשיר MUSE מצביעות על מרחק מוקרן של כ־570 שנות אור בין שני העצמים. אנו רואים אותם כפי שהיו כשהיקום היה בן כשני מיליארד שנה."},{"locale":"fa","title":"اخترشناسان وجود دو سیاه‌چاله کلان‌جرم را در فاصله‌ای به‌طور استثنایی نزدیک تأیید کردند","summary":"رصدهای پرتو ایکس چاندرا و اندازه‌گیری‌های نوری ابزار MUSE نشان می‌دهند که فاصله تصویرشده میان دو جرم حدود ۵۷۰ سال نوری است. ما آن‌ها را در وضعیتی می‌بینیم که جهان تقریباً دو میلیارد سال عمر داشت."},{"locale":"hi","title":"खगोलविदों ने एक-दूसरे के बेहद करीब स्थित दो अतिविशाल ब्लैक होल की पुष्टि की","summary":"चंद्रा की एक्स-रे और म्यूज़ उपकरण की प्रकाशीय माप से दोनों पिंडों के बीच प्रक्षेपित दूरी लगभग 570 प्रकाश वर्ष होने का संकेत मिलता है। हम इन्हें उस समय की अवस्था में देख रहे हैं जब ब्रह्मांड की आयु लगभग दो अरब वर्ष थी।"},{"locale":"bn","title":"জ্যোতির্বিজ্ঞানীরা অত্যন্ত কাছাকাছি অবস্থান করা দুটি অতিভারী কৃষ্ণগহ্বরের অস্তিত্ব নিশ্চিত করেছেন","summary":"চন্দ্রার এক্স-রে পর্যবেক্ষণ এবং মিউজ যন্ত্রের আলোকীয় পরিমাপ অনুযায়ী, দুটি বস্তুর অভিক্ষিপ্ত দূরত্ব প্রায় ৫৭০ আলোকবর্ষ। মহাবিশ্বের বয়স যখন প্রায় দুইশ কোটি বছর ছিল, তখনকার অবস্থায় আমরা এগুলিকে দেখছি।"},{"locale":"ta","title":"மிக நெருக்கமாக அமைந்துள்ள இரண்டு பெருநிறைக் கருந்துளைகளை வானியலாளர்கள் உறுதிப்படுத்தினர்","summary":"சந்திரா தொலைநோக்கியின் எக்ஸ் கதிர் கண்காணிப்புகளும் மியூஸ் கருவியின் ஒளியியல் அளவீடுகளும் இரு பொருள்களின் தோற்ற இடைவெளி சுமார் 570 ஒளியாண்டுகள் என்பதைக் காட்டுகின்றன. பிரபஞ்சம் சுமார் இருநூறு கோடி ஆண்டுகள் வயதாக இருந்தபோதைய நிலையில் அவற்றைப் பார்க்கிறோம்."},{"locale":"te","title":"అసాధారణంగా దగ్గరగా ఉన్న రెండు అతి భారీ కృష్ణబిలాల ఉనికిని ఖగోళ శాస్త్రవేత్తలు నిర్ధారించారు","summary":"చంద్రా ఎక్స్‌రే పరిశీలనలు, మ్యూస్ పరికరం చేసిన కాంతి కొలతలు రెండు వస్తువుల ప్రక్షేపిత దూరం దాదాపు 570 కాంతి సంవత్సరాలని సూచిస్తున్నాయి. విశ్వం వయస్సు సుమారు రెండు వందల కోట్ల సంవత్సరాలు ఉన్నప్పటి రూపంలో వాటిని చూస్తున్నాం."},{"locale":"ur","title":"ماہرین فلکیات نے غیر معمولی طور پر قریب دو انتہائی بڑے بلیک ہولز کی موجودگی کی تصدیق کی","summary":"چندرا کے ایکس رے مشاہدات اور میوز آلے کی نوری پیمائشوں سے معلوم ہوتا ہے کہ دونوں اجسام کے درمیان تصویری سطح پر فاصلہ تقریباً 570 نوری سال ہے۔ ہم انہیں اس حالت میں دیکھ رہے ہیں جب کائنات کی عمر تقریباً دو ارب سال تھی۔"},{"locale":"id","title":"Para astronom mengonfirmasi dua lubang hitam supermasif yang letaknya luar biasa berdekatan","summary":"Pengamatan sinar-X oleh Chandra dan pengukuran optik dengan MUSE menunjukkan jarak proyeksi sekitar 570 tahun cahaya. Kedua objek itu terlihat sebagaimana keadaannya ketika alam semesta berusia sekitar dua miliar tahun.","alternatives":[{"title":"Peneliti memastikan keberadaan sepasang lubang hitam supermasif yang berjarak sangat dekat.","summary":"Hasil pengamatan sinar-X dengan teleskop Chandra dan pengukuran optik menggunakan instrumen MUSE memperlihatkan bahwa jarak kedua lubang hitam pada bidang langit sekitar 570 tahun cahaya. Keduanya tampak sebagaimana keadaannya ketika alam semesta baru berusia sekitar dua miliar tahun."},{"title":"Ilmuwan mengungkap pasangan lubang hitam bermassa sangat besar yang berdekatan.","summary":"Pengamatan sinar-X Chandra dan pengukuran optik dengan MUSE menunjukkan pemisahan sekitar 570 tahun cahaya sebagaimana terlihat pada bidang langit. Para peneliti melihat kedua benda langit tersebut pada masa ketika usia alam semesta baru mencapai kira-kira dua miliar tahun."},{"title":"Para astronom menemukan sepasang lubang hitam raksasa yang letaknya sangat berdekatan.","summary":"Berdasarkan hasil pengamatan sinar-X menggunakan Chandra serta pengukuran optik dengan MUSE, jarak kedua lubang hitam jika diproyeksikan pada bidang langit diperkirakan sekitar 570 tahun cahaya. Keduanya terlihat sebagaimana saat alam semesta berusia kurang lebih dua miliar tahun."}]},{"locale":"ms","title":"Ahli astronomi mengesahkan kewujudan sepasang lohong hitam supermasif yang luar biasa rapat","summary":"Pemerhatian sinar-X oleh Chandra dan pengukuran optik menggunakan MUSE menunjukkan jarak unjuran kira-kira 570 tahun cahaya. Kita melihat kedua-dua objek itu sebagaimana keadaannya ketika alam semesta berusia sekitar dua bilion tahun.","alternatives":[{"title":"Penyelidik mengesahkan sepasang lohong hitam berjisim amat besar yang terletak berdekatan.","summary":"Cerapan sinar-X oleh teleskop Chandra serta ukuran optik dengan alat MUSE menunjukkan jarak unjuran antara kedua-dua lohong hitam pada satah langit ialah kira-kira 570 tahun cahaya. Kedua-duanya kelihatan sebagaimana keadaannya sewaktu alam semesta berusia sekitar dua bilion tahun."},{"title":"Ahli astronomi mengesahkan penemuan dua lohong hitam supermasif yang teramat rapat.","summary":"Hasil cerapan sinar-X Chandra dan pengukuran optik menerusi instrumen MUSE mendapati kedua-dua lohong hitam terpisah kira-kira 570 tahun cahaya menurut unjuran pada satah langit. Kita menyaksikan keadaannya ketika usia alam semesta baru mencecah kira-kira dua bilion tahun."},{"title":"Ahli sains menemui sepasang lohong hitam berjisim amat besar yang luar biasa rapat.","summary":"Berdasarkan cerapan sinar-X dengan Chandra dan ukuran optik menggunakan MUSE, jarak unjuran pada satah langit bagi pasangan lohong hitam itu dianggarkan sekitar 570 tahun cahaya. Cerapan tersebut memperlihatkan keadaan kedua-duanya sewaktu alam semesta berusia kira-kira dua bilion tahun."}]},{"locale":"fil","title":"Kinumpirma ng mga astronomo ang dalawang napakalaking black hole na pambihirang magkalapit","summary":"Batay sa mga obserbasyon ng Chandra sa sinag-X at sa mga optikal na sukat ng MUSE, tinatayang 570 taong-liwanag ang pagitan ng dalawang bagay ayon sa kanilang nakikitang posisyon. Nakikita natin ang mga ito noong humigit-kumulang dalawang bilyong taon pa lamang ang uniberso."},{"locale":"sw","title":"Wanaastronomia wamethibitisha mashimo mawili meusi yenye uzito mkubwa sana yaliyo karibu isivyo kawaida","summary":"Uchunguzi wa miale ya eksirei kwa Chandra na vipimo vya mwanga kwa MUSE vinaonyesha umbali unaokadiriwa kwenye taswira wa takriban miaka 570 ya mwanga. Tunayaona mashimo hayo kama yalivyokuwa wakati ulimwengu ulikuwa na umri wa karibu miaka bilioni mbili.","alternatives":[{"title":"Watafiti wa anga wathibitisha uwepo wa mashimo meusi mawili yenye masi kubwa mno yaliyo karibu sana.","summary":"Uchunguzi wa mionzi ya eksirei kwa darubini ya Chandra pamoja na vipimo vya mwanga kwa kifaa cha MUSE unaonyesha kuwa mashimo hayo yana umbali wa takriban miaka 570 ya mwanga kwa jinsi yanavyoonekana angani. Tunayaona kama yalivyokuwa wakati ulimwengu ulikuwa na umri wa karibu miaka bilioni mbili."},{"title":"Wanasayansi wamegundua mashimo mawili meusi yenye uzito mkubwa mno yaliyo karibu isivyo kawaida.","summary":"Kwa kutumia uchunguzi wa mionzi ya eksirei wa Chandra na vipimo vya mwanga kutoka MUSE, watafiti walibaini kuwa umbali unaoonekana baina ya mashimo hayo angani ni takriban miaka 570 ya mwanga. Mashimo hayo yanaonekana kama yalivyokuwa wakati ulimwengu ulikuwa na umri wa takriban miaka bilioni mbili."},{"title":"Wanaastronomia wamethibitisha kwamba mashimo mawili meusi yenye masi kubwa mno yako karibu kupita kiasi.","summary":"Matokeo ya uchunguzi wa mionzi ya eksirei wa Chandra na vipimo vya mwanga vya MUSE yanaonyesha kuwa nafasi za mashimo hayo kama zinavyoonekana angani zimetengana kwa takriban miaka 570 ya mwanga. Tunayaona katika kipindi ambacho ulimwengu ulikuwa na umri wa karibu miaka bilioni mbili."}]},{"locale":"vi","title":"Các nhà thiên văn xác nhận một cặp hố đen siêu khối lượng ở rất gần nhau","summary":"Quan sát tia X bằng Chandra và phép đo quang học của MUSE cho thấy khoảng cách chiếu giữa hai thiên thể vào khoảng 570 năm ánh sáng. Chúng ta đang nhìn thấy chúng ở trạng thái khi vũ trụ mới khoảng hai tỷ năm tuổi."},{"locale":"th","title":"นักดาราศาสตร์ยืนยันการมีอยู่ของหลุมดำมวลยิ่งยวดสองแห่งที่อยู่ใกล้กันอย่างผิดปกติ","summary":"การสังเกตด้วยรังสีเอกซ์ของจันทราและการวัดแสงด้วยเครื่องมือมิวส์บ่งชี้ว่าระยะห่างที่ฉายบนท้องฟ้าระหว่างวัตถุทั้งสองอยู่ที่ประมาณ 570 ปีแสง เรามองเห็นวัตถุเหล่านี้ในสภาพที่เอกภพมีอายุประมาณสองพันล้านปี"},{"locale":"ja","title":"天文学者が異例の近さにある二つの超大質量ブラックホールの存在を確認","summary":"チャンドラによるX線観測とMUSEによる光学測定から、二つの天体の投影距離は約570光年と推定された。私たちが見ているのは、宇宙の年齢が約20億年だったころの姿である。"},{"locale":"ko","title":"천문학자들이 이례적으로 가까운 두 초대질량 블랙홀의 존재를 확인했다","summary":"찬드라의 엑스선 관측과 MUSE의 광학 측정에 따르면 두 천체의 투영 거리는 약 570광년이다. 우리는 우주의 나이가 약 20억 년이었을 당시의 모습을 보고 있다."},{"locale":"zh-Hans","title":"天文学家确认一对距离异常接近的超大质量黑洞","summary":"钱德拉太空望远镜的伦琴射线观测和多单元光谱探测仪的光学测量表明，两颗黑洞在天空平面上的投影间距约为570光年。我们看到的是宇宙年龄只有约二十亿年时它们的样子。"},{"locale":"zh-Hant","title":"天文學家確認一對距離異常接近的超大質量黑洞","summary":"錢德拉太空望遠鏡的倫琴射線觀測和多單元光譜探測儀的光學測量顯示，兩顆黑洞在天空平面上的投影間距約為570光年。我們看到的是宇宙年齡只有約二十億年時它們的樣子。"}]};
 const outcome=await preflightMultilingualCandidates([page],[story]);
 assert.deepEqual(outcome.findings.map(row=>row.locale).sort(),LOCALES.map(row=>row.code).sort());
 assert.equal(outcome.complete,outcome.findings.every(row=>row.selected!==null));
 if(outcome.complete){
  const catalogs=await buildMultilingualCatalogs([page],outcome.stories,locale=>({version:1,locale,rows:[]}));
  assert.equal(Object.keys(catalogs).length,30);
  for(const finding of outcome.findings){
   const variant=story.readings.find(row=>row.locale===finding.locale);
   const pair=[{title:variant.title,summary:variant.summary},...(variant.alternatives??[])][finding.selected];
   assert.equal(catalogs[finding.locale].rows[0].title,pair.title);
   assert.equal(catalogs[finding.locale].rows[0].summary,pair.summary);
  }
 }else assert.equal(outcome.stories,null);
 console.log('DLKT_EDITORIAL_PREFLIGHT_RESULT '+JSON.stringify({complete:outcome.complete,findings:outcome.findings}));
});
