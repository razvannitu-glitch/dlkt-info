import {localeFromPreference,type Locale} from '../i18n/locale.js';
import {validCity,type City} from '../local/contracts.js';
import {validNewsNeighborhood} from '../local/edition-area.js';
import {geographicHomeAvailable,validNewsCityId,validNewsCountryCode,validNewsSelection,validNewsSourceScope,validNewsStreamFilter,type NewsPage,type NewsSelection,type NewsSourceScope} from './news-page-contracts.js';
import {currentNewsDayWindow,validNewsPeriod,type NewsDayWindow,type NewsPeriod} from './news-day.js';
import type {NewsStreamFilter} from './news-stream.js';

/** Geography, reading language and transport policy are independent dimensions.
 * This module is browser-safe, pure and has no network or presentation side effects. */
export interface NewsContinuationContext {
 readonly language:string;readonly cityId:string|null;readonly cityConfirmed?:boolean;readonly neighborhood?:string;
 readonly geographicHome?:boolean;readonly countryCode?:string|null;readonly filter:NewsStreamFilter;readonly city?:City;
 readonly period?:NewsPeriod;readonly sourceScope?:NewsSourceScope;readonly selection?:NewsSelection;readonly pageLease?:true;readonly positionLease?:true;
}
export interface NewsEditionContext extends NewsContinuationContext {
 readonly language:Locale;readonly cityConfirmed:boolean;readonly geographicHome:boolean;readonly countryCode:string|null;
 readonly period:NewsPeriod;readonly sourceScope:NewsSourceScope;readonly selection:NewsSelection;
}
export interface NewsEditionSession {
 readonly context:NewsEditionContext;readonly day:NewsDayWindow|null;readonly readingKey:string;readonly key:string;
}

/** Snapshot caller-owned objects before any asynchronous request. Reject unknown
 * language/filter/policy inputs before they can cancel a valid active reading. */
export function normalizeNewsEditionContext(input:NewsContinuationContext):NewsEditionContext|null {
 if(!input||typeof input!=='object')return null;
 const language=localeFromPreference(input.language);
 const {cityId,city,cityConfirmed,geographicHome,countryCode,filter,neighborhood,pageLease,positionLease}=input;
 const period=input.period??'recent',sourceScope=input.sourceScope??'edition',selection=input.selection??'browse';
 if(language===null||!validNewsStreamFilter(filter)||!validNewsPeriod(period)||!validNewsSourceScope(sourceScope)||!validNewsSelection(selection)
  ||input.period===null||input.sourceScope===null||input.selection===null
  ||cityId!==null&&!validNewsCityId(cityId)||city!==undefined&&(!validCity(city)||city.id!==cityId)
  ||countryCode!==undefined&&countryCode!==null&&!validNewsCountryCode(countryCode)
  ||city!==undefined&&countryCode!==undefined&&countryCode!==null&&countryCode!==city.countryCode
  ||cityConfirmed!==undefined&&typeof cityConfirmed!=='boolean'||cityConfirmed===true&&(cityId===null||city===undefined)
  ||geographicHome!==undefined&&typeof geographicHome!=='boolean'
  ||pageLease!==undefined&&(pageLease!==true||selection==='nf')
   ||positionLease!==undefined&&(positionLease!==true||pageLease!==true||selection==='nf')
  ||neighborhood!==undefined&&(cityConfirmed!==true||geographicHome!==true||!validNewsNeighborhood(neighborhood)))return null;
 const country=city?.countryCode??countryCode??null;
 if(geographicHome===true&&!geographicHomeAvailable(filter,cityId,country,true))return null;
 // A parent-city label is not neighborhood evidence. Preserve the existing
 // city-only fallback without creating a different geographic fact.
 const area=neighborhood!==undefined&&city!==undefined&&validNewsNeighborhood(neighborhood,city)?neighborhood:undefined;
 return Object.freeze({language,cityId,cityConfirmed:cityConfirmed===true,geographicHome:geographicHome===true,
  countryCode:country,filter,period,sourceScope,selection,...(area===undefined?{}:{neighborhood:area}),
  ...(city===undefined?{}:{city:Object.freeze({...city})}),...(pageLease===true?{pageLease:true as const}:{}),...(positionLease===true?{positionLease:true as const}:{})});
}

/** One canonical edition context has two deliberately different identities.
 * The reading key owns membership and the retained prefix. All-source membership
 * is independent of presentation language; the edition-source selector retains
 * its language filter. The request key always binds locale and transport policy.
 * A lease change fences old requests/cursors without erasing the reading.
 * The rolling edition has no calendar day; Today uses the reviewed city timezone. */
export function newsEditionSession(input:NewsContinuationContext,now:number,previousDay:NewsDayWindow|null=null):NewsEditionSession|null {
 const context=normalizeNewsEditionContext(input);if(context===null)return null;
 const timezone=context.city?.timezone??'UTC';
 const day=context.period==='today'?currentNewsDayWindow(now,timezone,previousDay):null;
 const readingKey=JSON.stringify([context.sourceScope==='all'?null:context.language,context.cityId,context.neighborhood??null,context.cityConfirmed,
  context.geographicHome,context.countryCode,timezone,context.filter,context.period,context.sourceScope,
  context.selection,day?.date??null]);
 const key=JSON.stringify([readingKey,context.language,context.pageLease===true,context.positionLease===true]);
 return Object.freeze({context,day,readingKey,key});
}

/** URL construction and the response envelope use the same normalized fields. */
export function newsEditionPageQuery(context:NewsEditionContext,cursor:string|null):URLSearchParams {
 const query=new URLSearchParams({lang:context.language,category:context.filter,period:context.period,sourceScope:context.sourceScope});
 query.set('readingFields','4');
 if(context.pageLease===true)query.set('lease',context.positionLease===true?'page2':'page');
 if(context.selection==='nf')query.set('selection','nf');
 if(context.neighborhood!==undefined)query.set('neighborhood',context.neighborhood);
 if(context.cityConfirmed)query.set('cityConfirmed','1');
 if(context.geographicHome)query.set('geographicHome','3');
 if(context.cityId!==null)query.set('city',context.cityId);
 if(context.countryCode!==null)query.set('country',context.countryCode);
 if(cursor!==null)query.set('cursor',cursor);
 return query;
}

/** Additional binding after the existing cryptographic/structural page validation.
 * A legacy non-leased response is compatible with a requested page lease;
 * an unrequested leased response is not. All source/rights checks remain upstream. */
export function matchesNewsEditionContext(page:NewsPage,context:NewsEditionContext):boolean {
 return (context.pageLease===true||page.editionExpiresAt===undefined)
  &&(page.positionLease===true)===(context.positionLease===true)
  &&(page.resolution!==undefined)===(context.positionLease===true)
  &&page.language===context.language&&page.cityId===context.cityId&&page.neighborhood===context.neighborhood
  &&(page.cityConfirmed===true)===context.cityConfirmed&&page.countryCode===context.countryCode
  &&page.filter===context.filter&&page.period===context.period&&(page.sourceScope??'edition')===context.sourceScope
  &&(page.selection??'browse')===context.selection;
}
