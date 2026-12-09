import {createHash} from 'node:crypto';
import {readFileSync,lstatSync,mkdirSync,realpathSync,existsSync,chmodSync} from 'node:fs';
import {resolve,dirname,join,isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {pendingMultilingualReadings,buildMultilingualCatalogs} from './prepare-reviewed-readings.mjs';
import {LOCALES} from '../source/.build/src/i18n/locale.js';
import {confirmsFieldLanguage} from '../source/.build/src/iceo/field-language.js';
import {NEWSROOM_MAX_BYTES} from '../source/.build/src/iceo/newsroom-readings.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const configPath=fileURLToPath(new URL('./iceo-local-model.json',import.meta.url));
const workerPath=fileURLToPath(new URL('./iceo-local-translate.py',import.meta.url));
const locales=LOCALES.map(({code})=>code);
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/u.test(value);
const hash=value=>createHash('sha256').update(value).digest('hex');
const digest=value=>hash(JSON.stringify(value));
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
 Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const plain=(value,limit)=>typeof value==='string'&&value.length>0&&value.length<=limit&&value.trim()===value&&!/[\u0000-\u001f\u007f]/u.test(value);
const normalize=value=>value.trim().replace(/\s+/gu,' ');
const pair=(value,locale)=>plain(value.title,300)&&plain(value.summary,1000)&&
 normalize(value.title)!==normalize(value.summary)&&confirmsFieldLanguage(value.title,locale)&&confirmsFieldLanguage(value.summary,locale);
const bound=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const version='iceo-local-draft-1';
const maxBatch=128;
const retentionMs=4*86400000;
function readJson(path,max){
 const stat=lstatSync(path);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>max)throw Error('LOCAL_READING_FILE_INVALID');
 return JSON.parse(readFileSync(path,'utf8'));
}
export function localModelConfiguration(){
 const value=readJson(configPath,32768);
 if(!exact(value,['model','license','source','targets'])||value.model!=='google/madlad400-3b-mt'||value.license!=='Apache-2.0'||
    !exact(value.targets,locales)||locales.some(locale=>{
      const row=value.targets[locale];
      return !exact(row,['tag','conversion'])||row.tag!==(locale.startsWith('zh-')?'zh':locale)||
        row.conversion!==(locale==='zh-Hans'?'t2s':locale==='zh-Hant'?'s2t':null);
    }))throw Error('LOCAL_READING_MODEL_LOCALES');
 return value;
}

/** Only an already reviewed DLKT-authored pair may be translated. Native publisher
 * text, missing excerpts, incomplete groups and unavailable source evidence are
 * not implicitly licensed or synthesized by this worker. */
async function work(pages,currentFor,modelId,clock,masterChoice=()=>null,rememberMaster=()=>{}){
 if(!hex(modelId)||typeof currentFor!=='function')throw Error('LOCAL_READING_CONFIGURATION');
 const catalogs=Object.fromEntries(locales.map(locale=>[locale,structuredClone(currentFor(locale))]));
 const plan=await pendingMultilingualReadings(pages,locale=>catalogs[locale]);
 if(!Number.isFinite(clock())||Date.parse(plan.capture.expiresAt)<=clock())throw Error('LOCAL_READING_CAPTURE_EXPIRED');
 const indexes=new Map(locales.map(locale=>[locale,new Map(catalogs[locale].rows.map(row=>[row.key,row]))]));
 const preference=[...new Set(['en',...locales])];
 const jobs=[],masterRequired=[];
 for(const event of plan.pending){
  const missing=new Set(event.variants.map(row=>row.locale));
  const eligible=event.evidenceSha256!==null;
  let master,sourceLocale;
  const anchorKey=digest([version,event.key,event.evidenceSha256]);
  const anchored=eligible?masterChoice(anchorKey,event.key):null;
  if(anchored!==null&&!locales.includes(anchored))throw Error('LOCAL_READING_MASTER_INVALID');
  if(eligible)for(const locale of anchored===null?preference:[anchored]){
   if(missing.has(locale))continue;
   const candidate=indexes.get(locale).get(event.key);
   if(candidate?.evidenceSha256===event.evidenceSha256&&event.sourceUrls.includes(candidate.url)&&
     event.sourceUrls.every(url=>candidate.evidence.some(ref=>ref.url===url))&&pair(candidate,locale)){
    master=candidate;sourceLocale=locale;break;
   }
  }
  if(!master){
   masterRequired.push({key:event.key,evidenceSha256:event.evidenceSha256,missing:missing.size,
    reason:eligible?'reviewed-master-required':'complete-evidence-required'});
   continue;
  }
  rememberMaster(anchorKey,sourceLocale);
  for(const locale of locales)if(missing.has(locale)){
   const id=digest([version,modelId,event.key,event.evidenceSha256,master.revision,sourceLocale,locale,master.title,master.summary]);
   jobs.push({id,key:event.key,evidenceSha256:event.evidenceSha256,masterRevision:master.revision,sourceLocale,targetLocale:locale,master});
  }
 }
 return {plan,jobs,masterRequired,catalogs};
}
function receipt(job,modelId,result){
 if(!exact(result,['id','title','summary'])||result.id!==job.id||!pair(result,job.targetLocale))return null;
 const output={version,id:job.id,modelId,key:job.key,evidenceSha256:job.evidenceSha256,masterRevision:job.masterRevision,
  sourceLocale:job.sourceLocale,targetLocale:job.targetLocale,title:result.title,summary:result.summary};
 return {...output,outputSha256:digest(Object.values(output))};
}
function verifiedReceipt(job,modelId,value){
 if(!exact(value,['version','id','modelId','key','evidenceSha256','masterRevision','sourceLocale','targetLocale','title','summary','outputSha256']))return null;
 const checked=receipt(job,modelId,{id:value.id,title:value.title,summary:value.summary});
 return checked&&Object.keys(checked).every(key=>checked[key]===value[key])?checked:null;
}

/** Local, operator-owned cache. No Supabase schema or public runtime changes.
 * A write transaction holds the single-writer lease during inference. A crash
 * rolls back only this local batch; completed exact jobs are never run again. */
export function openLocalReadingCache(directory){
 if(!isAbsolute(directory))throw Error('LOCAL_READING_CACHE_ABSOLUTE');
 const requested=resolve(directory),repoRoot=realpathSync(root);
 const insideRepo=path=>{const rel=relative(repoRoot,path);return rel===''||(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep));};
 if(insideRepo(requested))throw Error('LOCAL_READING_CACHE_OUTSIDE_REPO');
 mkdirSync(requested,{recursive:true,mode:0o700});
 const stat=lstatSync(requested),canonical=realpathSync(requested);
 if(!stat.isDirectory()||stat.isSymbolicLink()||(stat.mode&0o077)!==0||insideRepo(canonical))throw Error('LOCAL_READING_CACHE_PRIVATE');
 const path=join(canonical,'readings.sqlite');
 if(existsSync(path)&&(!lstatSync(path).isFile()||lstatSync(path).isSymbolicLink()||(lstatSync(path).mode&0o077)!==0))throw Error('LOCAL_READING_CACHE_PRIVATE');
 const db=new DatabaseSync(path);
 chmodSync(path,0o600);
 db.exec('PRAGMA busy_timeout=1000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; '+
  'CREATE TABLE IF NOT EXISTS draft_v1 (id TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL); '+
  'CREATE TABLE IF NOT EXISTS master_v1 (id TEXT PRIMARY KEY NOT NULL, locale TEXT NOT NULL, created INTEGER NOT NULL); '+
  'CREATE TABLE IF NOT EXISTS attempt_v1 (id TEXT PRIMARY KEY NOT NULL, count INTEGER NOT NULL, retry INTEGER NOT NULL, created INTEGER NOT NULL)');
 const get=db.prepare('SELECT body FROM draft_v1 WHERE id=?');
 const put=db.prepare('INSERT INTO draft_v1 (id, body, created) VALUES (?, ?, ?)');
 const getMaster=db.prepare('SELECT locale FROM master_v1 WHERE id=?');
 const putMaster=db.prepare('INSERT OR IGNORE INTO master_v1 (id, locale, created) VALUES (?, ?, ?)');
 const getAttempt=db.prepare('SELECT count, retry FROM attempt_v1 WHERE id=?');
 const putAttempt=db.prepare('INSERT OR REPLACE INTO attempt_v1 (id, count, retry, created) VALUES (?, ?, ?, ?)');
 const removeAttempt=db.prepare('DELETE FROM attempt_v1 WHERE id=?');
 const prune=['draft_v1','master_v1','attempt_v1'].map(table=>db.prepare('DELETE FROM '+table+' WHERE created < ?'));
 const key=id=>{if(!hex(id))throw Error('LOCAL_READING_CACHE_KEY');return id;};
 return {
  async run(fn,now){
   if(!Number.isSafeInteger(now))throw Error('LOCAL_READING_CLOCK');
   db.exec('BEGIN IMMEDIATE');
   try{
    for(const statement of prune)statement.run(now-retentionMs);
    const result=await fn({
      get(id){const row=get.get(key(id));return row?JSON.parse(row.body):null;},
      put(id,value){if(value.id!==id)throw Error('LOCAL_READING_CACHE_KEY');put.run(key(id),JSON.stringify(value),now);removeAttempt.run(id);},
      getMaster(id){return getMaster.get(key(id))?.locale??null;},
      putMaster(id,locale){if(!locales.includes(locale))throw Error('LOCAL_READING_MASTER_INVALID');putMaster.run(key(id),locale,now);if(getMaster.get(id)?.locale!==locale)throw Error('LOCAL_READING_MASTER_CONFLICT');},
      attempt(id){return getAttempt.get(key(id))??{count:0,retry:0};},
      fail(id){const count=Math.min((getAttempt.get(key(id))?.count??0)+1,16);putAttempt.run(id,count,now+Math.min(3600000,60000*2**(count-1)),now);}
    });
    db.exec('COMMIT');return result;
   }catch(error){db.exec('ROLLBACK');throw error;}
  },
  close(){db.close();},
 };
}

/** Generate missing variants in bounded batches before reader delivery. Existing
 * prepared/native pairs consume no inference. Drafts never count as delivered. */
export async function prepareLocalReadingBatch(pages,currentFor,{adapter,cache,maxPairs=32,reviewOffset=0,clock=Date.now}){
 if(!adapter||!hex(adapter.id)||typeof adapter.translateBatch!=='function'||typeof cache?.run!=='function'||
   !bound(maxPairs,1,maxBatch)||!bound(reviewOffset,0,1_000_000))throw Error('LOCAL_READING_CONFIGURATION');
 localModelConfiguration();
 return cache.run(async store=>{
  const {plan,jobs,masterRequired}=await work(pages,currentFor,adapter.id,clock,
   key=>store.getMaster(key),(key,locale)=>store.putMaster(key,locale));
  const prepared=new Map(),unprepared=[];
  for(const job of jobs){
   const value=store.get(job.id);
   if(value===null){unprepared.push(job);continue;}
   const checked=verifiedReceipt(job,adapter.id,value);
   if(!checked)throw Error('LOCAL_READING_CACHE_INTEGRITY');
   prepared.set(job.id,checked);
  }
  const reused=prepared.size;
  const selected=unprepared.filter(job=>store.attempt(job.id).retry<=clock())
   .sort((left,right)=>store.attempt(left.id).count-store.attempt(right.id).count).slice(0,maxPairs),failures=[];
  if(selected.length){
   // The local model receives only already authored wording and target codes:
   // no original publisher prose, URL, credential, page or cursor.
   const inputs=selected.map(job=>({id:job.id,targetLocale:job.targetLocale,title:job.master.title,summary:job.master.summary}));
   const output=adapter.translateBatch(inputs);
   if(!Array.isArray(output)||output.length!==selected.length||new Set(output.map(row=>row?.id)).size!==selected.length||
     output.some(row=>!selected.some(job=>job.id===row?.id)))throw Error('LOCAL_READING_MODEL_PROTOCOL');
   const byId=new Map(output.map(row=>[row.id,row]));
   for(const job of selected){
    const checked=receipt(job,adapter.id,byId.get(job.id));
    if(!checked){store.fail(job.id);failures.push({id:job.id,targetLocale:job.targetLocale,reason:'output-unconfirmed'});continue;}
    store.put(job.id,checked);prepared.set(job.id,checked);
   }
  }
  const drafts=jobs.flatMap(job=>prepared.has(job.id)?[prepared.get(job.id)]:[]),page=drafts.slice(reviewOffset,reviewOffset+maxPairs);
  return {version:'iceo-local-preparation-1',modelId:adapter.id,capture:plan.capture,coverage:plan.coverage,
   masterRequired,eligiblePairs:jobs.length,reused,generated:prepared.size-reused,awaitingReview:prepared.size,
   remaining:jobs.length-prepared.size,failures,captureStillCurrent:Date.parse(plan.capture.expiresAt)>clock(),
   reviewPage:{offset:reviewOffset,nextOffset:reviewOffset+page.length<drafts.length?reviewOffset+page.length:null,drafts:page}};
 },clock());
}

/** Bind only externally reviewed exact output to the existing editorial catalog.
 * This is not a semantic review, a publication action or a supplier approval. */
export async function assembleApprovedLocalCatalogs(pages,currentFor,{modelId,drafts,approvals,clock=Date.now}){
 if(!hex(modelId)||!Array.isArray(drafts)||!Array.isArray(approvals)||!bound(drafts.length,1,2048)||!bound(approvals.length,1,2048))throw Error('LOCAL_READING_REVIEW_INVALID');
 const masters=new Map();
 for(const draft of drafts){
  if(typeof draft?.key!=='string'||!locales.includes(draft.sourceLocale)||
    masters.has(draft.key)&&masters.get(draft.key)!==draft.sourceLocale)throw Error('LOCAL_READING_REVIEW_INVALID');
  masters.set(draft.key,draft.sourceLocale);
 }
 const {jobs,catalogs,plan}=await work(pages,currentFor,modelId,clock,(_key,event)=>masters.get(event)??null);
 const byJob=new Map(jobs.map(job=>[job.id,job])),byDraft=new Map(drafts.map(row=>[row?.id,row]));
 if(byDraft.size!==drafts.length)throw Error('LOCAL_READING_REVIEW_DUPLICATE');
 const reviewed=new Set(),stories=new Map();
 for(const approval of approvals){
  if(!exact(approval,['id','outputSha256','reviewer','reviewedAt','decision'])||!hex(approval.id)||!hex(approval.outputSha256)||
    approval.decision!=='approved'||!plain(approval.reviewer,160)||!plain(approval.reviewedAt,40)||
    !Number.isFinite(Date.parse(approval.reviewedAt))||Date.parse(approval.reviewedAt)>clock()||
    reviewed.has(approval.id))throw Error('LOCAL_READING_REVIEW_INVALID');
  const job=byJob.get(approval.id),value=byDraft.get(approval.id);
  const checked=job&&verifiedReceipt(job,modelId,value);
  if(!checked||checked.outputSha256!==approval.outputSha256)throw Error('LOCAL_READING_REVIEW_STALE');
  reviewed.add(approval.id);
  if(!stories.has(job.key))stories.set(job.key,{url:job.master.url,evidenceSha256:job.evidenceSha256,evidence:job.master.evidence,readings:[]});
  stories.get(job.key).readings.push({locale:job.targetLocale,title:checked.title,summary:checked.summary});
 }
 if(Date.parse(plan.capture.expiresAt)<=clock())throw Error('LOCAL_READING_CAPTURE_EXPIRED');
 const result=await buildMultilingualCatalogs(pages,[...stories.values()],locale=>catalogs[locale]);
 if(Date.parse(plan.capture.expiresAt)<=clock())throw Error('LOCAL_READING_CAPTURE_EXPIRED');
 return result;
}

/** Explicit local-only adapter. No download, shell, browser request or inherited
 * cloud credentials. The model bundle and installed dependencies must already
 * exist and match the operator's immutable manifest. */
export function localMadladAdapter(bundle,python){
 localModelConfiguration();
 if(!isAbsolute(bundle)||!isAbsolute(python)||realpathSync(bundle)!==resolve(bundle)||!lstatSync(bundle).isDirectory())throw Error('LOCAL_READING_MODEL_PATH');
 const manifestPath=join(bundle,'manifest.json'),stat=lstatSync(manifestPath);
 if(!stat.isFile()||stat.isSymbolicLink()||stat.size>262144)throw Error('LOCAL_READING_MODEL_MANIFEST');
 const manifestBytes=readFileSync(manifestPath);
 const manifestHash=hash(manifestBytes);
 const id=digest([version,manifestHash,hash(readFileSync(configPath)),hash(readFileSync(workerPath))]);
 return {id,translateBatch(jobs){
  if(!bound(jobs.length,1,maxBatch))throw Error('LOCAL_READING_BATCH_LIMIT');
  const result=spawnSync(python,[workerPath,bundle,manifestHash],{
   input:JSON.stringify({version:1,jobs}),encoding:'utf8',timeout:600000,maxBuffer:2*1024*1024,
   cwd:bundle,shell:false,env:{PATH:dirname(python),LANG:'C.UTF-8',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',
    TOKENIZERS_PARALLELISM:'false',OMP_NUM_THREADS:'2',MKL_NUM_THREADS:'2',PYTHONNOUSERSITE:'1'}});
  if(result.error||result.status!==0)throw Error('LOCAL_READING_MODEL_EXECUTION');
  return JSON.parse(result.stdout);
 }};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [mode,pagesPath,catalogDir,...args]=process.argv.slice(2);
 if(!pagesPath||!catalogDir)throw Error('Usage: --prepare pages catalogs cache-dir model-bundle python [max-pairs] [review-offset] | --assemble pages catalogs batch.json approvals.json');
 const data=readJson(pagesPath,32*1024*1024),pages=Array.isArray(data)?data:[data];
 const currentFor=locale=>readJson(resolve(catalogDir,locale+'.json'),NEWSROOM_MAX_BYTES);
 let result;
 if(mode==='--prepare'&&(args.length===3||args.length===4||args.length===5)){
  const [cacheDir,bundle,python,max='32',offset='0']=args;
  const adapter=localMadladAdapter(bundle,python),cache=openLocalReadingCache(cacheDir);
  try{result=await prepareLocalReadingBatch(pages,currentFor,{adapter,cache,maxPairs:Number(max),reviewOffset:Number(offset)});}
  finally{cache.close();}
 }else if(mode==='--assemble'&&args.length===2){
  const batch=readJson(args[0],4*1024*1024),approvals=readJson(args[1],1024*1024);
  result=await assembleApprovedLocalCatalogs(pages,currentFor,{modelId:batch.modelId,drafts:batch.reviewPage?.drafts,approvals});
 }else throw Error('LOCAL_READING_COMMAND_INVALID');
 process.stdout.write(JSON.stringify(result)+'\n');
}
