import {createHash} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareReviewedEventBriefs,reviewedEventBrief,reviewedEvidenceDigest} from '../source/.build/src/iceo/reviewed-event-briefs.js';
import {newsOriginalLanguage,eventReadingOriginal,validNewsPage} from '../source/.build/src/iceo/news-page-contracts.js';
import {isWithdrawnNewsUrl} from '../source/.build/src/iceo/news-sources.js';
import {preferredNativeOriginal} from '../source/.build/src/iceo/news-original-language.js';
import {availableReadingField} from './qa-reading-language.mjs';

import {findCity} from '../source/.build/src/local/cities.js';
import {LOCALES,localeFromPreference} from '../source/.build/src/i18n/locale.js';
import {NEWSROOM_MAX_BYTES,newsroomRevisionPayload,parseNewsroomReadings} from '../source/.build/src/iceo/newsroom-readings.js';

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


const normalizedField=value=>typeof value==='string'?value.trim().replace(/\s+/gu,' '):'';
const distinctExcerpt=source=>{
 const title=normalizedField(source.card.title);
 const summary=normalizedField(source.kind==='local'?source.card.news?.summary:source.card.summary);
 return summary!==''&&summary!==title;
};

/** A source digest establishes identity, not language. Use the same independent
 * per-field evidence as the reader acceptance audit; never combine fields from
 * different presentation paths to declare a pair ready. */
function preparationStatus(item,locale,now,original,allowPublisher=true) {
 const brief=reviewedEventBrief(item,locale,now);
 const publisher=allowPublisher&&!item.story&&original.kind==='global'&&item.publisherReading?.locale===locale
  &&item.publisherReading.originalId===original.card.id&&item.publisherReading.originalRevision===original.card.contentHash
  ?item.publisherReading:undefined;
 const summary=original.kind==='local'?original.card.news?.summary:original.card.summary;
 const expected={title:original.card.title,summary,language:newsOriginalLanguage(original),brief,publisherReading:publisher};
 const mode=brief?'reviewed':publisher?'publisher':'source';
 const status=field=>{
  const result=availableReadingField(expected,field,locale);
  if(mode==='publisher'){
   if(field==='summary'&&normalizedField(publisher.summary)===normalizedField(publisher.title))return 'repeated-title';
   // An original-language fallback cannot certify a publisher projection.
   if(result!=='publisher')return normalizedField(publisher[field])?'unverified-language':'missing';
  }
  return result;
 };
 const titleStatus=status('title'),summaryStatus=status('summary');
 return {titleStatus,summaryStatus,complete:titleStatus===mode&&summaryStatus===mode,mode};
}

export async function pendingFrenchOriginals(pages) {
 const result=new Map();
 for(const page of pages){
  const now=Date.parse(page.startedAt);
  if(!Number.isFinite(now)||!Array.isArray(page.items)||page.language!=='fr')throw Error('Expected a dated French edition');
  await prepareReviewedEventBriefs(page.items,'fr');
  for(const item of page.items){
   if(item.story||isWithdrawnNewsUrl(item.card.sourceUrl))continue;
   const source=item.kind==='local'?item.card.news:item.card;
   const language=newsOriginalLanguage(item);
   if(preparationStatus(item,'fr',now,item,false).complete)continue;
   const digest=await reviewedEvidenceDigest([item]);
   result.set(digest,{url:item.card.sourceUrl,publisher:item.card.publisher,sourceLanguage:language,
    originalHasSummary:Boolean(source?.summary),evidenceSha256:digest});
  }
 }
 return [...result.values()];
}

const maxPages = 512;
const maxCatalogRows = 2048;
const maxCaptureBytes = 32 * 1024 * 1024;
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

async function captureIndex(pages) {
 if (!Array.isArray(pages) || !pages.length || pages.length > maxPages) throw Error('Expected bounded edition pages');
 const locale = localeFromPreference(pages[0]?.language);
 const byKey = new Map(), byUrl = new Map(), sourceRevisions = new Map(), occurrences = [];
 for (const page of pages) {
  const now = Date.parse(page?.startedAt);
  const city = page?.cityId ? findCity(page.cityId) ?? undefined : undefined;
  if (!locale || page?.language !== locale || !validNewsPage(page, now, city)) throw Error('Invalid edition capture or mixed reading languages');
  for (const item of page.items) {
   const key = item.story?.key ?? item.key;
   const sources = [item, ...(item.story?.related ?? [])];
   for (const source of sources) {
    const url = source.card.sourceUrl, digest = await reviewedEvidenceDigest([source]);
    const previous = sourceRevisions.get(url);
    if (previous && previous !== digest) throw Error('Conflicting source revisions: ' + url);
    sourceRevisions.set(url, digest);
   }
   const complete = !item.story || (item.story.basis === 'shared-event' && item.story.nextSourcesCursor === null
    && sources.length === item.story.sourceTotal);
   const withdrawn = sources.some(source => isWithdrawnNewsUrl(source.card.sourceUrl));
   const digest = complete && !withdrawn ? await reviewedEvidenceDigest(sources) : null;
   const prior = byKey.get(key);
   if (prior && (prior.digest !== digest || prior.sourceTotal !== (item.story?.sourceTotal ?? 1)))
    throw Error('Conflicting story membership: ' + key);
   const entry = {key, digest, sourceTotal: item.story?.sourceTotal ?? 1, sources, item, now, countryCode: page.countryCode, withdrawn};
   occurrences.push(entry);
   byKey.set(key, entry);
   for (const source of sources) {
    const url = source.card.sourceUrl;
    if (!byUrl.has(url)) byUrl.set(url, new Set());
    byUrl.get(url).add(key);
   }
  }
 }
 return {locale, byKey, byUrl, occurrences};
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
 if (!Array.isArray(drafts) || !drafts.length || drafts.length > maxCatalogRows) throw Error('Expected bounded reviewed copy');
 const index = await captureIndex(pages);
 return mergeReviewedDrafts(index, index.locale, drafts, previous);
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
 return checkedCatalog({version:1, locale, rows:[...rows.values()].sort((a,b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0)}, locale);
}

/** Bind independently authored language variants to the same unchanged source evidence.
 * The captured page keeps its original locale. Each destination uses its own previous catalog.
 * A complete result is returned only after validating every story and destination.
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
  catalogs[locale] = mergeReviewedDrafts(index, locale, drafts, prior);
 }
 return catalogs;
}

function exactFields(object, fields) {
 return object !== null && typeof object === 'object' && !Array.isArray(object)
  && Object.keys(object).length === fields.length && fields.every(field => Object.hasOwn(object, field));
}

/** List unique missing readings. Multiple appearances must all qualify before an item leaves the queue. */
export async function pendingReviewedReadings(pages, current) {
 const {locale, occurrences} = await captureIndex(pages);
 const catalog = current === undefined ? undefined : checkedCatalog(current, locale);
 const missing = new Map();
 for (const page of pages) await prepareReviewedEventBriefs(page.items, locale, 300, catalog);
 for (const {key, digest, sources, item, now, countryCode, withdrawn} of occurrences) {
  if (withdrawn) continue;
  const reading = eventReadingOriginal(item, locale, countryCode);
  const language = newsOriginalLanguage(reading);
  const summary = reading.kind === 'local' ? reading.card.news?.summary : reading.card.summary;
  if (preparationStatus(item,locale,now,reading).complete) continue;
  const entry = {url: item.card.sourceUrl, publisher: reading.card.publisher, sourceLanguage: language,
   originalHasSummary: Boolean(summary), evidenceSha256: digest};
  if (item.story) Object.assign(entry, {key, sourceUrls:sources.map(source => source.card.sourceUrl), sourceTotal:item.story.sourceTotal,
   ...(digest === null ? {reason:item.story.basis === 'shared-event' ? 'incomplete-membership' : 'matching-headlines'} : {})});
  if (!missing.has(key)) missing.set(key, entry);
 }
 return [...missing.values()];
}


/** One captured edition, one evidence identity per event, all configured
 * languages. This produces authoring work, never supplier calls or publication.
 * Missing or invalid catalogs fail closed rather than becoming empty approvals. */
export async function pendingMultilingualReadings(pages,currentFor) {
 if(typeof currentFor!=='function')throw Error('Expected the current catalog for every reading language');
 const {locale:capturedLocale,byKey,occurrences}=await captureIndex(pages);
 const first=pages[0];
 const context=page=>JSON.stringify([page.epoch,page.revision,page.generatedAt,page.startedAt,page.expiresAt,page.cityId,page.countryCode,page.cityConfirmed,
  page.neighborhood,page.filter,page.selection,page.sourceScope,page.period,page.day,page.filteredTotal]);
 if(pages.some(page=>context(page)!==context(first)))throw Error('Expected one captured edition for multilingual preparation');
 if(byKey.size!==occurrences.length)throw Error('Repeated event in captured edition');
 const locales=LOCALES.map(({code})=>code);
 const catalogs=new Map(locales.map(locale=>{
  const value=currentFor(locale);
  if(value===undefined||value===null)throw Error('Missing current catalog for '+locale);
  return [locale,checkedCatalog(value,locale)];
 }));
 const events=Array.from(byKey.values()),jobs=new Map(),coverage=[];
 for(const locale of locales){
  await prepareReviewedEventBriefs(events.map(entry=>entry.item),locale,0,catalogs.get(locale));
  let ready=0;
  for(const entry of events){
   const {key,digest,sources,item,now,countryCode,withdrawn}=entry;
   // The server's receipt is locale-specific. Recompute the native candidate
   // from captured originals for other locales instead of relabeling it.
   const original=locale===capturedLocale?eventReadingOriginal(item,locale,countryCode)
    :preferredNativeOriginal(sources,locale).source??item;
   const status=withdrawn?{titleStatus:'withdrawn',summaryStatus:'withdrawn',complete:false,mode:'source'}
    :preparationStatus(item,locale,now,original,locale===capturedLocale);
   if(status.complete){ready++;continue;}
   const sourceEvidence=sources.some(distinctExcerpt);
   const reason=withdrawn?'withdrawn':digest===null?(item.story?.basis==='shared-event'?'incomplete-membership':'matching-headlines')
    :status.mode==='reviewed'?'reviewed-wording-unconfirmed':sourceEvidence?'prepared-wording-required':'source-evidence-required';
   if(!jobs.has(key))jobs.set(key,{key,url:item.card.sourceUrl,sourceUrls:sources.map(source=>source.card.sourceUrl),
    sourceTotal:entry.sourceTotal,evidenceSha256:digest,originalHasDistinctExcerpt:sourceEvidence,variants:[]});
   jobs.get(key).variants.push({locale,titleStatus:status.titleStatus,summaryStatus:status.summaryStatus,reason});
  }
  coverage.push({locale,captured:events.length,ready,pending:events.length-ready});
 }
 return {version:'iceo-reading-preparation-1',capture:{epoch:first.epoch,revision:first.revision,generatedAt:first.generatedAt,startedAt:first.startedAt,expiresAt:first.expiresAt,
  cityId:first.cityId,countryCode:first.countryCode,capturedLocale,capturedEvents:events.length,declaredFilteredTotal:first.filteredTotal,
  complete:pages.at(-1).nextCursor===null&&events.length===first.filteredTotal},coverage,pending:[...jobs.values()]};
}

function readJson(path, limit) {
 const file = statSync(path);
 if (!file.isFile() || file.size > limit) throw Error('Expected a bounded JSON file');
 return JSON.parse(readFileSync(path, 'utf8'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
 const args = process.argv.slice(2);
 const [mode] = args;
 const usage = 'Usage: node scripts/prepare-reviewed-readings.mjs [--pending pages.json [catalog.json] | --pending-all pages.json existing-readings-directory | --catalog pages.json drafts.json [previous-catalog.json] | --multilingual pages.json stories.json existing-readings-directory | french-pages.json reviewed-copy.json]';
 const flagged = ['--pending','--pending-all','--catalog','--multilingual'].includes(mode);
 if ((mode === '--pending' && ![2,3].includes(args.length)) || (mode === '--pending-all' && args.length!==3) || (mode === '--catalog' && ![3,4].includes(args.length))
  || (mode === '--multilingual' && args.length !== 4) || (!flagged && (args.length !== 2 || mode?.startsWith('--')))) throw Error(usage);
 const pageData = readJson(args[flagged ? 1 : 0], maxCaptureBytes);
 const pages = Array.isArray(pageData) ? pageData : [pageData];
 let result;
 if (mode === '--pending') result = await pendingReviewedReadings(pages, args[2] === undefined ? undefined : readJson(args[2], NEWSROOM_MAX_BYTES));
 else if (mode === '--pending-all') result = await pendingMultilingualReadings(pages,locale=>readJson(resolve(args[2],locale+'.json'),NEWSROOM_MAX_BYTES));
 else if (mode === '--catalog') result = await buildReviewedCatalog(pages, readJson(args[2], maxCaptureBytes), args[3] === undefined ? undefined : readJson(args[3], NEWSROOM_MAX_BYTES));
 else if (mode === '--multilingual') result = await buildMultilingualCatalogs(pages, readJson(args[2], maxCaptureBytes),
  locale => readJson(resolve(args[3],locale+'.json'),NEWSROOM_MAX_BYTES));
 else result = await bindReviewedReadings(pages, readJson(args[1], maxCaptureBytes));
 const json = JSON.stringify(result, null, mode === '--catalog' || mode === '--multilingual' ? 0 : 2) + '\n';
 if (mode === '--catalog' && Buffer.byteLength(json) > NEWSROOM_MAX_BYTES) throw Error('Catalog exceeds the reader byte limit');
 process.stdout.write(json);
}
