import {createRequire} from 'node:module';
import {simplifiedEvidence,traditionalEvidence} from './unihan-variants.mjs';

/** Server and QA only. Both callers read the actual field; neither trusts the other caller's result. */
interface LanguageDetector {readonly supportedLanguages:readonly string[];detectAll(text:string):readonly {readonly lang:string;readonly accuracy:number}[]}
const load=createRequire(import.meta.url);
let detector:LanguageDetector|null|undefined;
let coverage:ReadonlySet<string>|undefined;
const segmenters=new Map<string,Intl.Segmenter>();
function languageDetector():LanguageDetector|null {
 if(detector===undefined){try{detector=load('tinyld/heavy') as LanguageDetector;}catch{detector=null;}}
 return detector;
}

/** Model labels are not locale preferences. CLDR canonicalizes the ISO-639
 * aliases used by the detector (tgl/tl -> fil, cmn -> zh, etc.). franc 6.2.0
 * instead labels Malay as zlm (individual language), which IANA lists under
 * ms: https://www.iana.org/assignments/language-subtag-registry/language-subtag-registry .
 * Project only that trained label; Indonesian and other family members stay distinct. */
export function canonicalModelLanguage(value:string):string|null {
 try{const language=new Intl.Locale(value).language;return language==='zlm'?'ms':language;}catch{return null;}
}
/** A model cannot positively identify a language absent from its trained set. */
export function fieldLanguageModelCovers(locale:string):boolean {
 if(coverage===undefined){
  const model=languageDetector();
  coverage=new Set((model?.supportedLanguages??[]).map(canonicalModelLanguage).filter((value):value is string=>value!==null));
 }
 const code=canonicalModelLanguage(locale);
 return code!==null&&coverage.has(code);
}
const scriptPatterns=new Map<string,RegExp>();
function localeAlphabet(locale:Intl.Locale):RegExp {
 const script=locale.maximize().script;
 if(!script)throw Error('Unknown locale script');
 const cached=scriptPatterns.get(script);
 if(cached)return cached;
 const codes=script==='Jpan'?['Hani','Hira','Kana']:script==='Kore'?['Hang','Hani']:script==='Hans'||script==='Hant'?['Hani']:[script];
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

interface FieldLanguageInput {readonly text:string;readonly language:string;readonly words:readonly Intl.SegmentData[];readonly chinese:boolean}
/** A shared writing-system gate applies before either statistical model.
 * Model agreement alone cannot establish Chinese orthography or native script. */
function fieldInput(value:unknown,locale:string):FieldLanguageInput|null {
 if(typeof value!=='string'||value.length>12000||!value.trim()||typeof locale!=='string'||locale.length>24)return null;
 try{
  const requested=new Intl.Locale(locale),language=requested.language;
  if(language==='zh'&&requested.script){
   const text=value.normalize('NFC').trim();
   if(!hasChineseVariantEvidence(text,requested.script))return null;
   return {text,language,words:[],chinese:true};
  }
  const text=value.normalize('NFC').replace(/(?:https?:\/\/|www\.)\S+/giu,' ').trim();
  if(language==='ja'&&!/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text))return null;
  if(language==='ko'&&!/\p{Script=Hangul}/u.test(text))return null;
  let segmenter=segmenters.get(locale);
  if(!segmenter){
   segmenter=new Intl.Segmenter(locale,{granularity:'word'});
   if(segmenters.size<64)segmenters.set(locale,segmenter);
  }
  const words=Array.from(segmenter.segment(text)).filter(part=>part.isWordLike&&/\p{L}/u.test(part.segment));
  return words.length>=3&&hasScriptEvidence(words,localeAlphabet(requested))?{text,language,words,chinese:false}:null;
 }catch{return null;}
}
/** Server-only, bounded text supplied to an independently trained model. */
export function fieldLanguageModelInput(value:unknown,locale:string):Readonly<{text:string;language:string}>|null {
 const input=fieldInput(value,locale);return input?{text:input.text,language:input.language}:null;
}
function fieldLanguage(value:unknown,locale:string,publisherConfirmed=false):boolean {
 const input=fieldInput(value,locale);
 if(!input||!fieldLanguageModelCovers(locale))return false;
 try{
  const model=languageDetector(),candidates=model?.detectAll(input.text);
  if(!candidates?.length)return false;
  const top=candidates[0]!,same=canonicalModelLanguage(top.lang)===input.language;
  if(input.chinese||!publisherConfirmed)return candidates.length===1&&same;
  // First-party parallel editions retain their independently bound provenance.
  if(same&&top.accuracy>=3*(candidates[1]?.accuracy??0))return true;
  const prose=input.words.filter(({segment})=>/^\p{Ll}/u.test(segment)).map(({segment})=>segment);
  if(prose.length<5)return false;
  const withoutNames=model?.detectAll(prose.join(' '));
  return withoutNames?.length===1&&canonicalModelLanguage(withoutNames[0]!.lang)===input.language;
 }catch{return false;}
}

export function confirmsFieldLanguage(value:unknown,locale:string):boolean {
 return fieldLanguage(value,locale);
}

/** A candidate for an original whose publisher edition has no reviewed
 * language. No fallback locale and no target-restricted detection: only an
 * unambiguous supported model label plus the existing writing-system gate.
 * Chinese still needs the actual variant, not just the Mandarin label. */
export function unambiguousFieldLocale<L extends string>(value:unknown,locales:readonly L[]):L|null {
 if(typeof value!=='string'||value.length>12000||!value.trim())return null;
 try{
  const text=value.normalize('NFC').replace(/(?:https?:\/\/|www\.)\S+/giu,' ').trim();
  const candidates=languageDetector()?.detectAll(text);
  if(candidates?.length!==1)return null;
  const language=canonicalModelLanguage(candidates[0]!.lang);
  if(language===null)return null;
  const confirmed=locales.filter(locale=>canonicalModelLanguage(locale)===language&&confirmsFieldLanguage(value,locale));
  return confirmed.length===1?confirmed[0]!:null;
 }catch{return null;}
}

/** Only for a publisher-declared translation independently bound to its verified original. */
export function confirmsPublisherFieldLanguage(value:unknown,locale:string):boolean {
 return fieldLanguage(value,locale,true);
}

export type FieldLanguageEvidence='confirmed'|'contradicted'|'inconclusive';

/** Independent evidence about actual displayed bytes, not a provider label.
 * A strong contradiction is a publication veto. Inconclusive is intentionally
 * NOT proof of the requested language: short names, shared scripts, ambiguous
 * model results and a missing detector cannot establish full reading readiness.
 * Only existing confirmed-field checks establish positive language evidence.
 * This boundary does not evaluate factual or semantic translation quality. */
export function assessFieldLanguage(value:unknown,locale:string):FieldLanguageEvidence {
 if(typeof value!=='string'||value.length>12000||!value.trim()||typeof locale!=='string'||locale.length>24)return 'inconclusive';
 try{
  const requested=new Intl.Locale(locale),alphabet=localeAlphabet(requested);
  const text=value.normalize('NFC').replace(/(?:https?:\/\/|www\.)\S+/giu,' ').trim();
  let letters=0,matching=0;
  for(const letter of text){
   if(!/\p{L}/u.test(letter))continue;
   letters++;if(alphabet.test(letter))matching++;
  }
  // Sufficient substantive text entirely outside the requested writing system
  // is a contradiction even without the optional model. Short labels and
  // digits alone are not positive or negative language proof.
  if(letters>=12&&matching===0)return 'contradicted';
  if(requested.language==='zh'&&(requested.script==='Hans'||requested.script==='Hant')){
   const opposite=requested.script==='Hans'?'Hant':'Hans';
   // Several exclusive opposite-variant characters establish a writing-system
   // mismatch, even when the language model cannot distinguish shared Han.
   if(hasChineseVariantEvidence(text,opposite))return 'contradicted';
  }
  if(confirmsFieldLanguage(value,locale))return 'confirmed';
  // An untrained target cannot lose a model comparison it never entered.
  // Writing-system contradictions above remain decisive.
  if(!fieldLanguageModelCovers(locale)||letters<24)return 'inconclusive';
  const words=Array.from(new Intl.Segmenter(locale,{granularity:'word'}).segment(text))
   .filter(part=>part.isWordLike&&/\p{L}/u.test(part.segment));
  if(words.length<5)return 'inconclusive';
  const candidates=languageDetector()?.detectAll(text);
  if(candidates?.length!==1)return 'inconclusive';
  const detected=canonicalModelLanguage(candidates[0]!.lang);
  if(detected===null)return 'inconclusive';
  // Do not infer a written Chinese variant from a Mandarin-only model result.
  if(detected===requested.language)return 'inconclusive';
  return confirmsFieldLanguage(text,detected)?'contradicted':'inconclusive';
 }catch{return 'inconclusive';}
}
