import {createHash} from 'node:crypto';
import {prepareReadingLanguage} from './reading-language-preparation.js';
import {newsroomRevisionPayload,type NewsroomReadings,type NewsroomReading} from './newsroom-readings.js';
import type {Locale} from '../i18n/locale.js';
import {NEWS_MAX_RESPONSE_BYTES,type NewsPage,type NewsPageItem} from './news-page-contracts.js';
import {verifyPreparedEditorialReading} from './reviewed-event-briefs.js';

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

/** ICEO 2 delivery: check only catalogue rows for this exact page. Keep
 * originals, source order, signed continuations and edition expiry intact.
 * No provider dispatch or invented text; unresolved rows remain explicit null. */
export async function withPreparedEditorialReadings(page:NewsPage,snapshot:NewsroomReadings|null,clock:()=>number=Date.now):Promise<NewsPage> {
 const items:NewsPageItem[]=page.items.map(item=>Object.freeze({...item,editorialReading:null}));
 let bytes=Buffer.byteLength(JSON.stringify({...page,items}),'utf8');
 // A legacy wire response is safer than exceeding the existing hard limit.
 if(bytes>NEWS_MAX_RESPONSE_BYTES)return page;
 if(snapshot?.locale===page.language){
  const rows=new Map(snapshot.rows.map(row=>[row.key,row]));
  for(const [index,item] of items.entries()){
   if(clock()>=Date.parse(page.expiresAt))break;
   const row=rows.get(item.story?.key??item.key);if(!row)continue;
   const receipt=Object.freeze({locale:page.language,row});
   const checked=await verifyPreparedEditorialReading(item,page.language,receipt);
   if(!checked||checked.expiry<=clock()||!await preparedRow(row,page.language)||checked.expiry<=clock()||clock()>=Date.parse(page.expiresAt))continue;
   const candidate=Object.freeze({...item,editorialReading:receipt});
   const delta=Buffer.byteLength(JSON.stringify(candidate),'utf8')-Buffer.byteLength(JSON.stringify(item),'utf8');
   if(bytes+delta>NEWS_MAX_RESPONSE_BYTES)continue;
   items[index]=candidate;bytes+=delta;
  }
 }
 return Object.freeze({...page,items:Object.freeze(items)});
}
