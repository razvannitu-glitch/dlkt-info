import {createHash} from 'node:crypto';
import type {Locale} from '../i18n/locale.js';
import {NEWS_MAX_RESPONSE_BYTES,newsReadingRevision,type NewsPage,type NewsPageItem,type NewsStorySource,type NativeReadingField,type NativeNewsReading} from './news-page-contracts.js';

import {confirmsFieldLanguage} from './field-language.js';
import {confirmsExpandedFieldLanguage} from './field-language-expanded.js';

const checked=new WeakMap<NewsStorySource['card'],Map<Locale,readonly NativeReadingField[]>>();

/** Compact evidence selects the existing signed preview order. Keep this
 * deterministic ordering separate from the final prepared reading proof. */
export function nativeOriginalFields(source:NewsStorySource,locale:Locale):readonly NativeReadingField[] {
 const previous=checked.get(source.card),cached=previous?.get(locale);
 if(cached)return cached;
 const summary=source.kind==='local'?source.card.news?.summary:source.card.summary;
 const title=source.card.title,fields:NativeReadingField[]=[];
 if(confirmsFieldLanguage(title,locale))fields.push('title');
 if(summary?.trim()&&summary.trim()!==title.trim()&&confirmsFieldLanguage(summary,locale))fields.push('summary');
 const results=previous??new Map<Locale,readonly NativeReadingField[]>();
 results.set(locale,fields);if(!previous)checked.set(source.card,results);
 return fields;
}
export function completeNativeOriginal(source:NewsStorySource,locale:Locale):boolean {
 return nativeOriginalFields(source,locale).length===2;
}

const MAX_NATIVE_RECEIPTS=4096,RETRY_AFTER_MS=30_000;
const preparedFields=new Map<string,{readonly promise:Promise<readonly NativeReadingField[]>;readonly until:number}>();
const normalized=(text:string):string=>text.normalize('NFC').trim().replace(/\s+/gu,' ');
/** Exact field bytes, not a publisher tag or a mutable object identity, own the
 * prepared evidence. The source receipt is bound separately when delivered.
 * Concurrent readers share inference; inconclusive results are retried later. */
export function prepareNativeOriginalFields(source:NewsStorySource,locale:Locale):Promise<readonly NativeReadingField[]>{
 const title=source.card.title,summary=source.kind==='local'?source.card.news?.summary:source.card.summary;
 const key=createHash('sha256').update(JSON.stringify([locale,title,summary??null])).digest('hex'),now=Date.now();
 const previous=preparedFields.get(key);if(previous&&previous.until>now)return previous.promise;
 if(previous)preparedFields.delete(key);
 if(preparedFields.size>=MAX_NATIVE_RECEIPTS){
  const first=preparedFields.keys().next().value;if(first!==undefined)preparedFields.delete(first);
 }
 const promise=(async()=>{
  const fields:NativeReadingField[]=[];
  if(await confirmsExpandedFieldLanguage(title,locale))fields.push('title');
  if(summary?.trim()&&normalized(summary)!==normalized(title)&&await confirmsExpandedFieldLanguage(summary,locale))fields.push('summary');
  return Object.freeze(fields);
 })();
 const receipt={promise,until:now+RETRY_AFTER_MS};preparedFields.set(key,receipt);
 // Complete immutable positive evidence can be reused for a longer bounded
 // interval. A partial result can acquire newly available model evidence.
 void promise.then(fields=>{
  if(fields.length===2&&preparedFields.get(key)===receipt)preparedFields.set(key,{promise,until:Date.now()+600_000});
 },()=>{if(preparedFields.get(key)===receipt)preparedFields.delete(key);});
 return promise;
}
function withNativeProof(item:NewsPageItem,nativeReading:NativeNewsReading|null):NewsPageItem{
 return item.story?Object.freeze({...item,story:Object.freeze({...item.story,nativeReading})}):Object.freeze({...item,nativeReading});
}
/** Enrich only the already admitted preview. Neither source pagination nor
 * the ranked original, event identity, category, geography or cursor changes.
 * Recheck the previously selected original first so equal proof does not
 * replace a reading source merely because a later model became available. */
async function preparedNativeProof(item:NewsPageItem,locale:Locale):Promise<NativeNewsReading|null>{
 const originals:readonly NewsStorySource[]=[item,...(item.story?.related??[])];
 const previous=item.story?.nativeReading??item.nativeReading;
 const selected=previous?.locale===locale?originals.find(source=>source.card.id===previous.sourceId&&newsReadingRevision(source)===previous.revision):undefined;
 const candidates=selected?[selected,...originals.filter(source=>source!==selected)]:originals;
 let winner:NativeNewsReading|null=null,quality=0;
 for(const source of candidates){
  const revision=newsReadingRevision(source);if(!revision)continue;
  const fields=await prepareNativeOriginalFields(source,locale);
  // A verified title is more useful than summary-only; a complete pair
  // must belong to one and the same original, never splice two reports.
  const next=fields.length===2?3:fields[0]==='title'?2:fields[0]==='summary'?1:0;
  if(next>quality){
   winner=Object.freeze({locale,sourceId:source.card.id,revision,...(fields.length===1?{field:fields[0]!}:{})});
   quality=next;
  }
  if(quality===3)break;
 }
 return winner;
}
/** Used only for the modern readingFields representation. Start with null
 * proofs, not stale compact claims. Add independently checked proofs only
 * within the existing byte ceiling; the complete original inventory stays. */
export async function withPreparedNativeReadings(page:NewsPage):Promise<NewsPage>{
 const items=page.items.map(item=>withNativeProof(item,null));
 let bytes=Buffer.byteLength(JSON.stringify({...page,items}),'utf8');
 for(const [index,item] of page.items.entries()){
  const proof=await preparedNativeProof(item,page.language);if(!proof)continue;
  const candidate=withNativeProof(item,proof),base=items[index]!;
  const delta=Buffer.byteLength(JSON.stringify(candidate),'utf8')-Buffer.byteLength(JSON.stringify(base),'utf8');
  if(bytes+delta>NEWS_MAX_RESPONSE_BYTES)continue;
  items[index]=candidate;bytes+=delta;
 }
 return Object.freeze({...page,items:Object.freeze(items)});
}
