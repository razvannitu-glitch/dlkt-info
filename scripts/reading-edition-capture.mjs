import assert from 'node:assert/strict';
import {newsCitationKeys,newsEditionExpiry,newsReadingRevision,validNewsPage} from '../source/public/news-page-contracts.js';
import {appendNewsStorySources,createNewsStorySourcesState} from '../source/public/news-story-browser.js';
import {appendNewsReadingResolution,EMPTY_NEWS_RESOLUTION} from '../source/public/news-reading-resolution.js';
import {newsEditionPageQuery,normalizeNewsEditionContext} from '../source/public/news-edition-context.js';

export const READING_CAPTURE_VERSION='dlkt-reading-edition-capture-1';
export const READING_CAPTURE_MAX_PAGES=512;
export const READING_CAPTURE_MAX_BYTES=32*1024*1024;
const exact=(value,fields)=>value!==null&&typeof value==='object'&&!Array.isArray(value)
 &&Object.keys(value).length===fields.length&&fields.every(field=>Object.hasOwn(value,field));
const instant=value=>Number.isSafeInteger(value)&&value>=0;
const normalizedQuery=value=>{const query=new URLSearchParams(value);query.sort();return query.toString();};
export const isReadingEditionCapture=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&value.version===READING_CAPTURE_VERSION;

/** Page-scoped evidence may expire earlier than the fixed reading plan. */
export function readingCaptureHeader(page){
 const {items,nextCursor,resolution,geographicPositions,...header}=page;
 if(page.editionExpiresAt!==undefined)header.expiresAt=newsEditionExpiry(page);
 return header;
}
const identities=sources=>sources.map(source=>JSON.stringify([source.kind,source.card.id,newsReadingRevision(source)])).sort();
export function assertCapturedMembership(page,item,sources){
 assert.equal(sources.length,item.story?.sourceTotal??1,'PUBLIC_EDITION_ORIGINALS_INCOMPLETE');
 if(item.story?.citationKeys!==undefined)assert.deepEqual(newsCitationKeys(sources),item.story.citationKeys,'PUBLIC_EDITION_STORY_CITATIONS');
 if(page.positionLease===true){
  const entry=page.resolution.entries.find(entry=>entry.outcome==='delivered'&&entry.itemKey===item.key);
  assert.ok(entry,'PUBLIC_EDITION_RESOLUTION_MEMBERSHIP');
  assert.deepEqual(identities(sources),entry.sources.map(source=>JSON.stringify([source.kind,source.id,source.revision])).sort(),
   'PUBLIC_EDITION_RESOLUTION_MEMBERSHIP');
  assert.deepEqual(newsCitationKeys(sources),entry.citationKeys,'PUBLIC_EDITION_STORY_CITATIONS');
 }
}

/** Observed responses are immutable inputs. Reconstructed originals stay outside
 * the wire page; a completed source chain cannot turn its preview into a new page. */
function capturedSources(record,city,now){
 assert.ok(Array.isArray(record.sources),'PUBLIC_EDITION_SOURCE_RECEIPTS');
 const expected=record.page.items.filter(item=>item.story?.nextSourcesCursor);
 assert.equal(record.sources.length,expected.length,'PUBLIC_EDITION_SOURCE_RECEIPTS');
 const groups=[],times=[];let receiptIndex=0,lastReceivedAt=record.receivedAt,responseCount=1;
 for(const item of record.page.items){
  let sources=[{kind:item.kind,card:item.card},...(item.story?.related??[])];
  if(item.story?.nextSourcesCursor){
   const captured=record.sources[receiptIndex++];
   assert.ok(exact(captured,['itemKey','pages'])&&captured.itemKey===item.key&&Array.isArray(captured.pages)
    &&captured.pages.length>0&&captured.pages.length<=READING_CAPTURE_MAX_PAGES,'PUBLIC_EDITION_SOURCE_RECEIPTS');
   let state=createNewsStorySourcesState(item,record.page,now??record.receivedAt,city);
   assert.ok(state,'PUBLIC_EDITION_STORY_SOURCES');
   for(const receipt of captured.pages){
    assert.ok(exact(receipt,['cursor','receivedAt','page'])&&instant(receipt.receivedAt)&&receipt.receivedAt>=lastReceivedAt,
     'PUBLIC_EDITION_SOURCE_RECEIPT_TIME');
    assert.equal(receipt.cursor,state.nextCursor,'PUBLIC_EDITION_SOURCE_CURSOR');
    assert.notEqual(state.nextCursor,null,'PUBLIC_EDITION_SOURCE_CURSOR');
    state=appendNewsStorySources(state,receipt.page,now??receipt.receivedAt,city);
    assert.ok(state,'PUBLIC_EDITION_STORY_SOURCES');
    lastReceivedAt=receipt.receivedAt;responseCount++;
   }
   assert.equal(state.nextCursor,null,'PUBLIC_EDITION_ORIGINALS_INCOMPLETE');sources=state.sources;
  }
  assertCapturedMembership(record.page,item,sources);groups.push(sources);times.push(lastReceivedAt);
 }
 return {groups,times,lastReceivedAt,responseCount};
}

/** Validate at the recorded completed-response times, not at plan creation.
 * A historical observation is not a renewed source lease. Supplying now additionally
 * requires every retained original response to remain usable at that actual time. */
export function validateReadingEditionCapture(value,{now}={}){
 assert.ok(exact(value,['version','release','request','city','pages'])&&isReadingEditionCapture(value),'PUBLIC_EDITION_CAPTURE');
 assert.ok(exact(value.release,['gitCommitSha','manifestSha256'])&&/^[a-f0-9]{40}$/u.test(value.release.gitCommitSha)
  &&/^[a-f0-9]{64}$/u.test(value.release.manifestSha256),'PUBLIC_EDITION_CAPTURE_RELEASE');
 assert.ok(typeof value.request==='string'&&value.request.length<=4096,'PUBLIC_EDITION_CAPTURE_REQUEST');
 assert.ok(Array.isArray(value.pages)&&value.pages.length>0&&value.pages.length<=READING_CAPTURE_MAX_PAGES,'PUBLIC_EDITION_CAPTURE_LIMIT');
 assert.ok(Buffer.byteLength(JSON.stringify(value))+1<=READING_CAPTURE_MAX_BYTES,'PUBLIC_EDITION_CAPTURE_LIMIT');
 assert.ok(now===undefined||instant(now),'PUBLIC_EDITION_CAPTURE_TIME');
 const first=value.pages[0]?.page;
 const city=value.city??undefined;
 const context=normalizeNewsEditionContext({language:first?.language,cityId:first?.cityId,city,countryCode:first?.countryCode,
  cityConfirmed:first?.cityConfirmed===true,geographicHome:first?.geographicPackages!==undefined,filter:first?.filter,
  period:first?.period,sourceScope:first?.sourceScope??'edition',selection:first?.selection??'browse',
  ...(first?.neighborhood!==undefined?{neighborhood:first.neighborhood}:{}),
  ...(first?.editionExpiresAt!==undefined?{pageLease:true}:{}),...(first?.positionLease===true?{positionLease:true}:{})});
 assert.ok(context&&Boolean(city) === (first.cityId!==null),'PUBLIC_EDITION_CAPTURE_CONTEXT');
 assert.equal(normalizedQuery(value.request),normalizedQuery(newsEditionPageQuery(context,null).toString()),'PUBLIC_EDITION_CAPTURE_REQUEST');
 let header,cursor=null,ledger=EMPTY_NEWS_RESOLUTION,lastReceivedAt=0,responseCount=0;
 const cursors=new Set(),events=new Set(),urls=new Set(),ids=new Set(),originalIdentities=new Set(),records=[];
 for(const record of value.pages){
  assert.ok(exact(record,['cursor','receivedAt','page','sources'])&&instant(record.receivedAt)&&record.receivedAt>=lastReceivedAt,
   'PUBLIC_EDITION_CAPTURE_RECEIPT');
  assert.equal(record.cursor,cursor,'PUBLIC_EDITION_BAD_CURSOR');
  const {page}=record;
  assert.ok(validNewsPage(page,now??record.receivedAt,city),'PUBLIC_EDITION_INVALID_OR_EXPIRED');
  assert.ok(page.filteredTotal===page.total&&page.total<=5000,'PUBLIC_EDITION_TOTAL');
  const metadata=readingCaptureHeader(page);header??=metadata;
  assert.deepEqual(metadata,header,'PUBLIC_EDITION_CHANGED');
  if(page.positionLease===true)ledger=appendNewsReadingResolution(ledger,page);
  const complete=capturedSources(record,city,now);responseCount+=complete.responseCount;
  assert.ok(responseCount<=READING_CAPTURE_MAX_PAGES,'PUBLIC_EDITION_CAPTURE_LIMIT');
  for(const [index,item]of page.items.entries()){
   const key=item.story?.key??item.key;assert.ok(!events.has(key),'PUBLIC_EDITION_DUPLICATE_EVENT');events.add(key);
   for(const {kind,card}of complete.groups[index]){
    const identity=kind==='global'?card.identity:card.sourceUrl;
    assert.ok(!urls.has(card.sourceUrl)&&!ids.has(card.id)&&!originalIdentities.has(identity),'PUBLIC_EDITION_DUPLICATE_ORIGINAL');
    urls.add(card.sourceUrl);ids.add(card.id);originalIdentities.add(identity);
   }
  }
  const resolved=page.positionLease===true?ledger.entries.length:events.size;
  assert.ok(resolved<=page.total&&urls.size<=page.articleTotal,'PUBLIC_EDITION_OVERFLOW');
  if(page.nextCursor!==null){
   assert.ok(resolved<page.total&&(page.positionLease===true||page.items.length>0)&&!cursors.has(page.nextCursor),'PUBLIC_EDITION_BAD_CURSOR');
   cursors.add(page.nextCursor);
  }else assert.equal(record,value.pages.at(-1),'PUBLIC_EDITION_TRAILING_PAGES');
  records.push({...record,completeSources:complete.groups,sourceReceivedAt:complete.times});
  cursor=page.nextCursor;lastReceivedAt=complete.lastReceivedAt;
 }
 assert.equal(cursor,null,'PUBLIC_EDITION_INCOMPLETE');
 const eventsTotal=header.positionLease===true?ledger.entries.length:events.size;
 const originals=header.positionLease===true?ledger.sourceCount:urls.size;
 assert.equal(eventsTotal,header.total,'PUBLIC_EDITION_INCOMPLETE');assert.equal(originals,header.articleTotal,'PUBLIC_EDITION_ORIGINALS_INCOMPLETE');
 assert.ok(Date.parse(newsEditionExpiry(header))>(now??lastReceivedAt),'PUBLIC_EDITION_INVALID_OR_EXPIRED');
 return {records,header,ledger,events:eventsTotal,originals,deliveredEvents:events.size,deliveredOriginals:urls.size,
  unavailableEvents:ledger.unavailable.length,unavailableOriginals:ledger.unavailable.reduce((sum,entry)=>sum+entry.sources.length,0)};
}
