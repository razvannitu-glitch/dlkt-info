import {createHash} from 'node:crypto';
import {confirmsFieldLanguage} from './field-language.js';
import {newsroomRevisionPayload,type NewsroomReadings,type NewsroomReading} from './newsroom-readings.js';
import type {Locale} from '../i18n/locale.js';

/** Readiness is evidence about both actual fields, not just a locale/revision label.
 * The authoritative catalogue and original-evidence matching remain distinct.
 * No supplier invocation, source rewrite, cache debit or new editorial approval. */
const MAX_LANGUAGE_RECEIPTS=4096;
const receipts=new Map<string,boolean>();
const preparedSnapshots=new WeakMap<NewsroomReadings,NewsroomReadings>();
const normalized=(value:string):string=>value.normalize('NFC').trim().replace(/\s+/gu,' ');
function preparedRow(row:NewsroomReading,locale:Locale):boolean {
 const digest=createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex');
 if(row.revision!==locale+'-'+digest.slice(0,24))return false;
 // Full digest, target locale and exact immutable text/attribution, not the
 // shortened public revision alone. A later correction is independently read.
 const key=locale+':'+digest,cached=receipts.get(key);
 if(cached!==undefined)return cached;
 const title=normalized(row.title),summary=normalized(row.summary);
 const valid=title!==summary&&confirmsFieldLanguage(row.title,locale)&&confirmsFieldLanguage(row.summary,locale);
 if(receipts.size>=MAX_LANGUAGE_RECEIPTS){
  const first=receipts.keys().next().value;
  if(first!==undefined)receipts.delete(first);
 }
 receipts.set(key,valid);return valid;
}
/** Called only with a structurally validated, current upstream catalogue. The
 * browser still checks the exact admitted source evidence before presentation.
 * Unconfirmed rows are missing prepared readings, not deleted news cards. */
export function prepareNewsroomCatalog(snapshot:NewsroomReadings):NewsroomReadings {
 const existing=preparedSnapshots.get(snapshot);
 if(existing)return existing;
 const rows=Object.freeze(snapshot.rows.filter(row=>preparedRow(row,snapshot.locale)));
 const result=Object.freeze({version:1 as const,locale:snapshot.locale,rows});
 preparedSnapshots.set(snapshot,result);return result;
}
