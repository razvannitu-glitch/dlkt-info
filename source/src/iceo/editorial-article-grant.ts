import {LOCALES,localeFromPreference,type Locale} from '../i18n/locale.js';
import {SOURCE_LICENSES} from './credits.js';
import {editorialExact,editorialObject} from './editorial-translation-contracts.js';
import type {NewsStorySource} from './news-page-contracts.js';

type Authority=Record<string,unknown>;

/** Only the server's pinned private registry is accepted. Naming a publisher,
 * or finding a Creative Commons link in a feed footer, does not issue a grant. */
export function grantListsTarget(grant:Authority,locale:Locale):boolean {
 if(!Object.hasOwn(grant,'articleReview')&&!Object.hasOwn(grant,'targetLanguages'))return grant.targetLanguage===locale;
 const {targetLanguages,articleReview}=grant;
 if(Object.hasOwn(grant,'targetLanguage')||grant.kind!=='global'||grant.cityId!==null||grant.evidenceUrl!==grant.sourceUrl
  ||!editorialObject(articleReview)||!editorialExact(articleReview,['type','byline','licenseUrl','sourceIds','exceptionsReviewed'])
  ||articleReview.type!=='reviewed-open-text-v1'||articleReview.exceptionsReviewed!==true||typeof articleReview.byline!=='string'
  ||articleReview.byline.trim().length===0||articleReview.byline.length>600||typeof articleReview.licenseUrl!=='string')return false;
 const ids=articleReview.sourceIds;
 if(!Array.isArray(ids)||ids.length===0||ids.length>8||new Set(ids).size!==ids.length
  ||!ids.every(id=>typeof id==='string'&&Object.hasOwn(SOURCE_LICENSES,id)&&SOURCE_LICENSES[id]===articleReview.licenseUrl))return false;
 return Array.isArray(targetLanguages)&&targetLanguages.length>0&&targetLanguages.length<=LOCALES.length
  &&new Set(targetLanguages).size===targetLanguages.length&&targetLanguages.every(code=>localeFromPreference(code)!==null)
  &&targetLanguages.includes(locale);
}

/** Project one explicitly listed language onto the ordinary exact per-field
 * authority. prepareEditorialReading still checks all original reference fields,
 * permissions, time bounds, translator version and language/detection evidence. */
export function grantForOriginal(grant:Authority,original:NewsStorySource,locale:Locale):Authority|null {
 if(!Object.hasOwn(grant,'articleReview'))return grant;
 const {articleReview,targetLanguages,...exact}=grant;
 if(!grantListsTarget(grant,locale)||!editorialObject(articleReview)||original.kind!=='global')return null;
 const {card}=original,ids=articleReview.sourceIds;
 if(card.kind!=='publication'||card.sourceState!=='verified'||card.sourceUrl!==grant.evidenceUrl
  ||card.byline!==articleReview.byline||card.licenseUrl!==articleReview.licenseUrl||!Array.isArray(ids)
  ||ids.length!==card.sourceIds.length||!card.sourceIds.every(id=>ids.includes(id)))return null;
 return {...exact,targetLanguage:locale};
}
