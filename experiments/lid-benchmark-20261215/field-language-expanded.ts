import {createRequire} from 'node:module';
import {canonicalModelLanguage,fieldLanguageModelCovers,fieldLanguageModelInput,confirmsFieldLanguage} from './field-language.js';
import type {Locale} from '../i18n/locale.js';
import {glotLanguageEvidence} from './field-language-glotlid.js';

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
interface Corroborator {francAll(text:string,options:{minLength:number}):readonly (readonly [string,number])[]}
let corroborator:Promise<Corroborator|null>|undefined;
function secondModel():Promise<Corroborator|null>{
 return corroborator??=(async()=>{
  try{
   // franc is an independently trained trigram model (MIT), not another
   // call to the original model and not a provider-declared language label.
   const dependency=await import('franc');
   if(typeof dependency.francAll!=='function')return null;
   return {francAll:dependency.francAll};
  }catch{return null;}
 })();
}
async function corroborates(text:string,language:string):Promise<boolean>{
 const model=await secondModel();if(!model)return false;
 const candidates=model.francAll(text,{minLength:10}),first=candidates[0],second=candidates[1];
 if(!first||!second||!Number.isFinite(first[1])||!Number.isFinite(second[1]))return false;
 return canonicalModelLanguage(first[0])===language&&first[1]-second[1]>=0.05;
}
/** The compact original model omits Malay and Swahili. Indonesian shares
 * substantially overlapping text with Malay, so use the expanded model for
 * that family instead of treating absent competitors as certainty. */
export function needsExpandedLanguageEvidence(locale:Locale):boolean{
 return locale==='id'||locale==='ms'||locale==='sw'||!fieldLanguageModelCovers(locale);
}
function score(value:Prediction|undefined):number|null{
 if(!value||!Number.isFinite(value.possibility)||value.possibility<0||value.possibility>1.001)return null;
 return Math.min(1,value.possibility);
}
/** Same script/orthography rule for both models. High confidence and clear
 * separation are required; unsupported, ambiguous and malformed output stays
 * unconfirmed. Never select a candidate by restricting the model to a target. */
async function existingExpandedEvidence(input:Readonly<{text:string;language:string}>):Promise<boolean>{
 try{
  const model=await offlineModel();if(!model)return false;
  const results=await model.identify(input.text.replace(/[\r\n]+/gu,' '),3);
  const first=results[0],top=score(first),second=score(results[1]);
  if(!first||top===null||second===null||canonicalModelLanguage(first.alpha2??first.alpha3)!==input.language)return false;
  const confusable=input.language==='id'||input.language==='ms';
  // Malay/Indonesian are an empirically measured overlapping model family:
  // both classifiers can agree on the wrong label. Do not admit them through
  // the lower-confidence consensus path. Require both high separation and
  // independent corroboration for that family.
  if(top>=0.90&&top>=6*second)return !confusable||await corroborates(input.text,input.language);
  if(confusable||top<0.40||top<3*second)return false;
  // Moderate evidence alone is not enough. This policy admits a field only
  // when independent trigram evidence also selects it with a clear margin.
  return await corroborates(input.text,input.language);
 }catch{return false;}
}

/** Candidate: keep existing coverage outside the measured family. Swahili
 * adds the independently validated strict global prediction. For Indonesian
 * and Malay, existing two-model agreement needs a third, global corroboration;
 * the new strong model path still requires independent trigram confirmation. */
export async function confirmsExpandedFieldLanguage(value:unknown,locale:Locale):Promise<boolean>{
 const input=fieldLanguageModelInput(value,locale);if(!input)return false;
 if(!needsExpandedLanguageEvidence(locale)&&confirmsFieldLanguage(value,locale))return true;
 const existing=await existingExpandedEvidence(input);
 if(locale==='sw')return existing||await glotLanguageEvidence(input.text,locale)==='strong';
 if(locale!=='id'&&locale!=='ms')return existing;
 const evidence=await glotLanguageEvidence(input.text,locale);
 return evidence!=='unconfirmed'&&(existing||evidence==='strong'&&await corroborates(input.text,input.language));
}

