import {LOCALES,type Locale} from '../i18n/locale.js';
import {NEWS_MAX_RESPONSE_BYTES,newsOriginalLanguage,newsReadingRevision,nativeOriginalReadingPayload,type NewsPage,type NewsPageItem,type NewsStorySource,type NativeReadingField,type NativeNewsReading,type NativeOriginalReading} from './news-page-contracts.js';
import {newsLanguageMatches} from './news-sources.js';

import {confirmsFieldLanguage} from './field-language.js';
import {prepareReadingLanguage} from './reading-language-preparation.js';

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

/** Source identity/revision is bound separately; the shared language engine
 * owns exact field inference and receipt lifetimes for every reading path. */
export function prepareNativeOriginalFields(source:NewsStorySource,locale:Locale):Promise<readonly NativeReadingField[]>{
 return prepareReadingLanguage(source.card.title,source.kind==='local'?source.card.news?.summary:source.card.summary,locale);
}
function withNativeProof(item:NewsPageItem,nativeReading:NativeNewsReading|null):NewsPageItem{
 const {nativeOriginalReadings:_auxiliary,...original}=item;
 return item.story?Object.freeze({...original,story:Object.freeze({...item.story,nativeReading})}):Object.freeze({...original,nativeReading});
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
export async function withPreparedNativeReadings(page:NewsPage,includeOriginalReadings=false):Promise<NewsPage>{
 const items=page.items.map(item=>withNativeProof(item,null));
 let bytes=Buffer.byteLength(JSON.stringify({...page,items}),'utf8');
 for(const [index,item] of page.items.entries()){
  const proof=await preparedNativeProof(item,page.language);if(!proof)continue;
  const candidate=withNativeProof(item,proof),base=items[index]!;
  const delta=Buffer.byteLength(JSON.stringify(candidate),'utf8')-Buffer.byteLength(JSON.stringify(base),'utf8');
  if(bytes+delta>NEWS_MAX_RESPONSE_BYTES)continue;
  items[index]=candidate;bytes+=delta;
 }
 const prepared=Object.freeze({...page,items:Object.freeze(items)});
 return includeOriginalReadings?withPreparedNativeOriginalReadings(prepared):prepared;
}

/** Additional native evidence has one bounded preparation window per page,
 * one hinted candidate locale per admitted original, and no new acquisition. */
export const NATIVE_ORIGINAL_PREPARATION_MS=1500;
type OriginalPreparation=(source:NewsStorySource,locale:Locale)=>Promise<readonly NativeReadingField[]>;
const noFields:readonly NativeReadingField[]=Object.freeze([]);
export async function withPreparedNativeOriginalReadings(page:NewsPage,prepare:OriginalPreparation=prepareNativeOriginalFields,
 clock:()=>number=()=>performance.now()):Promise<NewsPage>{
 const items:NewsPageItem[]=page.items.map(({nativeOriginalReadings:_previous,...item})=>Object.freeze(item));
 let bytes=Buffer.byteLength(JSON.stringify({...page,items}),'utf8');
 const deadline=clock()+NATIVE_ORIGINAL_PREPARATION_MS;
 originals:for(const [index,item] of page.items.entries()){
  const proofs:NativeOriginalReading[]=[];
  for(const source of [item,...(item.story?.related??[])]){
   const hint=newsOriginalLanguage(source),locale=LOCALES.find(value=>newsLanguageMatches(hint,value.code))?.code;
   if(locale===undefined||locale===page.language)continue;
   const remaining=deadline-clock();if(!Number.isFinite(remaining)||remaining<=0)break originals;
   const payload=nativeOriginalReadingPayload(source),revision=newsReadingRevision(source);
   if(payload===null||revision===undefined)continue;
   let timer:ReturnType<typeof setTimeout>|undefined;
   let verified:readonly NativeReadingField[];
   try{
    verified=await Promise.race([Promise.resolve().then(()=>prepare(source,locale)).catch(()=>noFields),
     new Promise<readonly NativeReadingField[]>(resolve=>{timer=setTimeout(()=>resolve(noFields),remaining);})]);
   }finally{clearTimeout(timer);}
   const completed=clock();if(!Number.isFinite(completed)||completed>=deadline)break originals;
   // Capture before inference and recompare after it: an async proof cannot
   // follow changed text, metadata or a different original with the same feed hash.
   if(payload!==nativeOriginalReadingPayload(source)||revision!==newsReadingRevision(source))continue;
   const fields:NativeOriginalReading['fields']|null=verified.length===2&&verified[0]==='title'&&verified[1]==='summary'
    ?Object.freeze(['title','summary'] as const):verified.length===1&&verified[0]==='title'?Object.freeze(['title'] as const)
    :verified.length===1&&verified[0]==='summary'?Object.freeze(['summary'] as const):null;
   if(fields===null)continue;
   const proof=Object.freeze({locale,sourceId:source.card.id,revision,fields,payload});
   const candidate=Object.freeze({...items[index]!,nativeOriginalReadings:Object.freeze([...proofs,proof])});
   const delta=Buffer.byteLength(JSON.stringify(candidate),'utf8')-Buffer.byteLength(JSON.stringify(items[index]),'utf8');
   if(bytes+delta>NEWS_MAX_RESPONSE_BYTES)continue;
   proofs.push(proof);items[index]=candidate;bytes+=delta;
  }
 }
 return Object.freeze({...page,items:Object.freeze(items)});
}
