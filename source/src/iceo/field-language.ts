import {createRequire} from 'node:module';

/** Server and QA only. Both callers read the actual field; neither trusts the other caller's result. */
interface LanguageDetector {detectAll(text:string):readonly {readonly lang:string}[]}
const load=createRequire(import.meta.url);
let detector:LanguageDetector|null|undefined;
const segmenters=new Map<string,Intl.Segmenter>();

export function confirmsFieldLanguage(value:unknown,locale:string):boolean {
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
  return candidates?.length===1&&new Intl.Locale(candidates[0]!.lang).language===requested.language;
 }catch{return false;}
}
