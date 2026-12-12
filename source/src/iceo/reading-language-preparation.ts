import {createHash} from 'node:crypto';
import {localeFromPreference,type Locale} from '../i18n/locale.js';
import {confirmsExpandedFieldLanguage} from './field-language-expanded.js';

export type PreparedReadingField='title'|'summary';
type FieldVerifier=(value:string,locale:Locale)=>Promise<boolean>;
interface Receipt {promise:Promise<boolean>;pending:boolean;expiresAt:number}
const MAX_FIELD_LENGTH=12_000,MAX_RECEIPTS=4096,MAX_ACTIVE=64;
const CONFIRMED_MS=600_000,UNCONFIRMED_MS=30_000;
const empty=Object.freeze([] as PreparedReadingField[]);
const no=Promise.resolve(false);
const text=(value:unknown):value is string=>typeof value==='string'&&value.length<=MAX_FIELD_LENGTH&&value.trim().length>0;
const normalized=(value:string):string=>value.normalize('NFC').trim().replace(/\s+/gu,' ');

/** ICEO 2 language evidence owner. Exact text and target locale only.
 * Evidence never authorizes a source, translation provider, or publication.
 * A field is not a factual-accuracy certification. All three reading paths
 * use the same bounded inference receipts, with no external requests. */
export class ReadingLanguagePreparation {
 private readonly receipts=new Map<string,Receipt>();
 private active=0;
 constructor(private readonly verify:FieldVerifier=confirmsExpandedFieldLanguage,
  private readonly clock:()=>number=Date.now,private readonly capacity=MAX_RECEIPTS,
  private readonly activeLimit=MAX_ACTIVE){
  if(typeof verify!=='function'||typeof clock!=='function'||!Number.isSafeInteger(capacity)||capacity<1||capacity>MAX_RECEIPTS
   ||!Number.isSafeInteger(activeLimit)||activeLimit<1||activeLimit>MAX_ACTIVE||activeLimit>capacity)throw Error('ICEO2_LANGUAGE_LIMITS');
 }
 confirm(value:unknown,locale:Locale):Promise<boolean>{
  if(!text(value)||typeof locale!=='string'||localeFromPreference(locale)!==locale)return no;
  const now=this.clock();if(!Number.isFinite(now))return no;
  const key=createHash('sha256').update(JSON.stringify([locale,value])).digest('hex');
  const current=this.receipts.get(key);
  if(current&&(current.pending||now<current.expiresAt))return current.promise;
  if(current)this.receipts.delete(key);
  // Never evict active evidence or start unbounded inference during a burst.
  // An overloaded or inconclusive field is not a confirmed reading.
  if(this.active>=this.activeLimit)return no;
  if(this.receipts.size>=this.capacity){
   for(const [old,receipt] of this.receipts){if(!receipt.pending){this.receipts.delete(old);break;}}
   if(this.receipts.size>=this.capacity)return no;
  }
  const receipt:Receipt={promise:no,pending:true,expiresAt:0};
  this.active++;
  receipt.promise=Promise.resolve().then(()=>this.verify(value,locale)).then(result=>result===true,()=>false).then(confirmed=>{
   this.active--;receipt.pending=false;
   const completed=this.clock();
   if(!Number.isFinite(completed)){this.receipts.delete(key);return false;}
   receipt.expiresAt=completed+(confirmed?CONFIRMED_MS:UNCONFIRMED_MS);
   return confirmed;
  });
  this.receipts.set(key,receipt);return receipt.promise;
 }
 async fields(title:unknown,summary:unknown,locale:Locale):Promise<readonly PreparedReadingField[]>{
  if(typeof locale!=='string'||localeFromPreference(locale)!==locale)return empty;
  const fields:PreparedReadingField[]=[];
  if(await this.confirm(title,locale))fields.push('title');
  if(text(summary)&&(!text(title)||normalized(summary)!==normalized(title))&&await this.confirm(summary,locale))fields.push('summary');
  return Object.freeze(fields);
 }
}
const preparation=new ReadingLanguagePreparation();
export function confirmPreparedReadingField(value:unknown,locale:Locale):Promise<boolean>{
 return preparation.confirm(value,locale);
}
export function prepareReadingLanguage(title:unknown,summary:unknown,locale:Locale):Promise<readonly PreparedReadingField[]>{
 return preparation.fields(title,summary,locale);
}
