import type {Locale} from '../i18n/locale.js';
import {type NewsStorySource,type NativeReadingField} from './news-page-contracts.js';

import {confirmsFieldLanguage} from './field-language.js';

const checked=new WeakMap<NewsStorySource['card'],Map<Locale,readonly NativeReadingField[]>>();

/** A publisher can print several languages. Each field needs independent evidence. */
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

/** Share the server's deterministic source preference with editorial preparation.
 * A title-only proof wins a summary-only tie; existing source order breaks other ties. */
export function preferredNativeOriginal(sources:readonly NewsStorySource[],locale:Locale):{
 readonly source:NewsStorySource|undefined;readonly fields:readonly NativeReadingField[];
} {
 let selected:NewsStorySource|undefined,fields:readonly NativeReadingField[]=[];
 for(const source of sources){
  const proof=nativeOriginalFields(source,locale);
  if(proof.length>fields.length||proof.length===1&&fields[0]==='summary'&&proof[0]==='title'){
   selected=source;fields=proof;
  }
  if(fields.length===2)break;
 }
 return {source:selected,fields};
}
