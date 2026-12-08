import {createRequire} from 'node:module';

/** Server and QA only. Both callers read the actual field; neither trusts the other caller's result. */
interface LanguageDetector {detectAll(text:string):readonly {readonly lang:string;readonly accuracy:number}[]}
const load=createRequire(import.meta.url);
let detector:LanguageDetector|null|undefined;
const segmenters=new Map<string,Intl.Segmenter>();

function fieldLanguage(value:unknown,locale:string,publisherConfirmed=false):boolean {
 if(typeof value!=='string'||!value.trim()||typeof locale!=='string'||locale.length>24)return false;
 try {
  const requested=new Intl.Locale(locale);
  // tinyld reports Mandarin, not the original's Simplified/Traditional script.
  if(requested.language==='zh'&&requested.script)return false;
  const text=value.normalize('NFC').replace(/(?:https?:\/\/|www\.)\S+/giu,' ').trim();
  let segmenter=segmenters.get(locale);
  if(!segmenter){
   segmenter=new Intl.Segmenter(locale,{granularity:'word'});
   if(segmenters.size<64)segmenters.set(locale,segmenter);
  }
  const words=Array.from(segmenter.segment(text)).filter(part=>part.isWordLike&&/\p{L}/u.test(part.segment));
  if(words.length<3||/\p{Cased_Letter}/u.test(text)&&!words.some(({segment})=>/^\p{Ll}/u.test(segment)))return false;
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
