import {createRequire} from 'node:module';
import {canonicalModelLanguage,fieldLanguageModelCovers,fieldLanguageModelInput,confirmsFieldLanguage} from './field-language.js';
import type {Locale} from '../i18n/locale.js';

/** Server-only offline classifier. fastText lid.176.ftz, Facebook Research,
 * CC BY-SA 3.0, https://fasttext.cc/docs/en/language-identification.html .
 * The wrapper is fasttext.wasm.js 1.0.0 (MIT). No publisher text leaves the server.
 * A score is statistical evidence, not a guarantee of correct translation. */
interface Prediction {readonly alpha2:string|null;readonly alpha3:string;readonly possibility:number}
interface OfflineModel {load():Promise<unknown>;identify(text:string,top:number):Promise<Prediction[]>}
interface OfflineModelModule {getLIDModel():Promise<OfflineModel>}
const requireModel=createRequire(import.meta.url);
let loaded:Promise<OfflineModel|null>|undefined;
function offlineModel():Promise<OfflineModel|null>{
 return loaded??= (async()=>{
  try{
   // The pinned package exposes a Node CommonJS entry, but its exports map
   // does not expose usable NodeNext declarations. Keep the boundary typed.
   const dependency=requireModel('fasttext.wasm.js') as Partial<OfflineModelModule>;
   if(typeof dependency.getLIDModel!=='function')return null;
   const model=await dependency.getLIDModel();
   if(typeof model?.load!=='function'||typeof model.identify!=='function')return null;
   await model.load();return model;
  }catch{return null;}
 })();
}
/** The compact original model omits Malay and Swahili. Indonesian shares
 * substantially overlapping text with Malay, so use the expanded model for
 * that family instead of treating absent competitors as certainty. */
export function needsExpandedLanguageEvidence(locale:Locale):boolean{
 return !fieldLanguageModelCovers(locale)||locale==='id'&&!fieldLanguageModelCovers('ms');
}
function score(value:Prediction|undefined):number|null{
 if(!value||!Number.isFinite(value.possibility)||value.possibility<0||value.possibility>1.001)return null;
 return Math.min(1,value.possibility);
}
/** Same script/orthography rule for both models. High confidence and clear
 * separation are required; unsupported, ambiguous and malformed output stays
 * unconfirmed. Never select a candidate by restricting the model to a target. */
export async function confirmsExpandedFieldLanguage(value:unknown,locale:Locale):Promise<boolean>{
 const input=fieldLanguageModelInput(value,locale);if(!input)return false;
 if(!needsExpandedLanguageEvidence(locale)&&confirmsFieldLanguage(value,locale))return true;
 try{
  const model=await offlineModel();if(!model)return false;
  const results=await model.identify(input.text.replace(/[\r\n]+/gu,' '),3);
  const first=results[0],top=score(first),second=score(results[1]);
  if(!first||top===null||second===null||top<0.90||top<6*second)return false;
  return canonicalModelLanguage(first.alpha2??first.alpha3)===input.language;
 }catch{return false;}
}
