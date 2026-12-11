import {createRequire} from 'node:module';
import {simplifiedEvidence,traditionalEvidence} from './unihan-variants.mjs';

/** Server and QA only. Both callers read the actual field; neither trusts the other caller's result. */
interface LanguageDetector {detectAll(text:string):readonly {readonly lang:string;readonly accuracy:number}[]}
const load=createRequire(import.meta.url);
let detector:LanguageDetector|null|undefined;
const segmenters=new Map<string,Intl.Segmenter>();

const scriptPatterns=new Map<string,RegExp>();
function localeAlphabet(locale:Intl.Locale):RegExp {
 const script=locale.maximize().script;
 if(!script)throw Error('Unknown locale script');
 const cached=scriptPatterns.get(script);
 if(cached)return cached;
 const codes=script==='Jpan'?['Hani','Hira','Kana']:script==='Kore'?['Hang','Hani']:[script];
 const alphabet=new RegExp('['+codes.map(code=>'\\p{Script_Extensions='+code+'}').join('')+']','u');
 scriptPatterns.set(script,alphabet);
 return alphabet;
}

/** A model can ignore a long run in a foreign script. Count the displayed letters as well as words. */
function hasScriptEvidence(words:readonly Intl.SegmentData[],alphabet:RegExp):boolean {
 let letters=0,matching=0,matchingWords=0,hasCase=false,hasLowercaseWord=false;
 for(const {segment} of words){
  let total=0,native=0;
  for(const letter of segment){
   if(!/\p{L}/u.test(letter))continue;
   total++;
   if(!alphabet.test(letter))continue;
   native++;
   if(/\p{Cased_Letter}/u.test(letter))hasCase=true;
  }
  letters+=total;matching+=native;
  if(native*2>total){
   matchingWords++;
   if(/^\p{Ll}/u.test(segment))hasLowercaseWord=true;
  }
 }
 // A long brand can outweigh several short native words. An overwhelming foreign field still fails.
 return (!hasCase||hasLowercaseWord) &&
  (matching*2>letters || matching*3>=letters && matchingWords*2>words.length);
}

/** The same conservative orthographic rule previously exercised by the reviewed-copy QA.
 * The language model must also independently confirm Mandarin. Shared Han, mixed scripts,
 * names and locale labels do not establish the requested orthography. */
function hasChineseVariantEvidence(text:string,script:string):boolean {
 if(script!=='Hans'&&script!=='Hant')return false;
 const wanted=script==='Hans'?simplifiedEvidence:traditionalEvidence;
 const opposite=script==='Hans'?traditionalEvidence:simplifiedEvidence;
 const markers=new Set<string>();
 for(const letter of text){
  if(!/\p{L}/u.test(letter))continue;
  if(!/\p{Unified_Ideograph}/u.test(letter)||opposite.has(letter))return false;
  if(wanted.has(letter))markers.add(letter);
 }
 if(markers.size<2)return false;
 const words=Array.from(new Intl.Segmenter('zh',{granularity:'word'}).segment(text))
  .filter(part=>part.isWordLike&&/\p{Unified_Ideograph}/u.test(part.segment));
 return words.length>=3;
}

function fieldLanguage(value:unknown,locale:string,publisherConfirmed=false):boolean {
 if(typeof value!=='string'||!value.trim()||typeof locale!=='string'||locale.length>24)return false;
 try {
  const requested=new Intl.Locale(locale);
  // tinyld identifies Mandarin, not its written variant. Require both types of
  // evidence, identically for original and publisher wording; never relax this
  // branch using the publisher's declared language or an alternate model score.
  if(requested.language==='zh'&&requested.script){
   const text=value.normalize('NFC').trim();
   if(!hasChineseVariantEvidence(text,requested.script))return false;
   if(detector===undefined){
    try{detector=load('tinyld/heavy') as LanguageDetector;}catch{detector=null;}
   }
   const candidates=detector?.detectAll(text);
   return candidates?.length===1&&candidates[0]!.lang==='zh';
  }
  const text=value.normalize('NFC').replace(/(?:https?:\/\/|www\.)\S+/giu,' ').trim();
  let segmenter=segmenters.get(locale);
  if(!segmenter){
   segmenter=new Intl.Segmenter(locale,{granularity:'word'});
   if(segmenters.size<64)segmenters.set(locale,segmenter);
  }
  const words=Array.from(segmenter.segment(text)).filter(part=>part.isWordLike&&/\p{L}/u.test(part.segment));
  if(words.length<3||!hasScriptEvidence(words,localeAlphabet(requested)))return false;
  if(detector===undefined){
   try{detector=load('tinyld/heavy') as LanguageDetector;}catch{detector=null;}
  }
  const candidates=detector?.detectAll(text);
  if(!candidates?.length)return false;
  if(!publisherConfirmed)return candidates.length===1&&new Intl.Locale(candidates[0]!.lang).language===requested.language;
  // A first-party parallel edition separately proves the requested language and exact document.
  // Institutional names can overwhelm a short headline, so also check its natural-language words.
  if(candidates[0]!.lang===requested.language&&candidates[0]!.accuracy>=3*(candidates[1]?.accuracy??0))return true;
  const prose=words.filter(({segment})=>/^\p{Ll}/u.test(segment)).map(({segment})=>segment);
  if(prose.length<5)return false;
  const withoutNames=detector?.detectAll(prose.join(' '));
  return withoutNames?.length===1&&withoutNames[0]!.lang===requested.language;
 }catch{return false;}
}

export function confirmsFieldLanguage(value:unknown,locale:string):boolean {
 return fieldLanguage(value,locale);
}

/** Only for a publisher-declared translation independently bound to its verified original. */
export function confirmsPublisherFieldLanguage(value:unknown,locale:string):boolean {
 return fieldLanguage(value,locale,true);
}
