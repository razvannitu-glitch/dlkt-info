import {createHash} from 'node:crypto';
import {readFileSync,statSync,writeFileSync,openSync,closeSync,fsyncSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareReviewedEventBriefs,reviewedEventBrief,reviewedEvidenceDigest} from '../source/.build/src/iceo/reviewed-event-briefs.js';
import {newsOriginalLanguage,eventReadingOriginal,validNewsPage,newsSourceEvidenceEpoch,newsTranslationContext} from '../source/.build/src/iceo/news-page-contracts.js';
import {normalizeEditorialTranslationSource} from '../source/.build/src/iceo/editorial-translation.js';
import {prepareReadingLanguage} from '../source/.build/src/iceo/reading-language-preparation.js';
import {validPreparedTranslationReading,editorialInstant,editorialErrorCode} from '../source/.build/src/iceo/editorial-translation-contracts.js';
import {createEditorialTranslationService} from '../source/.build/src/iceo/editorial-translation-service.js';
import {isWithdrawnNewsUrl} from '../source/.build/src/iceo/news-sources.js';
import {prepareNativeOriginalFields} from '../source/.build/src/iceo/news-original-language.js';
import {confirmsExpandedFieldLanguage} from '../source/.build/src/iceo/field-language-expanded.js';
import {confirmsPublisherFieldLanguage} from '../source/.build/src/iceo/field-language.js';
import {prepareNewsroomCatalog} from '../source/.build/src/iceo/newsroom-preparation.js';

import {findCity} from '../source/.build/src/local/cities.js';
import {LOCALES,localeFromPreference} from '../source/.build/src/i18n/locale.js';
import {NEWSROOM_MAX_BYTES,newsroomRevisionPayload,parseNewsroomReadings} from '../source/.build/src/iceo/newsroom-readings.js';
import {isReadingEditionCapture,validateReadingEditionCapture,READING_CAPTURE_MAX_PAGES,READING_CAPTURE_MAX_BYTES} from './reading-edition-capture.mjs';
import {checkedOwnEditorialDossier} from '../source/.build/src/iceo/own-editorial-pilot-contracts.js';

// The editor supplies the wording and evidence. This tool binds that review to
// the precise original fields in a captured edition. It never fetches or publishes.
function checkedText(value,limit) {
 if(typeof value!=='string'||value!==value.trim()||value.length===0||value.length>limit||/[\u0000-\u001f\u007f]/u.test(value))throw Error('Invalid editorial text');
 return value;
}
function httpsUrl(value) {
 const url=new URL(checkedText(value,3000));
 if(url.protocol!=='https:'||url.username||url.password||url.port)throw Error('Invalid evidence URL');
 return value;
}

export async function bindReviewedReadings(pages,drafts) {
 if(isReadingEditionCapture(pages))pages=validateReadingEditionCapture(pages).records.map(record=>record.page);
 if(!Array.isArray(pages)||!Array.isArray(drafts)||!pages.length||!drafts.length)throw Error('Expected edition pages and reviewed copy');
 const originals=new Map(),output=[],seen=new Set();
 for(const page of pages){
  if(!Array.isArray(page?.items)||page.language!=='fr'||!page.epoch)throw Error('Expected a captured French edition');
  for(const item of page.items){
   if(item.story||isWithdrawnNewsUrl(item.card.sourceUrl))continue;
   const key=item.kind==='local'?'local:'+item.card.id:'article:'+item.card.id;
   if((item.kind!=='local'&&item.kind!=='global')||item.key!==key)throw Error('Invalid original identity');
   const url=httpsUrl(item.card.sourceUrl),digest=await reviewedEvidenceDigest([item]),prior=originals.get(url);
   if(prior&&(prior.key!==key||prior.evidenceSha256!==digest))throw Error('Conflicting source revisions: '+url);
   originals.set(url,{key,url,evidenceSha256:digest});
  }
 }
 for(const draft of drafts){
  const url=httpsUrl(draft.url),source=originals.get(url);
  if(!source||seen.has(url))throw Error('Missing or repeated singleton: '+url);
  seen.add(url);
  const title=checkedText(draft.title,300),summary=checkedText(draft.summary,1000);
  if(title===summary||!Array.isArray(draft.evidence)||!draft.evidence.length)throw Error('Missing distinct summary or evidence: '+url);
  const evidence=draft.evidence.map(entry=>({url:httpsUrl(entry.url),note:checkedText(entry.note,400)}));
  const links=new Set(evidence.map(entry=>entry.url));
  if(!links.has(url)||links.size!==evidence.length)throw Error('Source evidence is missing or duplicated: '+url);
  const revision='fr-'+createHash('sha256').update(JSON.stringify({key:source.key,digest:source.evidenceSha256,title,summary,evidence})).digest('hex').slice(0,24);
  output.push({...source,revision,title,summary,evidence});
 }
 return output.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
}

export async function pendingFrenchOriginals(pages) {
 if(isReadingEditionCapture(pages)){
  const capture=validateReadingEditionCapture(pages);
  if(capture.header.language!=='fr')throw Error('Expected a dated French edition');
  return pendingReviewedReadings(pages);
 }
 const records=pages.map(page=>({page,receivedAt:Date.parse(page.startedAt)}));
 const result=new Map();
 for(const {page,receivedAt:now} of records){
  if(!Number.isFinite(now)||!Array.isArray(page.items)||page.language!=='fr')throw Error('Expected a dated French edition');
  await prepareReviewedEventBriefs(page.items,'fr');
  for(const item of page.items){
   if(item.story||isWithdrawnNewsUrl(item.card.sourceUrl)||await confirmedBrief(item,'fr',now))continue;
   const source=item.kind==='local'?item.card.news:item.card;
   const language=newsOriginalLanguage(item);
   if((await prepareNativeOriginalFields(item,'fr')).length===2)continue;
   const digest=await reviewedEvidenceDigest([item]);
   result.set(digest,{url:item.card.sourceUrl,publisher:item.card.publisher,sourceLanguage:language,
    originalHasSummary:Boolean(source?.summary),evidenceSha256:digest});
  }
 }
 return [...result.values()];
}

const maxPages = READING_CAPTURE_MAX_PAGES;
const maxCatalogRows = 2048;
const maxCaptureBytes = READING_CAPTURE_MAX_BYTES;
const sha256 = value => createHash('sha256').update(value).digest('hex');
const rowRevision = (row, locale) => locale + '-' + sha256(newsroomRevisionPayload(row)).slice(0, 24);

function checkedCatalog(value, locale) {
 const catalog = parseNewsroomReadings(value, locale);
 if (!catalog || Buffer.byteLength(JSON.stringify(catalog)) > NEWSROOM_MAX_BYTES) throw Error('Invalid or oversized newsroom catalog');
 const urls = new Set();
 for (const row of catalog.rows) {
  if (row.revision !== rowRevision(row, locale) || urls.has(row.url)) throw Error('Invalid catalog revision or repeated canonical URL');
  urls.add(row.url);
 }
 return catalog;
}

async function captureIndex(capture) {
 const verified=isReadingEditionCapture(capture)?validateReadingEditionCapture(capture):null;
 const pages=verified?verified.records.map(record=>record.page):capture;
 if (!Array.isArray(pages) || !pages.length || pages.length > maxPages
  || Buffer.byteLength(JSON.stringify(capture))>maxCaptureBytes) throw Error('Expected bounded edition pages');
 const locale = localeFromPreference(pages[0]?.language);
 const byKey = new Map(), byUrl = new Map(), sourceRevisions = new Map(), occurrences = [], unavailable = [];
 for (const [pageIndex,page] of pages.entries()) {
  const receipt=verified?.records[pageIndex],now=receipt?.receivedAt??Date.parse(page?.startedAt);
  if(!verified&&page?.positionLease===true)throw Error('Page2 capture requires completed-response receipts');
  const city = verified?capture.city??undefined:page?.cityId ? findCity(page.cityId) ?? undefined : undefined;
  if (!locale || page?.language !== locale || !validNewsPage(page, now, city)) throw Error('Invalid edition capture or mixed reading languages');
  for (const [itemIndex,item] of page.items.entries()) {
   const key = item.story?.key ?? item.key;
   const sources = receipt?.completeSources[itemIndex]??[item, ...(item.story?.related ?? [])];
   for (const source of sources) {
    const url = source.card.sourceUrl, digest = await reviewedEvidenceDigest([source]);
    const previous = sourceRevisions.get(url);
    if (previous && previous !== digest) throw Error('Conflicting source revisions: ' + url);
    sourceRevisions.set(url, digest);
   }
   const complete = !item.story || (item.story.basis === 'shared-event' && (receipt!==undefined||item.story.nextSourcesCursor === null)
    && sources.length === item.story.sourceTotal);
   const withdrawn = sources.some(source => isWithdrawnNewsUrl(source.card.sourceUrl));
   const digest = complete && !withdrawn ? await reviewedEvidenceDigest(sources) : null;
   const prior = byKey.get(key);
   if (prior && (prior.digest !== digest || prior.sourceTotal !== (item.story?.sourceTotal ?? 1)))
    throw Error('Conflicting story membership: ' + key);
   const entry = {key, digest, sourceTotal: item.story?.sourceTotal ?? 1, sources, item,
    now:receipt?.sourceReceivedAt[itemIndex]??now, page, countryCode: page.countryCode, withdrawn};
   occurrences.push(entry);
   byKey.set(key, entry);
   for (const source of sources) {
    const url = source.card.sourceUrl;
    if (!byUrl.has(url)) byUrl.set(url, new Set());
    byUrl.get(url).add(key);
   }
  }
  if(verified)for(const entry of page.resolution?.entries??[]){
   if(entry.outcome!=='unavailable')continue;
   const key=entry.sources.length===1?entry.key:entry.storyKey;
   const missing={key,evidenceSha256:null,reason:'source-unavailable',position:entry.position,editionPosition:entry.editionPosition,
    sourceTotal:entry.sources.length,sourceIdentities:entry.sources,cause:entry.cause,
    primaryCategory:entry.primaryCategory,categories:entry.categories,scope:entry.scope};
   assertUnavailableKey(byKey,key);unavailable.push(missing);
   byKey.set(key,{key,digest:null,sourceTotal:entry.sources.length,unavailable:missing});
  }
 }
 return {locale, byKey, byUrl, occurrences, unavailable, pages, capture:verified?capture:null};
}
function assertUnavailableKey(byKey,key){if(byKey.has(key))throw Error('Conflicting unavailable story membership: '+key);}

/** One operator-written factual dossier for a separately authorized own-copy
 * pilot. Reuse the entire capture/source-chain validator and exact event index.
 * No NMT right, approval, model call, catalog or publication is created. */
export async function prepareOwnEditorialDossier(capture,review,{clock=Date.now}={}){
 if(!isReadingEditionCapture(capture)||!exactFields(review,['url','evidenceSha256','facts','evidence']))
  throw Error('Own editorial preparation requires a complete capture and reviewed factual dossier');
 const captureSha256=sha256(JSON.stringify(capture)),index=await captureIndex(capture);
 if(index.pages.some(page=>page.sourceScope!=='all'))throw Error('Own editorial preparation requires all sources');
 const entry=recordedSource(index,review.url);
 if(!entry.digest||entry.digest!==review.evidenceSha256||entry.withdrawn)
  throw Error('Own editorial preparation requires the exact complete source evidence');
 const dossier={version:'dlkt-own-editorial-dossier-1',key:entry.key,url:review.url,evidenceSha256:entry.digest,
  cityId:entry.page.cityId,basis:entry.item.story?.basis??'singleton',sources:entry.sources.map(source=>({kind:source.kind,card:source.card})),
  facts:review.facts,evidence:review.evidence,
  capture:{sha256:captureSha256,gitCommitSha:capture.release.gitCommitSha,manifestSha256:capture.release.manifestSha256,receivedAt:entry.now}};
 return checkedOwnEditorialDossier(dossier,clock());
}

function checkedDraft(draft) {
 if (!draft || typeof draft !== 'object' || Array.isArray(draft)
  || !['url','title','summary','evidence'].every(key => Object.hasOwn(draft, key))
  || Object.keys(draft).some(key => !['url','title','summary','evidence','evidenceSha256'].includes(key)))
  throw Error('Invalid newsroom draft fields');
 if (Object.hasOwn(draft,'evidenceSha256') && (typeof draft.evidenceSha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(draft.evidenceSha256)))
  throw Error('Invalid reviewed evidence digest');
 return draft;
}

/** Produce a bounded data-only catalog. Each upsert binds copy to the complete event as captured. */
export async function buildReviewedCatalog(pages, drafts, previous) {
 return (await bindCatalogDrafts(pages,drafts,previous)).catalog;
}

async function bindCatalogDrafts(pages,drafts,previous) {
 if (!Array.isArray(drafts) || !drafts.length || drafts.length > maxCatalogRows) throw Error('Expected bounded reviewed copy');
 const index = await captureIndex(pages);
 return mergeReviewedDrafts(index, index.locale, drafts, previous);
}

async function requireSubmittedLanguage(catalog,amended) {
 const {locale}=catalog;
 // Only newly submitted variants must pass the preparation gate here.
 // Existing rows outside this batch remain byte-identical. The runtime
 // independently checks every delivered row, including historical content.
 const submitted=catalog.rows.filter(row=>amended.has(row.key));
 const prepared=await prepareNewsroomCatalog({version:1,locale,rows:submitted});
 const ready=new Set(prepared.rows.map(row=>row.key));
 if(submitted.length!==amended.size)throw Error('Missing submitted reading: '+locale);
 for(const row of submitted){
  if(!ready.has(row.key))throw Error('Unconfirmed editorial language: '+locale+' '+row.key);
 }
}

function recordedSource({byKey, byUrl}, url) {
 const candidates = byUrl.get(url);
 if (candidates?.size !== 1) throw Error('Missing or ambiguous original: ' + url);
 const [key] = candidates;
 return byKey.get(key);
}

function mergeReviewedDrafts(index, locale, drafts, previous) {
 const retained = previous === undefined ? [] : checkedCatalog(previous, locale).rows;
 const rows = new Map(retained.map(row => [row.key, row])), existingUrls = new Map(retained.map(row => [row.url, row]));
 const amended = new Set();
 for (const input of drafts) {
  const draft = checkedDraft(input);
  const entry = recordedSource(index, draft.url);
  const {key} = entry;
  if (!entry.digest || amended.has(key)) throw Error('Incomplete, withdrawn, or repeated story: ' + key);
  amended.add(key);
  const previousRows = [rows.get(key), ...entry.sources.map(source => existingUrls.get(source.card.sourceUrl))].filter(Boolean);
  const changed = previousRows.some(row => row.evidenceSha256 !== entry.digest);
  if ((changed || draft.evidenceSha256 !== undefined) && draft.evidenceSha256 !== entry.digest)
   throw Error('Review the current source revision and include its evidenceSha256: ' + key);
  if (!Array.isArray(draft.evidence) || draft.evidence.length > 32
   || !entry.sources.every(source => draft.evidence.some(ref => ref?.url === source.card.sourceUrl)))
   throw Error('Evidence must include each reviewed original: ' + key);
  const row = {key, url: draft.url, evidenceSha256: entry.digest, revision: locale + '-' + '0'.repeat(24),
   title: draft.title, summary: draft.summary, evidence: draft.evidence};
  // The runtime validator owns the field, length, URL, and identity rules.
  if (!parseNewsroomReadings({version:1, locale, rows:[row]}, locale)) throw Error('Invalid newsroom row: ' + key);
  row.revision = rowRevision(row, locale);
  // A regrouping can introduce a new story key for a URL with older copy.
  for (const prior of previousRows) if (prior.key !== key) rows.delete(prior.key);
  rows.set(key, row);
 }
 const catalog=checkedCatalog({version:1, locale, rows:[...rows.values()].sort((a,b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0)}, locale);
 return {catalog,amended};
}


/** Bounded, read-only authoring preflight. Every supplied pair is independently
 * reviewed by the editor against the same source. The tool never generates
 * copy, combines fields across pairs, relaxes the runtime language gate, or
 * emits a partially selected batch. The ordinary multilingual builder remains
 * the final catalog authority. */
const MAX_ALTERNATIVES_PER_READING=3,MAX_ALTERNATIVES_PER_BATCH=90;
export async function preflightMultilingualCandidates(pages,stories) {
 if(!Array.isArray(stories)||!stories.length||stories.length>maxCatalogRows
  ||Buffer.byteLength(JSON.stringify(stories))>maxCaptureBytes)throw Error('Expected bounded multilingual stories');
 const index=await captureIndex(pages),plan=[],storyKeys=new Set();
 let alternativeCount=0;
 // Validate the complete input and source binding before running inference.
 for(const story of stories){
  if(!exactFields(story,['url','evidenceSha256','evidence','readings'])||
    !Array.isArray(story.readings)||!story.readings.length||story.readings.length>LOCALES.length)
   throw Error('Expected a source, its evidence digest, citations and language variants');
  const source=recordedSource(index,story.url);
  if(!source.digest||story.evidenceSha256!==source.digest)throw Error('Multilingual review requires the exact current evidence digest');
  if(storyKeys.has(source.key))throw Error('Repeated multilingual story: '+source.key);
  storyKeys.add(source.key);
  const languages=new Set(),variants=[];
  for(const variant of story.readings){
   const hasAlternatives=variant!==null&&typeof variant==='object'&&Object.hasOwn(variant,'alternatives');
   if(!exactFields(variant,hasAlternatives?['locale','title','summary','alternatives']:['locale','title','summary'])||
      typeof variant.locale!=='string'||localeFromPreference(variant.locale)!==variant.locale)
    throw Error('Invalid reading language or variant fields');
   const {locale}=variant;
   if(languages.has(locale))throw Error('Repeated language variant: '+locale);
   languages.add(locale);
   const alternatives=hasAlternatives?variant.alternatives:[];
   if(!Array.isArray(alternatives)||(hasAlternatives&&!alternatives.length)||alternatives.length>MAX_ALTERNATIVES_PER_READING)
    throw Error('Expected bounded editorial alternatives');
   alternativeCount+=alternatives.length;
   if(alternativeCount>MAX_ALTERNATIVES_PER_BATCH)throw Error('Too many editorial alternatives in batch');
   const seen=new Set(),candidates=[];
   for(const pair of [{title:variant.title,summary:variant.summary},...alternatives]){
    if(!exactFields(pair,['title','summary']))throw Error('Invalid editorial candidate fields');
    const draft={url:story.url,evidenceSha256:source.digest,evidence:story.evidence,title:pair.title,summary:pair.summary};
    const {catalog}=mergeReviewedDrafts(index,locale,[draft],{version:1,locale,rows:[]});
    const row=catalog.rows[0];
    const identity=JSON.stringify([row.title,row.summary].map(text=>text.normalize('NFC').replace(/\s+/gu,' ').trim()));
    if(seen.has(identity))throw Error('Repeated editorial candidate: '+locale+' '+source.key);
    seen.add(identity);candidates.push({catalog,row});
   }
   variants.push({locale,candidates});
  }
  plan.push({key:source.key,story,variants});
 }
 let complete=true;const findings=[],selectedStories=[];
 for(const {key,story,variants} of plan){
  const readings=[];
  for(const {locale,candidates} of variants){
   const attempts=[];let selected=null;
   for(const [candidate,{catalog,row}] of candidates.entries()){
    const prepared=await prepareNewsroomCatalog(catalog);
    const ready=prepared.rows.length===1&&prepared.rows[0].key===row.key&&prepared.rows[0].revision===row.revision;
    const fields=ready?['title','summary']:await prepareReadingLanguage(row.title,row.summary,locale);
    attempts.push({candidate,fields:[...fields],ready});
    if(ready){selected=candidate;readings.push({locale,title:row.title,summary:row.summary});break;}
   }
   if(selected===null)complete=false;
   findings.push({key,locale,candidateCount:candidates.length,selected,attempts});
  }
  selectedStories.push({url:story.url,evidenceSha256:story.evidenceSha256,evidence:story.evidence,readings});
 }
 return {version:1,complete,stories:complete?selectedStories:null,findings};
}

/** Bind independently authored language variants to the same unchanged source evidence.
 * The captured page keeps its original locale. Each destination uses its own previous catalog.
 * A complete result is returned only after validating every submitted story,
 * destination and actual title/summary language. No supplier is called.
 */
export async function buildMultilingualCatalogs(pages, stories, previousFor) {
 if (!Array.isArray(stories) || !stories.length || stories.length > maxCatalogRows)
  throw Error('Expected bounded multilingual stories');
 const index = await captureIndex(pages), byLocale = new Map(), storyKeys = new Set();
 for (const story of stories) {
  if (!exactFields(story,['url','evidenceSha256','evidence','readings']) ||
      !Array.isArray(story.readings) || !story.readings.length)
   throw Error('Expected a source, its evidence digest, citations and language variants');
  const source = recordedSource(index, story.url);
  if (!source.digest || story.evidenceSha256 !== source.digest)
   throw Error('Multilingual review requires the exact current evidence digest');
  if (storyKeys.has(source.key)) throw Error('Repeated multilingual story: ' + source.key);
  storyKeys.add(source.key);
  const languages = new Set();
  for (const variant of story.readings) {
   if (!exactFields(variant,['locale','title','summary']) || !localeFromPreference(variant.locale))
    throw Error('Invalid reading language or variant fields');
   if (languages.has(variant.locale)) throw Error('Repeated language variant: ' + variant.locale);
   languages.add(variant.locale);
   if (!byLocale.has(variant.locale)) byLocale.set(variant.locale, []);
   byLocale.get(variant.locale).push({url:story.url,evidenceSha256:source.digest,evidence:story.evidence,
    title:variant.title,summary:variant.summary});
  }
 }
 const catalogs = {};
 for (const [locale, drafts] of byLocale) {
  const prior = previousFor(locale);
  if (!prior) throw Error('Missing previous catalog for ' + locale);
  const {catalog,amended}=mergeReviewedDrafts(index,locale,drafts,prior);
  await requireSubmittedLanguage(catalog,amended);
  catalogs[locale]=catalog;
 }
 return catalogs;
}

function exactFields(object, fields) {
 return object !== null && typeof object === 'object' && !Array.isArray(object)
  && Object.keys(object).length === fields.length && fields.every(field => Object.hasOwn(object, field));
}

/** Source binding is not evidence that the actual wording is in the requested
 * language. Legacy bundled reviews must meet the same positive field proof. */
async function confirmedBrief(item, locale, now) {
 const brief=reviewedEventBrief(item,locale,now);
 return Boolean(brief && await confirmsExpandedFieldLanguage(brief.title,locale)
  && await confirmsExpandedFieldLanguage(brief.summary,locale));
}

async function missingForLocale(index,locale,current) {
 // Reuse the production preparation gate; never infer readiness from a signed
 // row, target label, publisher language, or a stale original receipt alone.
 const catalog=current===undefined?undefined:await prepareNewsroomCatalog(checkedCatalog(current,locale));
 const missing=new Map(index.unavailable.map(entry=>[entry.key,entry]));
 await prepareReviewedEventBriefs(index.occurrences.map(entry=>entry.item),locale,300,catalog);
 for(const {key,digest,sources,item,now,countryCode,withdrawn} of index.occurrences){
  if(withdrawn)continue;
  if(await confirmedBrief(item,locale,now))continue;
  const reading=eventReadingOriginal(item,locale,countryCode);
  // Core 06 can select any one admitted original with a complete verified pair.
  // Never combine a title from one report with a summary from another.
  const candidates=[reading,...sources.filter(source=>source!==reading)];
  let native=false;
  for(const source of candidates){
   if((await prepareNativeOriginalFields(source,locale)).length===2){native=true;break;}
  }
  if(native)continue;
  const publisher=item.publisherReading;
  if(publisher?.locale===locale&&confirmsPublisherFieldLanguage(publisher.title,locale)
   &&confirmsPublisherFieldLanguage(publisher.summary,locale))continue;
  const summary=reading.kind==='local'?reading.card.news?.summary:reading.card.summary;
  const entry={url:item.card.sourceUrl,publisher:reading.card.publisher,sourceLanguage:newsOriginalLanguage(reading),
   originalHasSummary:Boolean(summary),evidenceSha256:digest};
  if(item.story)Object.assign(entry,{key,sourceUrls:sources.map(source=>source.card.sourceUrl),sourceTotal:item.story.sourceTotal,
   ...(digest===null?{reason:item.story.basis==='shared-event'?'incomplete-membership':'matching-headlines'}:{})});
  if(!missing.has(key))missing.set(key,entry);
 }
 return missing;
}

/** All appearances must qualify before an item leaves the queue. */
export async function pendingReviewedReadings(pages,current) {
 const index=await captureIndex(pages);
 return [...(await missingForLocale(index,index.locale,current)).values()];
}

/** Read-only upstream worklist across all shipped languages, from the exact
 * same admitted source inventory. Catalog readiness is not translation rights,
 * provider approval, new editorial copy, live coverage or a new edition.
 * Each locale is checked against its own current catalogue; absent catalogues
 * are errors rather than an implicit fallback to bundled or other-language copy. */
export async function pendingMultilingualReadings(pages,previousFor) {
 const index=await captureIndex(pages);
 if(index.pages.some(page=>page.sourceScope!=='all'))throw Error('Multilingual preparation requires sourceScope all');
 const locales=LOCALES.map(value=>value.code),work=new Map();
 const active=new Set([...index.occurrences.filter(entry=>!entry.withdrawn).map(entry=>entry.key),...index.unavailable.map(entry=>entry.key)]);
 for(const locale of locales){
  const current=await previousFor(locale);
  if(!current)throw Error('Missing previous catalog for '+locale);
  const missing=await missingForLocale(index,locale,current);
  for(const [key,entry] of missing){
   const existing=work.get(key);
   if(existing){existing.missingLocales.push(locale);continue;}
   const captured=index.byKey.get(key);
   if(captured.unavailable){work.set(key,{...captured.unavailable,missingLocales:[locale]});continue;}
   work.set(key,{key,url:entry.url,evidenceSha256:captured.digest,
    sourceUrls:captured.sources.map(source=>source.card.sourceUrl),
    sourceTotal:captured.sourceTotal,...(entry.reason?{reason:entry.reason}:{}),missingLocales:[locale]});
  }
 }
 const pending=[...work.values()].sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
 return {version:1,locales,eventCount:active.size,requiredPairs:active.size*locales.length,
  missingPairs:pending.reduce((sum,entry)=>sum+entry.missingLocales.length,0),pending};
}

const preparedReuseLimit=20;
const preparedReuseDeadlineMs=20_000;
// The existing service has a 40-second overall deadline. Never begin a paid
// preparation unless the capture and the batch can accommodate that window.
const authorizedPreparationLimit=4,authorizedPreparationDeadlineMs=60_000,dispatchWindowMs=41_000;
const budgetStops=new Set(['TRANSLATION_RATE_LIMITED','TRANSLATION_BUDGET_EXHAUSTED','TRANSLATION_STORAGE_UNAVAILABLE','TRANSLATION_DISABLED','TRANSLATION_TIMEOUT']);
const distinctText=(a,b)=>a.normalize('NFC').trim().replace(/\s+/gu,' ')!==b.normalize('NFC').trim().replace(/\s+/gu,' ');

/** Private operator preparation: reuse only completed authorized provider
 * readings. The existing service owns the registry, original lookup, quota,
 * cache identity and field acceptance. This is not a public catalogue, a new
 * grant, or an instruction to dispatch a translation. Never relabel supplier
 * wording as a DLKT-authored brief. */
export function reusePreparedEditionReadings(pages,locale,catalog,reader,options={}){
 return collectPreparedEditionReadings(pages,locale,catalog,reader,'private-cache-only',options);
}
/** Explicit private preparation of already authorized pairs. Shares the
 * ordinary reader's budget and durable cache; no new publication authority. */
export function prepareAuthorizedEditionReadings(pages,locale,catalog,reader,options={}){
 return collectPreparedEditionReadings(pages,locale,catalog,reader,'private-authorized',options);
}
async function collectPreparedEditionReadings(pages,locale,catalog,reader,mode,{clock=Date.now,maxReads=mode==='private-authorized'?authorizedPreparationLimit:preparedReuseLimit,signal}={}){
 const dispatch=mode==='private-authorized',method=dispatch?'prepareAuthorized':'readPrepared';
 const limit=dispatch?authorizedPreparationLimit:preparedReuseLimit;
 if(!localeFromPreference(locale)||!reader||typeof reader[method]!=='function'
  ||!Number.isSafeInteger(maxReads)||maxReads<1||maxReads>limit)
  throw Error(dispatch?'Invalid authorized preparation configuration':'Invalid prepared reuse configuration');
 const index=await captureIndex(pages);
 const fresh=()=>{
  if(index.pages.some(page=>page.sourceScope!=='all'))return false;
  if(index.capture){try{validateReadingEditionCapture(index.capture,{now:clock()});return true;}catch{return false;}}
  return index.pages.every(page=>validNewsPage(page,clock(),page.cityId?findCity(page.cityId)??undefined:undefined));
 };
 if(!fresh())throw Error('Prepared reuse requires a current all-source capture');
 const missing=await missingForLocale(index,locale,checkedCatalog(catalog,locale));
 const prepared=[],unresolved=[],deferred=[],seen=new Set();
 const duration=dispatch?authorizedPreparationDeadlineMs:preparedReuseDeadlineMs;
 const deadline=AbortSignal.timeout(duration),wallDeadline=performance.now()+duration;
 const active=signal?AbortSignal.any([signal,deadline]):deadline;
 let attempts=0,stopped=null;
 const sourceExpiries=index.capture?.pages.flatMap(record=>record.sources.flatMap(group=>group.pages.map(receipt=>Date.parse(receipt.page.expiresAt))))??[];
 const validUntil=()=>Math.min(...index.pages.map(page=>Date.parse(page.expiresAt)),...sourceExpiries);
 for(const [key] of missing){
  if(stopped||active.aborted||attempts>=maxReads||clock()>=validUntil()){
   deferred.push(key);continue;
  }
  if(dispatch&&(validUntil()-clock()<=dispatchWindowMs||wallDeadline-performance.now()<=dispatchWindowMs)){
   stopped='insufficient-preparation-window';deferred.push(key);continue;
  }
  const entry=index.byKey.get(key);
  // A grouped original may be read individually, but a prepared translation
  // is never a synthesized event. Bind only the same chosen report.
  if(!entry||!entry.digest){unresolved.push({key,reason:entry?.unavailable?'source-unavailable':'incomplete-evidence'});continue;}
  const source=eventReadingOriginal(entry.item,locale,entry.countryCode);
  // Edition items include rank, key and category. The strict original
  // validator deliberately accepts only the source envelope, not presentation metadata.
  const original=normalizeEditorialTranslationSource({kind:source.kind,card:source.card},clock());
  if(!original||typeof original.fields.summary!=='string'||!distinctText(original.fields.title,original.fields.summary)){
   unresolved.push({key,reason:'missing-original-pair'});continue;
  }
  if(dispatch&&Date.parse(original.availableUntil)-clock()<=dispatchWindowMs){
   deferred.push(key);continue;
  }
  const context=newsTranslationContext(source,newsSourceEvidenceEpoch(source,entry.page),locale);
  if(!context){unresolved.push({key,reason:'invalid-reference'});continue;}
  const {query}=context;
  const identity=JSON.stringify(query);
  if(seen.has(identity)){unresolved.push({key,reason:'duplicate-reference'});continue;}
  seen.add(identity);attempts++;
  try{
   const value=await reader[method](query,active,original.contentHash);
   if(active.aborted||clock()>=validUntil()){deferred.push(key);stopped='expired-or-cancelled';continue;}
   if(value===null){unresolved.push({key,reason:'not-prepared'});continue;}
   // A valid service reply may still be unusable on a card. Match delivery's
   // original binding and outcomes before checking both actual text fields.
   if(!validPreparedTranslationReading({contentHash:original.contentHash,reading:value},context,clock())
    ||(await prepareReadingLanguage(value.fields.title,value.fields.summary,locale)).length!==2){
    unresolved.push({key,reason:'unconfirmed-output'});continue;
   }
   if(active.aborted||clock()>=validUntil()){deferred.push(key);stopped='expired-or-cancelled';continue;}
   // Retain provider, outcomes and detected languages unchanged. Expiry is
   // narrowed by the capture and source lease; it can never be extended.
   const expiresAt=Math.min(editorialInstant(value.expiresAt),validUntil(),Date.parse(original.availableUntil));
   if(expiresAt<=clock()){unresolved.push({key,reason:'expired-output'});continue;}
   prepared.push({key,evidenceSha256:entry.digest,sourceUrl:original.sourceUrl,contentHash:original.contentHash,reading:{...value,expiresAt:new Date(expiresAt).toISOString()}});
  }catch(error){
   const code=editorialErrorCode(error?.code)?error.code:'TRANSLATION_STORAGE_UNAVAILABLE';
   unresolved.push({key,reason:code});
   if(budgetStops.has(code))stopped=code;
  }
 }
 // A caller never receives an expired prepared receipt. Keep its missing
 // identity explicit rather than claiming the edition is ready.
 const now=clock(),current=[];
 for(const receipt of prepared){
  if(active.aborted||editorialInstant(receipt.reading.expiresAt)<=now)unresolved.push({key:receipt.key,reason:'expired-output'});
  else current.push(receipt);
 }
 return {version:1,locale,mode,attempts,missingPairs:missing.size,
  prepared:current,unresolved,deferred,stopped:stopped??(active.aborted?'expired-or-cancelled':null)};
}

function readJson(path, limit) {
 const file = statSync(path);
 if (!file.isFile() || file.size > limit) throw Error('Expected a bounded JSON file');
 return JSON.parse(readFileSync(path, 'utf8'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
 const args = process.argv.slice(2);
 const [mode] = args;
 const usage = 'Usage: node scripts/prepare-reviewed-readings.mjs [--pending pages.json [catalog.json] | --pending-multilingual pages.json existing-readings-directory | --reuse-prepared pages.json locale catalog.json private-output.json | --prepare-authorized pages.json locale catalog.json private-output.json | --catalog pages.json drafts.json [previous-catalog.json] | --preflight-multilingual pages.json candidate-stories.json | --multilingual pages.json stories.json existing-readings-directory | french-pages.json reviewed-copy.json]';
 const flagged = ['--pending','--pending-multilingual','--reuse-prepared','--prepare-authorized','--catalog','--multilingual','--preflight-multilingual'].includes(mode);
 if ((mode === '--pending' && ![2,3].includes(args.length)) || (mode === '--pending-multilingual' && args.length!==3) || (['--reuse-prepared','--prepare-authorized'].includes(mode) && args.length!==5) || (mode === '--catalog' && ![3,4].includes(args.length))
  || (mode === '--preflight-multilingual' && args.length!==3) || (mode === '--multilingual' && args.length !== 4) || (!flagged && (args.length !== 2 || mode?.startsWith('--')))) throw Error(usage);
 const pageData = readJson(args[flagged ? 1 : 0], maxCaptureBytes);
 const pages = isReadingEditionCapture(pageData) || Array.isArray(pageData) ? pageData : [pageData];
 let result;
 if(mode==='--reuse-prepared'||mode==='--prepare-authorized'){
  const locale=localeFromPreference(args[2]);
  if(!locale)throw Error('Invalid prepared reuse language');
  const catalog=readJson(args[3],NEWSROOM_MAX_BYTES);
  const reader=createEditorialTranslationService(process.env,{observeFailure:()=>{}});
  if(!reader)throw Error('Prepared reuse configuration unavailable');
  // Reserve the private output before any provider-capable operation. An
  // existing, unwritable or symlinked destination cannot waste a paid attempt.
  const descriptor=openSync(args[4],'wx',0o600);
  try{
   result=await (mode==='--prepare-authorized'?prepareAuthorizedEditionReadings:reusePreparedEditionReadings)(pages,locale,catalog,reader);
   const json=JSON.stringify(result)+'\n';
   if(Buffer.byteLength(json)>2*1024*1024)throw Error('Prepared reuse receipt too large');
   writeFileSync(descriptor,json,{encoding:'utf8'});fsyncSync(descriptor);
  }finally{closeSync(descriptor);}
  // Never publish supplier text or print it to stdout; the durable budget
  // retains the true outcome even if writing the private receipt fails.
  process.stdout.write(JSON.stringify({version:1,locale,mode:result.mode,attempts:result.attempts,
   missingPairs:result.missingPairs,prepared:result.prepared.length,unresolved:result.unresolved.length,
   deferred:result.deferred.length,stopped:result.stopped})+'\n');
 }else{
 if (mode === '--pending') result = await pendingReviewedReadings(pages, args[2] === undefined ? undefined : readJson(args[2], NEWSROOM_MAX_BYTES));
 else if (mode === '--pending-multilingual') result=await pendingMultilingualReadings(pages,
  locale=>readJson(resolve(args[2],locale+'.json'),NEWSROOM_MAX_BYTES));
 else if (mode === '--catalog') {
  const {catalog,amended}=await bindCatalogDrafts(pages,readJson(args[2],maxCaptureBytes),args[3]===undefined?undefined:readJson(args[3],NEWSROOM_MAX_BYTES));
  await requireSubmittedLanguage(catalog,amended);
  result=catalog;
 }
 else if (mode === '--preflight-multilingual') result=await preflightMultilingualCandidates(pages,readJson(args[2],maxCaptureBytes));
 else if (mode === '--multilingual') result = await buildMultilingualCatalogs(pages, readJson(args[2], maxCaptureBytes),
  locale => readJson(resolve(args[3],locale+'.json'),NEWSROOM_MAX_BYTES));
 else result = await bindReviewedReadings(pages, readJson(args[1], maxCaptureBytes));
 const json = JSON.stringify(result, null, mode === '--catalog' || mode === '--multilingual' ? 0 : 2) + '\n';
 if (mode === '--catalog' && Buffer.byteLength(json) > NEWSROOM_MAX_BYTES) throw Error('Catalog exceeds the reader byte limit');
 process.stdout.write(json);
 }
}
