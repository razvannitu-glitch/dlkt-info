import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { fieldLanguageModelInput, canonicalModelLanguage } from '../../source/.build/src/iceo/field-language.js';
import { confirmsExpandedFieldLanguage } from '../../source/.build/src/iceo/field-language-expanded.js';
import { francAll } from 'franc';
const require=createRequire(import.meta.url);
const {getLIDModel}=require('fasttext.wasm.js');
const [directory, file]=process.argv.slice(2);
const hash=createHash('sha256');
for await(const chunk of createReadStream(file))hash.update(chunk);
const digest=hash.digest('hex');
if(digest!=='d873cf3939d0d453bc7dc1180d7247cddf9e4da53033ff31bd16ee09a0c6ecac')throw new Error('Artifact differs from measured quantized candidate');
const rows=JSON.parse(readFileSync(join(directory,'glot_samples.json'),'utf8'));
const py=JSON.parse(readFileSync(join(directory,'quantized.json'),'utf8'));
const start=performance.now();
const holder=await getLIDModel({modelPath:pathToFileURL(file).href});
const model=await holder.load();
if(!model.isQuant())throw Error('Expected quantized model');
const loadMs=performance.now()-start;
const rawLabels=model.getLabels();
const labelVector=rawLabels[0],freqVector=rawLabels[1];
const labels=new Set(Array.from({length:labelVector.size()},(_,i)=>labelVector.get(i)));
labelVector.delete?.();freqVector.delete?.();
if(labels.size!==2580||!['__label__ind_Latn','__label__zsm_Latn','__label__swh_Latn'].every(l=>labels.has(l)))throw Error('Incomplete model labels');
const targets=['id','ms','sw'];const labelsFor={id:'ind_Latn',ms:'zsm_Latn',sw:'swh_Latn'};
function predict(text){
 const vector=model.predict(text.replace(/[\r\n]+/gu,' '),3,0.0);const out=[];
 try { for(let i=0;i<vector.size();i++){const [score,raw]=vector.get(i);if(typeof raw!=='string'||!raw.startsWith('__label__')||!Number.isFinite(score)||score<0||score>1.001)return [];out.push({label:raw.slice(9),score});} } finally {vector.delete?.();}
 return out.length>=2&&new Set(out.map(x=>x.label)).size===out.length&&out.every((x,i)=>i===0||out[i-1].score>=x.score)?out:[];
}
function accept(scores,t){return scores.length>=2&&scores[0].label===labelsFor[t]&&scores[0].score>=0.95&&scores[0].score>=10*scores[1].score;}
let labelDiff=0,decisionDiff=0,maxScoreDiff=0,normalizedDiff=0,invalid=0;
const out={};
for(const row of rows){
 const raw=row.text.normalize('NFC').replace(/[\r\n]+/gu,' ').trim();
 const wasm=predict(raw),other=py[row.key];
 if(wasm.length<2)invalid++;
 if(wasm[0]?.label!==other[0]?.label)labelDiff++;
 for(const a of wasm){const b=other.find(x=>x.label===a.label);if(b)maxScoreDiff=Math.max(maxScoreDiff,Math.abs(a.score-b.score));}
 const targetResults={};
 for(const t of targets){
  if(accept(wasm,t)!==accept(other,t))decisionDiff++;
  const input=fieldLanguageModelInput(row.text,t);
  const existing=await confirmsExpandedFieldLanguage(row.text,t);
  let candidate=false;
  if(input){
   const normalized=input.text.replace(/[\r\n]+/gu,' ');
   if(normalized!==raw)normalizedDiff++;
   const scores=normalized===raw?wasm:predict(normalized);
   if(accept(scores,t)){
    if(t==='sw')candidate=true;
    else {const f=francAll(input.text,{minLength:10});candidate=!!f[0]&&!!f[1]&&canonicalModelLanguage(f[0][0])===t&&Number.isFinite(f[0][1])&&Number.isFinite(f[1][1])&&f[0][1]-f[1][1]>=0.05;}
   }
  }
  targetResults[t]={existing,candidate,union:existing||candidate};
 }
 out[row.key]=targetResults;
}
writeFileSync(join(directory,'runtime.json'),JSON.stringify(out));
console.log('RUNTIME_PARITY',JSON.stringify({digest,labels:labels.size,fields:rows.length,loadMs,seconds:(performance.now()-start)/1000,peakRssKiB:process.resourceUsage().maxRSS,topLabelDifferences:labelDiff,thresholdDecisionDifferences:decisionDiff,maxSharedScoreDifference:maxScoreDiff,normalizedDiff,invalid}));
