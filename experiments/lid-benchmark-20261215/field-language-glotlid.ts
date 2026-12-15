import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

/**
 * GlotLID v4, cis-lmu/glotlid, Apache-2.0. Exact post-training quantization
 * of 4f3ae7047429cd39a273cd98a64e96b26a3402d7; no label filtering.
 * The binary is a private server asset, not a public download or provider.
 */
const MODEL_BYTES=101_126_878;
const MODEL_SHA256='d873cf3939d0d453bc7dc1180d7247cddf9e4da53033ff31bd16ee09a0c6ecac';
const FILE='src/iceo/language-models/glotlid-v4.ftz';
const labels={id:'__label__ind_Latn',ms:'__label__zsm_Latn',sw:'__label__swh_Latn'} as const;
export type GlotLanguage=keyof typeof labels;
interface Vector<T>{size():number;get(index:number):T;delete():void}
interface RawModel{
 isQuant():boolean;
 getLabels():readonly [Vector<string>,Vector<number>];
 predict(value:string,limit:number,threshold:number):Vector<unknown>;
}
interface RawModelModule{
 getLIDModel(options:{modelPath:string}):Promise<{load():Promise<RawModel>}>;
}
interface Prediction{readonly label:string;readonly score:number}
export type GlotEvidence='strong'|'corroborating'|'unconfirmed';
const requireModel=createRequire(import.meta.url);
let modelPromise:Promise<RawModel|null>|undefined;

async function verifiedPath():Promise<string|null>{
 // Direct API roots are server cwd; root-level CLI uses the pinned source tree.
 // Never search beyond these two explicit paths, or accept an altered copy.
 for(const path of [join(process.cwd(),FILE),join(process.cwd(),'source',FILE)]){
  let metadata;
  try{metadata=await stat(path);}catch(error){
   if(typeof error==='object'&&error!==null&&'code' in error&&error.code==='ENOENT')continue;
   return null;
  }
  if(!metadata.isFile()||metadata.size!==MODEL_BYTES)return null;
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(path))hash.update(chunk);
  return hash.digest('hex')===MODEL_SHA256?path:null;
 }
 return null;
}
function model():Promise<RawModel|null>{
 return modelPromise??=(async()=>{
  try{
   const path=await verifiedPath();if(!path)return null;
   const dependency=requireModel('fasttext.wasm.js') as Partial<RawModelModule>;
   if(typeof dependency.getLIDModel!=='function')return null;
   const holder=await dependency.getLIDModel({modelPath:pathToFileURL(path).href});
   const raw=await holder.load();
   if(typeof raw.isQuant!=='function'||!raw.isQuant()||typeof raw.getLabels!=='function'||typeof raw.predict!=='function')return null;
   const [names,frequencies]=raw.getLabels();
   try{
    if(names.size()!==2580)return null;
    const set=new Set(Array.from({length:2580},(_,i)=>names.get(i)));
    if(set.size!==2580||!Object.values(labels).every(label=>set.has(label)))return null;
   }finally{names.delete();frequencies.delete();}
   return raw;
  }catch{return null;}
 })();
}

/** Global top-3 prediction, independently of target. No restricted candidate
 * list, no label aliasing across Indonesian and Malay, and no confidence
 * promotion from malformed or partial output. */
export function glotPredictionEvidence(raw:readonly unknown[],target:GlotLanguage):GlotEvidence{
 if(!Object.hasOwn(labels,target)||raw.length<2||raw.length>3)return 'unconfirmed';
 const predictions:Prediction[]=[];
 for(const candidate of raw){
  if(!Array.isArray(candidate)||candidate.length!==2)return 'unconfirmed';
  const [score,label]:readonly unknown[]=candidate;
  if(typeof score!=='number'||!Number.isFinite(score)||score<0||score>1.001
   ||typeof label!=='string'||!/^__label__[a-z0-9]{2,8}_[A-Za-z0-9]{4}$/u.test(label))return 'unconfirmed';
  if(predictions.some(previous=>previous.label===label)||predictions.length>0&&predictions[predictions.length-1]!.score<score)return 'unconfirmed';
  predictions.push({score,label});
 }
 const [first,second]=predictions;
 if(!first||!second||first.label!==labels[target])return 'unconfirmed';
 if(first.score>=0.95&&first.score>=10*second.score)return 'strong';
 // This lower threshold cannot authorize a field. It may only corroborate
 // the existing independently trained high-margin, two-model family gate.
 return first.score>=0.50&&first.score>=2*second.score?'corroborating':'unconfirmed';
}
export async function glotLanguageEvidence(text:string,target:GlotLanguage):Promise<GlotEvidence>{
 if(typeof text!=='string'||!text.trim()||text.length>12000||!Object.hasOwn(labels,target))return 'unconfirmed';
 try{
  const raw=await model();if(!raw)return 'unconfirmed';
  const values=raw.predict(text.replace(/[\r\n]+/gu,' '),3,0);
  try{
   const count=values.size();if(!Number.isSafeInteger(count)||count<2||count>3)return 'unconfirmed';
   return glotPredictionEvidence(Array.from({length:count},(_,i)=>values.get(i)),target);
  }finally{values.delete();}
 }catch{return 'unconfirmed';}
}
