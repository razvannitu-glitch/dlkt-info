import {createHash} from 'node:crypto';
import {prepareReadingLanguage} from './reading-language-preparation.js';
import {newsroomRevisionPayload,type NewsroomReadings,type NewsroomReading} from './newsroom-readings.js';
import type {Locale} from '../i18n/locale.js';

/** Editorial authority and source evidence remain separate from the shared
 * ICEO 2 language receipts. The exact signed authoring row must still match. */
async function preparedRow(row:NewsroomReading,locale:Locale):Promise<boolean> {
 const payload=newsroomRevisionPayload(row);
 const digest=createHash('sha256').update(payload).digest('hex');
 if(row.revision!==locale+'-'+digest.slice(0,24))return false;
 const fields=await prepareReadingLanguage(row.title,row.summary,locale);
 return fields.length===2&&row.revision===locale+'-'+digest.slice(0,24)&&newsroomRevisionPayload(row)===payload;
}
/** Only the existing structurally validated upstream catalogue reaches here.
 * No external inference, authorization, or mutation of the original evidence. */
export async function prepareNewsroomCatalog(snapshot:NewsroomReadings):Promise<NewsroomReadings> {
 const rows:NewsroomReading[]=[];
 for(const row of snapshot.rows)if(await preparedRow(row,snapshot.locale))rows.push(row);
 return Object.freeze({version:1 as const,locale:snapshot.locale,rows:Object.freeze(rows)});
}
