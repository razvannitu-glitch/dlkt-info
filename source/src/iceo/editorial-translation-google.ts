import type {Locale} from '../i18n/locale.js';
import type {EditorialTranslationRequest,TranslationField,TranslationFieldOutcome} from './editorial-translation.js';
import {
 EDITORIAL_TRANSLATION_FIELDS,EDITORIAL_TRANSLATION_MAX_INPUT_CODEPOINTS,EDITORIAL_TRANSLATION_REQUEST_TIMEOUT_MS,EDITORIAL_TRANSLATION_OUTPUT_LIMITS,
 EditorialTranslationError,editorialExact,editorialHash,editorialObject,editorialPlainText,editorialSameLanguage,
} from './editorial-translation-contracts.js';

export const GOOGLE_TRANSLATION_ENDPOINT='https://translation.googleapis.com/language/translate/v2' as const;
/** NMT language table, primary source reviewed 2026-12-02; no runtime discovery or paid probing. */
export const GOOGLE_NMT_LANGUAGE_SOURCE='https://docs.cloud.google.com/translate/docs/languages#nmt' as const;
const sourceCodes=new Set(('ab ace ach af sq alz am ar hy as awa ay az ban bm ba eu btx bts bbc be bem bn bew bho bik bs br bg bua yue ca ceb ny zh-CN zh zh-TW cv co crh hr cs da din dv doi dov nl dz en eo et ee fj fil tl fi fr fr-FR fr-CA fy ff gaa gl lg ka de el gn gu ht cnh ha haw iw he hil hi hmn hu hrx is ig ilo id ga it ja jw jv kn pam kk km cgg rw ktu gom ko kri ku ckb ky lo ltg la lv lij li ln lt lmo luo lb mk mai mak mg ms ms-Arab ml mt mi mr chm mni-Mtei min lus mn my nr new ne nso no nus oc or om pag pap ps fa pl pt pt-PT pt-BR pa pa-Arab qu rom ro rn ru sm sg sa gd sr st crs shn sn scn szl sd si sk sl so es su sw ss sv tg ta tt te tet th ti ts tn tr tk ak uk ur ug uz vi cy xh yi yo yua zu').split(' '));
export const GOOGLE_TRANSLATION_TARGETS:Readonly<Record<Locale,string>>=Object.freeze({
 en:'en',ro:'ro',fr:'fr',es:'es',pt:'pt',de:'de',it:'it',nl:'nl',pl:'pl',tr:'tr',ru:'ru',uk:'uk',
 ar:'ar',he:'he',fa:'fa',ur:'ur',hi:'hi',bn:'bn','zh-Hans':'zh-CN','zh-Hant':'zh-TW',ja:'ja',ko:'ko',
 id:'id',ms:'ms',vi:'vi',th:'th',sw:'sw',ta:'ta',te:'te',fil:'fil',
});
const canonicalAliases:Readonly<Record<string,string>>=Object.freeze({zh:'zh-Hans','zh-CN':'zh-Hans','zh-TW':'zh-Hant',iw:'he',tl:'fil',jw:'jv'});
export function googleDetectedLanguage(value:unknown):string|null {
 if(typeof value!=='string'||!sourceCodes.has(value))return null;
 try{return new Intl.Locale(canonicalAliases[value]??value).toString();}catch{return null;}
}
/** Regional source evidence may use the supported base NMT model; the original evidence is retained. */
export function googleSourceLanguage(value:string):string|null {
 if(value==='zh-Hans')return 'zh-CN';if(value==='zh-Hant')return 'zh-TW';
 if(sourceCodes.has(value))return value;
 try{
  const parsed=new Intl.Locale(value);if(parsed.toString()!==value)return null;
  if(parsed.language==='zh'){
   if(parsed.script!==undefined&&parsed.script!=='Hans'&&parsed.script!=='Hant')return null;
   return parsed.script==='Hant'||parsed.script===undefined&&['TW','HK','MO'].includes(parsed.region??'')?'zh-TW':'zh-CN';
  }
  // An explicit unlisted script is not silently discarded into a different writing system.
  if(parsed.script!==undefined)return null;
  return sourceCodes.has(parsed.language)?parsed.language:null;
 }catch{return null;}
}
/** A response annotation may confirm the explicit source; it never replaces reviewed source evidence. */
function confirmsKnownSource(annotation:unknown,sent:string|null):boolean {
 const observed=googleDetectedLanguage(annotation),expected=googleDetectedLanguage(sent);
 if(observed===null||expected===null)return false;
 if(observed===expected)return true;
 const left=new Intl.Locale(observed),right=new Intl.Locale(expected);
 return left.language===right.language&&left.script===right.script&&(left.region===undefined||right.region===undefined);
}
export interface EditorialTranslationProviderResponse {
 readonly key:string;
 readonly targetLanguage:Locale;
 readonly fields:Readonly<Partial<Record<TranslationField,string>>>;
 readonly outcomes:Readonly<Partial<Record<TranslationField,TranslationFieldOutcome>>>;
 readonly sourceLanguages?:Readonly<Partial<Record<TranslationField,string>>>;
}
export interface EditorialTranslationProvider {
 translate(request:EditorialTranslationRequest,signal?:AbortSignal):Promise<EditorialTranslationProviderResponse>;
}
export function editorialInputCodepoints(request:EditorialTranslationRequest):number {
 return EDITORIAL_TRANSLATION_FIELDS.reduce((sum,field)=>sum+Array.from(request.input.fields[field]??'').length,0);
}
const invalid=():never=>{throw new EditorialTranslationError('TRANSLATION_PROVIDER_INVALID');};
async function readJson(response:Response,signal:AbortSignal):Promise<unknown> {
 if(!response.ok||!/^application\/json(?:\s*;|$)/iu.test(response.headers.get('content-type')??'')){
  void response.body?.cancel().catch(()=>undefined);throw new EditorialTranslationError('TRANSLATION_PROVIDER_UNAVAILABLE');
 }
 const length=response.headers.get('content-length');
 if(length!==null&&(!/^\d+$/u.test(length)||Number(length)>65536)){void response.body?.cancel().catch(()=>undefined);return invalid();}
 const reader=response.body?.getReader();if(!reader)return invalid();
 const chunks:Uint8Array[]=[];let bytes=0;
 const abort=():void=>{void reader.cancel().catch(()=>undefined);};signal.addEventListener('abort',abort,{once:true});
 try{
  for(;;){if(signal.aborted)throw new EditorialTranslationError('TRANSLATION_PROVIDER_TIMEOUT');
   const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;
   if(bytes>65536){await reader.cancel();return invalid();}chunks.push(part.value);
  }
  if(signal.aborted)throw new EditorialTranslationError('TRANSLATION_PROVIDER_TIMEOUT');
  const data=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.byteLength;}
  try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data)) as unknown;}catch{return invalid();}
 }finally{signal.removeEventListener('abort',abort);reader.releaseLock();}
}
export function createGoogleEditorialTranslationProvider(apiKey:string,fetcher:typeof fetch=fetch):EditorialTranslationProvider {
 if(typeof apiKey!=='string'||!/^[A-Za-z0-9_-]{20,256}$/u.test(apiKey))throw new EditorialTranslationError('TRANSLATION_DISABLED');
 return Object.freeze({async translate(request:EditorialTranslationRequest,signal?:AbortSignal):Promise<EditorialTranslationProviderResponse>{
  const target=GOOGLE_TRANSLATION_TARGETS[request.input.targetLanguage],source=request.input.sourceLanguage===null?null:googleSourceLanguage(request.input.sourceLanguage);
  const names=EDITORIAL_TRANSLATION_FIELDS.filter(field=>Object.hasOwn(request.input.fields,field));
  if(!editorialHash(request.key)||!Object.hasOwn(GOOGLE_TRANSLATION_TARGETS,request.input.targetLanguage)||typeof target!=='string'
   ||!['known','detect'].includes(request.sourceMode)||names.length===0||names.length>2||Object.keys(request.input.fields).length!==names.length
   ||names.some(field=>!editorialPlainText(request.input.fields[field],field==='title'?4000:1000))
   ||editorialInputCodepoints(request)>EDITORIAL_TRANSLATION_MAX_INPUT_CODEPOINTS)return invalid();
  if(request.sourceMode==='known'&&source===null||request.sourceMode==='detect'&&request.input.sourceLanguage!==null
   ||request.input.sourceLanguage!==null&&editorialSameLanguage(request.input.sourceLanguage,request.input.targetLanguage))
   throw new EditorialTranslationError('TRANSLATION_LANGUAGE_UNSUPPORTED');
  const body=JSON.stringify({q:names.map(field=>request.input.fields[field]),target,format:'text',model:'nmt',...(source===null?{}:{source})});
  if(new TextEncoder().encode(body).byteLength>100000)return invalid();
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,rejectTimeout:((error:Error)=>void)|undefined;
  const abort=():void=>{controller.abort();rejectTimeout?.(new EditorialTranslationError('TRANSLATION_PROVIDER_TIMEOUT'));};
  if(signal?.aborted)throw new EditorialTranslationError('TRANSLATION_PROVIDER_TIMEOUT');
  signal?.addEventListener('abort',abort,{once:true});
  try{
   const timeout=new Promise<never>((_resolve,reject)=>{rejectTimeout=reject;timer=setTimeout(abort,EDITORIAL_TRANSLATION_REQUEST_TIMEOUT_MS);});
   const work=(async():Promise<EditorialTranslationProviderResponse>=>{
    // Fixed endpoint and header-only credential; no URL override, redirect, retry, cookie or source URL.
    const response=await fetcher(GOOGLE_TRANSLATION_ENDPOINT,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal,
     headers:{Accept:'application/json','Content-Type':'application/json; charset=utf-8','x-goog-api-key':apiKey},body});
    if(controller.signal.aborted){void response.body?.cancel().catch(()=>undefined);throw new EditorialTranslationError('TRANSLATION_PROVIDER_TIMEOUT');}
    const value=await readJson(response,controller.signal);
    if(!editorialObject(value)||!editorialExact(value,['data'])||!editorialObject(value.data)||!editorialExact(value.data,['translations'])
     ||!Array.isArray(value.data.translations)||value.data.translations.length!==names.length)return invalid();
    const fields:Partial<Record<TranslationField,string>>={},outcomes:Partial<Record<TranslationField,TranslationFieldOutcome>>={},sourceLanguages:Partial<Record<TranslationField,string>>={};
    for(const [index,field] of names.entries()){
     const item:unknown=value.data.translations[index];
     if(!editorialObject(item))return invalid();
     const annotated=Object.hasOwn(item,'detectedSourceLanguage');
     const responseKeys=request.sourceMode==='detect'||annotated?['translatedText','model','detectedSourceLanguage']:['translatedText','model'];
     if(!editorialExact(item,responseKeys)||item.model!=='nmt'||!editorialPlainText(item.translatedText,EDITORIAL_TRANSLATION_OUTPUT_LIMITS[field]))return invalid();
     if(request.sourceMode==='known'&&annotated&&!confirmsKnownSource(item.detectedSourceLanguage,source))return invalid();
     const detected=request.sourceMode==='detect'?googleDetectedLanguage(item.detectedSourceLanguage):request.input.sourceLanguage;
     if(detected===null)throw new EditorialTranslationError('TRANSLATION_LANGUAGE_UNSUPPORTED');
     // format=text returns text. Preserve literal ampersands/entities; never infer or execute HTML.
     const text=item.translatedText,same=text===request.input.fields[field];
     fields[field]=text;sourceLanguages[field]=detected;
     outcomes[field]=same?(request.sourceMode==='detect'&&editorialSameLanguage(detected,request.input.targetLanguage)?'original':'unchanged'):'translated';
    }
    return Object.freeze({key:request.key,targetLanguage:request.input.targetLanguage,fields:Object.freeze(fields),outcomes:Object.freeze(outcomes),
     ...(request.sourceMode==='detect'?{sourceLanguages:Object.freeze(sourceLanguages)}:{})});
   })();
   return await Promise.race([work,timeout]);
  }catch(error){if(error instanceof EditorialTranslationError)throw error;
   throw new EditorialTranslationError(controller.signal.aborted?'TRANSLATION_PROVIDER_TIMEOUT':'TRANSLATION_PROVIDER_UNAVAILABLE');
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);controller.abort();}
 }});
}
