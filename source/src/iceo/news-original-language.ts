import type {Locale} from '../i18n/locale.js';
import {newsOriginalLanguage,type NewsStorySource} from './news-page-contracts.js';
import {newsLanguageMatches} from './news-sources.js';

import {confirmsFieldLanguage} from './field-language.js';

const checked=new WeakMap<NewsStorySource['card'],Map<Locale,boolean>>();

/** Publisher edition is a hint. Both fields must also supply unambiguous language evidence. */
export function completeNativeOriginal(source:NewsStorySource,locale:Locale):boolean {
 if(!newsLanguageMatches(newsOriginalLanguage(source),locale))return false;
 const previous=checked.get(source.card),cached=previous?.get(locale);
 if(cached!==undefined)return cached;
 const summary=source.kind==='local'?source.card.news?.summary:source.card.summary;
 const title=source.card.title;
 const accepted=Boolean(summary?.trim()&&summary.trim()!==title.trim()&&confirmsFieldLanguage(title,locale)&&confirmsFieldLanguage(summary,locale));
 const results=previous??new Map<Locale,boolean>();
 results.set(locale,accepted);if(!previous)checked.set(source.card,results);
 return accepted;
}
