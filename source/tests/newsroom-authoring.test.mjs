import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';
import {bindReviewedReadings, buildReviewedCatalog, buildMultilingualCatalogs, pendingFrenchOriginals, pendingReviewedReadings, pendingMultilingualReadings} from '../../scripts/prepare-reviewed-readings.mjs';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {findCity} from '../.build/src/local/cities.js';
import {normalizeNewsEditionContext,newsEditionPageQuery} from '../.build/src/iceo/news-edition-context.js';
import {prepareReviewedEventBriefs, reviewedEventBrief, reviewedEvidenceDigest} from '../.build/src/iceo/reviewed-event-briefs.js';
import {prepareNewsroomCatalog, withPreparedEditorialReadings} from '../.build/src/iceo/newsroom-preparation.js';
import {extract} from '../.build/src/iceo/extract.js';
import {DAILY_FEEDS} from '../.build/src/iceo/daily-feeds.js';
import {CorpusMemoryStore, article, epoch, NOW, hash} from './fixtures/news-corpus.mjs';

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

test('complete source receipts preserve the digest, but paginated membership cannot deliver reviewed copy',async t=>{
 const cards=Array.from({length:27},(_,index)=>{
  const card={...article(index+1000),title:'COP31: New draft deal aims to avert collapse of talks at climate summit'};
  return {...card,contentHash:hash(cardContent(card))};
 });
 const service=new NewsPageService(new CorpusMemoryStore([epoch(cards)]),key,()=>NOW);
 const city=findCity('683506');
 const context=normalizeNewsEditionContext({language:'de',cityId:city.id,city,countryCode:city.countryCode,cityConfirmed:true,
  geographicHome:true,filter:'all',period:'recent',sourceScope:'all',selection:'browse',pageLease:true,positionLease:true});
 const request=newsEditionPageQuery(context,null).toString(),query=parseNewsPageRequest('/api/news-page?'+request),pages=[];
 let cursor=null;
 do{
  const page=await service.read({...query,cursor}),record={cursor,receivedAt:NOW,page,sources:[]};
  for(const item of page.items){
   if(!item.story?.nextSourcesCursor)continue;
   const group={itemKey:item.key,pages:[]};let next=item.story.nextSourcesCursor;
   do{const sourcePage=await service.readSources(next);group.pages.push({cursor:next,receivedAt:NOW,page:sourcePage});next=sourcePage.nextCursor;}while(next);
   record.sources.push(group);
  }
  pages.push(record);cursor=page.nextCursor;
 }while(cursor);
 const item=pages[0].page.items[0];
 assert.equal(item.story.basis,'shared-event');
 assert.equal(item.story.sourceTotal,27);
 assert.ok(item.story.nextSourcesCursor);
 const capture={version:'dlkt-reading-edition-capture-1',release:{gitCommitSha:'a'.repeat(40),manifestSha256:'b'.repeat(64)},request,city,pages};
 const sources=[item,...item.story.related,...pages[0].sources[0].pages.flatMap(receipt=>receipt.page.sources)];
 assert.equal(sources.length,item.story.sourceTotal);
 const digest=await reviewedEvidenceDigest(sources),draft={...review(item,'de'),evidenceSha256:digest,
  evidence:sources.map(source=>({url:source.card.sourceUrl,note:'Reviewed source fixture.'}))};
 const empty=locale=>({version:1,locale,rows:[]});
 const catalog=await buildReviewedCatalog(capture,[draft]);
 await t.test('both authoring paths bind complete evidence but the initial card cannot deliver it',async()=>{
  const catalogs=await buildMultilingualCatalogs(capture,[{url:draft.url,evidenceSha256:digest,evidence:draft.evidence,
   readings:[{locale:'de',title:draft.title,summary:draft.summary}]}],empty);
  assert.deepEqual(catalogs.de,catalog);
  assert.equal(catalog.rows.length,1);
  assert.equal(catalog.rows[0].evidenceSha256,digest);
  assert.deepEqual(catalog.rows[0].evidence,draft.evidence);
  assert.equal((await prepareNewsroomCatalog(catalog)).rows.length,1);
  const delivered=await withPreparedEditorialReadings(pages[0].page,catalog,()=>NOW);
  assert.equal(delivered.items[0].editorialReading,null);
  await prepareReviewedEventBriefs([item],'de',300,catalog);
  assert.equal(reviewedEventBrief(item,'de',NOW),null);
 });
 await t.test('single- and all-locale queues distinguish delivery limitations from missing source receipts',async()=>{
  const row=(await pendingReviewedReadings(capture,catalog)).find(entry=>entry.key===item.story.key);
  assert.equal(row.evidenceSha256,digest);
  assert.equal(row.sourceTotal,27);
  assert.equal(row.reason,'delivery-membership-not-inline');
  const queue=await pendingMultilingualReadings(capture,locale=>locale==='de'?catalog:empty(locale));
  const work=queue.pending.find(entry=>entry.key===item.story.key);
  assert.equal(work.evidenceSha256,digest);
  assert.equal(work.sourceTotal,27);
  assert.equal(work.reason,'delivery-membership-not-inline');
  assert.deepEqual(work.missingLocales,LOCALES.map(locale=>locale.code));
  assert.equal(queue.requiredPairs,30);
  assert.equal(queue.missingPairs,30);
 });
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
