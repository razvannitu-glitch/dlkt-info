import {createHash,randomUUID} from 'node:crypto';
import {createEditorialTranslationRightsRegistry} from './editorial-translation-registry.js';
import {editorialCutoverStatement,verifyEditorialCutoverAudit,type EditorialCutoverAudit,type EditorialCutoverCoverage,type EditorialCutoverLink} from './editorial-translation-cutover.js';
import type {OperationalLedgerRecord,OperationalLedgerStorage} from '../operational-ledger/contracts.js';
import {OperationalLedgerConflictError} from '../operational-ledger/storage.js';
import {editorialTranslationBudgetRoot,type EditorialTranslationLimits,type EditorialTranslationReadyConfiguration} from './editorial-translation-configuration.js';
import {
 EditorialTranslationError,editorialErrorCode,editorialExact,editorialHash,editorialObject,
 EDITORIAL_TRANSLATION_MAX_INPUT_CODEPOINTS,EDITORIAL_TRANSLATION_MAX_RESPONSE_BYTES,EDITORIAL_TRANSLATION_REQUEST_TIMEOUT_MS,
 type EditorialTranslationErrorCode,
} from './editorial-translation-contracts.js';

const BOOK_VERSION='dlkt-editorial-budget-1',PAID_BOOK_VERSION='dlkt-editorial-budget-2',BUCKET_VERSION='dlkt-editorial-cache-1';
const MAX_BOOK_BYTES=930000,MAX_BUCKET_BYTES=900000,BUCKET_COUNT=32,BUCKET_ENTRIES=8,CAS_ATTEMPTS=4;
const hash=(body:string):string=>createHash('sha256').update(body,'utf8').digest('hex');
const ownerId=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(value);
const integer=(value:unknown,max=Number.MAX_SAFE_INTEGER):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=max;
const fail=():never=>{throw new EditorialTranslationError('TRANSLATION_STORAGE_UNAVAILABLE');};
interface Counter {key:string;codepoints:number;providers:number;reads:number}
interface Charge {key:string;owner:string;codepoints:number;expiresAt:number;dispatchBefore:number;buckets:string[]}
interface Book {version:string;cutoverAt?:number;coverage?:EditorialCutoverCoverage|null;tombstones?:Record<string,number>;projectId:string;budgetId:string;updatedAt:number;limits:EditorialTranslationLimits;counters:Counter[];charges:Charge[]}
type EntryState='reserved'|'dispatched'|'complete'|'failed';
interface Entry {
 key:string;owner:string;codepoints:number;createdAt:number;expiresAt:number;dispatchBefore:number|null;state:EntryState;
 failure:EditorialTranslationErrorCode|null;response:string|null;responseHash:string|null;
}
interface Bucket {version:string;projectId:string;budgetId:string;entries:Entry[]}
interface BucketChange<T> {write:boolean;value:T}
export interface EditorialTranslationReservation {
 readonly key:string;readonly owner:string;readonly codepoints:number;readonly expiresAt:number;readonly dispatchBefore:number;readonly paid?:true;
}
export type EditorialTranslationClaim=
 |Readonly<{state:'owned';reservation:EditorialTranslationReservation}>
 |Readonly<{state:'cached';response:unknown}>
 |Readonly<{state:'pending'}>;

function counterEnd(key:string):number {
 if(/^M:\d{4}-\d\d$/u.test(key)){
  const value=Date.parse(key.slice(2)+'-01T00:00:00.000Z');if(!Number.isFinite(value)||new Date(value).toISOString().slice(0,7)!==key.slice(2))return NaN;
  const date=new Date(value);date.setUTCMonth(date.getUTCMonth()+1);return date.getTime();
 }
 if(/^D:\d{4}-\d\d-\d\d$/u.test(key)){
  const value=Date.parse(key.slice(2)+'T00:00:00.000Z');return Number.isFinite(value)&&new Date(value).toISOString().slice(0,10)===key.slice(2)?value+86400000:NaN;
 }
 if(/^T:(?:0|[1-9]\d{0,11})$/u.test(key)){const value=Number(key.slice(2));return Number.isSafeInteger(value)?(value+1)*60000:NaN;}
 return NaN;
}
function buckets(now:number,end:number):string[] {
 const first=new Date(now).toISOString(),last=new Date(end).toISOString();
 const values=['M:'+first.slice(0,7),'M:'+last.slice(0,7),'D:'+first.slice(0,10),'D:'+last.slice(0,10)];
 for(let minute=Math.floor(now/60000);minute<=Math.floor(end/60000);minute++)values.push('T:'+minute);
 return [...new Set(values)].sort();
}
function sameLimits(raw:unknown,expected:EditorialTranslationLimits):raw is EditorialTranslationLimits {
 if(!editorialObject(raw)||!editorialExact(raw,['dailyCodepoints','monthlyCodepoints','minuteCodepoints','minuteProviderRequests','minuteReads','monthlyReads']))return false;
 return Object.entries(expected).every(([key,value])=>raw[key]===value);
}
function decode(stored:OperationalLedgerRecord,path:string,max:number):unknown {
 if(stored.pathname!==path||typeof stored.body!=='string'||Buffer.byteLength(stored.body,'utf8')>max
  ||typeof stored.etag!=='string'||stored.etag.length===0||stored.etag.length>512||/[\u0000-\u001f\u007f]/u.test(stored.etag))return fail();
 try{return JSON.parse(stored.body) as unknown;}catch{return fail();}
}
function readBook(stored:OperationalLedgerRecord,path:string,configuration:EditorialTranslationReadyConfiguration,now:number):Book {
 const value=decode(stored,path,MAX_BOOK_BYTES);
 if(!editorialObject(value))return fail();
 const stable=value.version===PAID_BOOK_VERSION;
 const schema=['version','projectId','budgetId','updatedAt','limits','counters','charges',...(stable?['cutoverAt','coverage','tombstones']:[])];
 if(!editorialExact(value,schema)||(stable?!integer(value.cutoverAt):value.version!==BOOK_VERSION)||value.projectId!==configuration.projectId||value.budgetId!==configuration.budgetId
  ||!integer(value.updatedAt)||value.updatedAt>now+5000||!sameLimits(value.limits,configuration.limits)
  ||!Array.isArray(value.counters)||value.counters.length>512||!Array.isArray(value.charges)||value.charges.length>512)return fail();
 let coverage:EditorialCutoverCoverage|null=null;
 const tombstones:Record<string,number>={};
 if(stable){
  if(value.coverage!==null){
   const c=value.coverage;
   if(!editorialObject(c)||!editorialExact(c,['since','evidenceHash'])||!integer(c.since)||!editorialHash(c.evidenceHash))return fail();
   coverage={since:c.since,evidenceHash:c.evidenceHash};
  }
  if(!editorialObject(value.tombstones)||Object.keys(value.tombstones).length>6000)return fail();
  for(const [key,until] of Object.entries(value.tombstones)){
   if(!editorialHash(key)||!integer(until))return fail();
   if(until>now)tombstones[key]=until;
  }
 }
 const counters:Counter[]=[],charges:Charge[]=[];
 for(const raw of value.counters){
  if(!editorialObject(raw)||!editorialExact(raw,['key','codepoints','providers','reads'])||typeof raw.key!=='string'||!Number.isFinite(counterEnd(raw.key))
   ||!integer(raw.codepoints)||!integer(raw.providers)||!integer(raw.reads)||counters.some(item=>item.key===raw.key))return fail();
  if(counterEnd(raw.key)>now-60000)counters.push({key:raw.key,codepoints:raw.codepoints,providers:raw.providers,reads:raw.reads});
 }
 for(const raw of value.charges){
  if(!editorialObject(raw)||!editorialExact(raw,['key','owner','codepoints','expiresAt','dispatchBefore','buckets'])||!editorialHash(raw.key)||!ownerId(raw.owner)
   ||!integer(raw.codepoints,EDITORIAL_TRANSLATION_MAX_INPUT_CODEPOINTS)||raw.codepoints===0||!integer(raw.expiresAt)||!integer(raw.dispatchBefore)
   ||raw.dispatchBefore>raw.expiresAt||!Array.isArray(raw.buckets)||raw.buckets.length<3||raw.buckets.length>6
   ||!raw.buckets.every(key=>typeof key==='string'&&Number.isFinite(counterEnd(key)))||new Set(raw.buckets).size!==raw.buckets.length
   ||charges.some(item=>item.key===raw.key))return fail();
  const keys:string[]=[];for(const key of raw.buckets){if(typeof key!=='string')return fail();keys.push(key);}
  if(raw.expiresAt>now)charges.push({key:raw.key,owner:raw.owner,codepoints:raw.codepoints,expiresAt:raw.expiresAt,dispatchBefore:raw.dispatchBefore,buckets:keys});
 }
 return {version:stable?PAID_BOOK_VERSION:BOOK_VERSION,...(stable&&integer(value.cutoverAt)?{cutoverAt:value.cutoverAt,coverage,tombstones}:{}),projectId:configuration.projectId,budgetId:configuration.budgetId,updatedAt:Math.max(now,value.updatedAt),
  limits:configuration.limits,counters,charges};
}
function readBucket(stored:OperationalLedgerRecord|null,path:string,configuration:EditorialTranslationReadyConfiguration,now:number,includeExpired=false):Bucket {
 if(stored===null)return {version:BUCKET_VERSION,projectId:configuration.projectId,budgetId:configuration.budgetId,entries:[]};
 const value=decode(stored,path,MAX_BUCKET_BYTES);
 if(!editorialObject(value)||!editorialExact(value,['version','projectId','budgetId','entries'])||value.version!==BUCKET_VERSION
  ||value.projectId!==configuration.projectId||value.budgetId!==configuration.budgetId||!Array.isArray(value.entries)||value.entries.length>BUCKET_ENTRIES)return fail();
 const entries:Entry[]=[];
 for(const raw of value.entries){
  if(!editorialObject(raw)||!editorialExact(raw,['key','owner','codepoints','createdAt','expiresAt','dispatchBefore','state','failure','response','responseHash'])
   ||!editorialHash(raw.key)||!ownerId(raw.owner)||!integer(raw.codepoints,EDITORIAL_TRANSLATION_MAX_INPUT_CODEPOINTS)||raw.codepoints===0
   ||!integer(raw.createdAt)||!integer(raw.expiresAt)||raw.expiresAt<=raw.createdAt||raw.createdAt>now+5000
   ||raw.dispatchBefore!==null&&(!integer(raw.dispatchBefore)||raw.dispatchBefore>raw.expiresAt)
   ||!['reserved','dispatched','complete','failed'].includes(String(raw.state))||entries.some(entry=>entry.key===raw.key))return fail();
  const state=raw.state;if(state!=='reserved'&&state!=='dispatched'&&state!=='complete'&&state!=='failed')return fail();
  if(state==='complete'){
   if(typeof raw.response!=='string'||Buffer.byteLength(raw.response,'utf8')>EDITORIAL_TRANSLATION_MAX_RESPONSE_BYTES
    ||!editorialHash(raw.responseHash)||hash(raw.response)!==raw.responseHash||raw.failure!==null)return fail();
  }else if(raw.response!==null||raw.responseHash!==null)return fail();
  if(state==='failed'){if(!editorialErrorCode(raw.failure))return fail();}else if(raw.failure!==null)return fail();
  if((state==='dispatched'||state==='complete')&&raw.dispatchBefore===null)return fail();
  if(includeExpired||raw.expiresAt>now)entries.push({key:raw.key,owner:raw.owner,codepoints:raw.codepoints,createdAt:raw.createdAt,expiresAt:raw.expiresAt,
   dispatchBefore:raw.dispatchBefore===null?null:raw.dispatchBefore,state,failure:editorialErrorCode(raw.failure)?raw.failure:null,
   response:typeof raw.response==='string'?raw.response:null,responseHash:typeof raw.responseHash==='string'?raw.responseHash:null});
 }
 return {version:BUCKET_VERSION,projectId:configuration.projectId,budgetId:configuration.budgetId,entries};
}
/** Pure administrative read-back check. Never serializes, prunes or writes the persisted budget. */
export function verifyEditorialTranslationBudget(stored:OperationalLedgerRecord,configuration:EditorialTranslationReadyConfiguration,now:number):void {
 if(!Number.isSafeInteger(now)||now<0)return fail();
 readBook(stored,editorialTranslationBudgetRoot(configuration.projectId)+'/ledger.json',configuration,now);
}
/** Offline provisioning document only. No account, object or permission is created by calling this function. */
export function editorialTranslationInitialBudget(configuration:EditorialTranslationReadyConfiguration,now:number):string {
 if(!Number.isFinite(now)||!Number.isSafeInteger(now))return fail();
 return JSON.stringify({version:BOOK_VERSION,projectId:configuration.projectId,budgetId:configuration.budgetId,updatedAt:now,
  limits:configuration.limits,counters:[],charges:[]});
}
/** Build operator evidence directly from authenticated private Blob records.
 * Use the exact signed v1 bucket bodies even if display freshness changed.
 * A physically pruned row cannot silently become permission to spend. */
export async function readEditorialLiveReceipts(storage:Pick<OperationalLedgerStorage,'read'>,configuration:EditorialTranslationReadyConfiguration,
 stored:OperationalLedgerRecord,now:number,archived:EditorialCutoverAudit['receipts']=[]):Promise<EditorialCutoverAudit['receipts']>{
 const root=editorialTranslationBudgetRoot(configuration.projectId),path=root+'/ledger.json';
 if(readBook(stored,path,configuration,now).version!==BOOK_VERSION)return fail();
 const raw=decode(stored,path,MAX_BOOK_BYTES);
 if(!editorialObject(raw)||!Array.isArray(raw.charges))return fail();
 const month='M:'+new Date(now).toISOString().slice(0,7),buckets=new Map<string,Bucket>();
 const receipts=new Map<string,{charge:unknown;entry:unknown}>();
 for(const previous of archived){
  if(!editorialObject(previous.charge)||!editorialHash(previous.charge.key)||receipts.has(previous.charge.key))return fail();
  receipts.set(previous.charge.key,previous);
 }
 for(const charge of raw.charges){
  if(!editorialObject(charge)||!editorialHash(charge.key)||!Array.isArray(charge.buckets))return fail();
  if(!charge.buckets.includes(month))continue;
  const shard=(parseInt(charge.key.slice(0,2),16)%BUCKET_COUNT).toString(16).padStart(2,'0');
  const bucketPath=root+'/bucket-'+shard+'.json';
  let bucket=buckets.get(bucketPath);
  if(!bucket){
   const storedBucket=await storage.read(bucketPath);
   bucket=readBucket(storedBucket,bucketPath,configuration,now,true);buckets.set(bucketPath,bucket);
  }
  const entry=bucket.entries.find(value=>value.key===charge.key),previous=receipts.get(charge.key);
  if(previous){
   const before=previous.charge;
   if(!editorialObject(before)||['key','owner','codepoints','expiresAt','dispatchBefore','buckets'].some(key=>JSON.stringify(before[key])!==JSON.stringify(charge[key])))return fail();
  }
  if(!entry){if(previous)continue;return fail();}
  const old=previous?.entry;
  if(editorialObject(old)&&old.state==='complete'&&(entry.state!=='complete'||entry.responseHash!==old.responseHash))return fail();
  receipts.set(charge.key,{charge,entry});
 }
 return [...receipts.values()];
}
/** Original private records captured by an operator before v1 compaction. The
 * full artifact and every raw body have independent SHA-256 pins; none replace
 * the current book as the conditional migration target. */
export async function readPinnedEditorialReceipts(storage:OperationalLedgerStorage,configuration:EditorialTranslationReadyConfiguration,
 pin:string,now:number):Promise<EditorialCutoverAudit['receipts']>{
 if(!editorialHash(pin))return fail();
 const root=editorialTranslationBudgetRoot(configuration.projectId),path=root+'/migration-evidence/'+pin+'.json',source=await storage.read(path);
 if(!source||hash(source.body)!==pin)return fail();
 const document=decode(source,path,1000000);
 if(!editorialObject(document)||!editorialExact(document,['schema','book','buckets'])
  ||document.schema!=='dlkt-editorial-before-paid-identity-v1'||!Array.isArray(document.buckets)||document.buckets.length>BUCKET_COUNT)return fail();
 const copies=new Map<string,OperationalLedgerRecord>();
 const capture=(value:unknown,book:boolean):OperationalLedgerRecord=>{
  if(!editorialObject(value)||!editorialExact(value,['path','etag','sha256','raw'])||typeof value.path!=='string'
   ||typeof value.etag!=='string'||value.etag.length===0||value.etag.startsWith('W/')||typeof value.raw!=='string'
   ||!editorialHash(value.sha256)||hash(value.raw)!==value.sha256||copies.has(value.path))return fail();
  const short=value.path.slice(root.length+1);
  if(!value.path.startsWith(root+'/')||(book?short!=='ledger.json':!/^bucket-[01][a-f0-9]\.json$/u.test(short)))return fail();
  const record={pathname:value.path,etag:value.etag,body:value.raw};copies.set(value.path,record);return record;
 };
 const book=capture(document.book,true);
 for(const bucket of document.buckets)capture(bucket,false);
 return readEditorialLiveReceipts({async read(key){return copies.get(key)??null;}},configuration,book,now);
}
export function readEditorialArticleFence(stored:OperationalLedgerRecord,configuration:EditorialTranslationReadyConfiguration,now:number):
 Readonly<{cutoverAt:number;coverage:EditorialCutoverCoverage;retainedIdentities:number}>|null{
 const book=readBook(stored,editorialTranslationBudgetRoot(configuration.projectId)+'/ledger.json',configuration,now);
 if(book.version===BOOK_VERSION)return null;
 if(book.cutoverAt===undefined||!book.coverage||!book.tombstones)return fail();
 return {cutoverAt:book.cutoverAt,coverage:book.coverage,retainedIdentities:Object.keys(book.tombstones).length};
}
/** Operator-only one-way transition. Preserve every existing row and counter,
 * including expired historical rows. An outdated writer's exact v1 parser
 * subsequently denies all admissions. Existing provider calls and permitted
 * future-dated local articles are covered by the six-minute fence. */
export async function enableEditorialArticleDedupe(storage:OperationalLedgerStorage,configuration:EditorialTranslationReadyConfiguration,
 expectedBookHash:string,cutoverAt:number,clock:()=>number=Date.now,
 review?:Readonly<{audit:EditorialCutoverAudit;trustedPublicKey:string}>|'freeze-historic'):Promise<void>{
 const path=editorialTranslationBudgetRoot(configuration.projectId)+'/ledger.json',now=clock();
 if(!integer(now)||!integer(cutoverAt)||!editorialHash(expectedBookHash))return fail();
 const stored=await storage.read(path);
 if(!stored)return fail();
 const old=readBook(stored,path,configuration,now);
 if(old.version===PAID_BOOK_VERSION){
  const proof=review&&review!=='freeze-historic'?editorialCutoverStatement(configuration,expectedBookHash,cutoverAt,review.audit):null;
  if(old.cutoverAt!==cutoverAt||(old.coverage?.evidenceHash??null)!==proof)return fail();
  return;
 }
 if(hash(stored.body)!==expectedBookHash||cutoverAt<now+360000||cutoverAt>now+900000)return fail();
 const raw=decode(stored,path,MAX_BOOK_BYTES);
 if(!editorialObject(raw))return fail();
 let coverage:EditorialCutoverCoverage|null=null;
 const tombstones:Record<string,number>={};
 if(review&&review!=='freeze-historic'){
  const rights=await createEditorialTranslationRightsRegistry(storage,configuration).read(now);
  const proven=verifyEditorialCutoverAudit(configuration,rights,raw,expectedBookHash,cutoverAt,now,review.audit,review.trustedPublicKey);
  coverage=proven.coverage;
  const completed=new Map<string,EditorialCutoverLink>();
  for(const link of proven.links){
   tombstones[link.paid.key]=link.paid.chargeUntil;
   if(link.response===null)continue;
   const other=completed.get(link.paid.key);
   if(other&&hash(JSON.stringify(other.response))!==hash(JSON.stringify(link.response)))return fail();
   completed.set(link.paid.key,link);
  }
  for(const link of completed.values())await stagePaidOutput(storage,configuration,link,now);
 }else if(review!=='freeze-historic'&&old.counters.some(counter=>counter.providers>0)){
  // A live organisation with prior spend must explicitly reconcile it. Never
  // silently cut off every language of the currently approved publication.
  return fail();
 }
 const body=JSON.stringify({...raw,version:PAID_BOOK_VERSION,cutoverAt,coverage,tombstones});
 if(Buffer.byteLength(body,'utf8')>MAX_BOOK_BYTES)return fail();
 const updated=await storage.compareAndSwap(path,body,stored.etag);
 if(updated.body!==body||updated.pathname!==path||readBook(updated,path,configuration,now).cutoverAt!==cutoverAt)return fail();
}
async function stagePaidOutput(storage:OperationalLedgerStorage,configuration:EditorialTranslationReadyConfiguration,link:EditorialCutoverLink,now:number):Promise<void>{
 const path=editorialTranslationBudgetRoot(configuration.projectId)+'/paid/'+link.paid.key+'.json',response=JSON.stringify(link.response);
 if(link.paid.outputUntil<=now||Buffer.byteLength(response,'utf8')>EDITORIAL_TRANSLATION_MAX_RESPONSE_BYTES)return fail();
 const entry:Entry={key:link.paid.key,owner:link.owner,codepoints:link.codepoints,createdAt:now,expiresAt:link.paid.outputUntil,
  dispatchBefore:now,state:'complete',failure:null,response,responseHash:hash(response)};
 const expected=JSON.stringify({version:BUCKET_VERSION,projectId:configuration.projectId,budgetId:configuration.budgetId,entries:[entry]});
 const old=await storage.read(path);
 if(old){
  const cached=readBucket(old,path,configuration,now).entries[0];
  if(cached?.key!==entry.key||cached.state!=='complete'||cached.responseHash!==entry.responseHash||cached.expiresAt!==entry.expiresAt)return fail();
  return;
 }
 const saved=await storage.create(path,expected);
 if(saved.body!==expected||saved.pathname!==path)return fail();
}
export interface EditorialPaidFence {readonly cutoverAt:number;readonly coveredSince:number|null}
export class EditorialTranslationStore {
 readonly #storage:OperationalLedgerStorage;
 readonly #configuration:EditorialTranslationReadyConfiguration;
 readonly #clock:()=>number;
 readonly #root:string;
 constructor(storage:OperationalLedgerStorage,configuration:EditorialTranslationReadyConfiguration,clock:()=>number=Date.now){
  if(typeof storage.read!=='function'||typeof storage.create!=='function'||typeof storage.compareAndSwap!=='function')
   throw new EditorialTranslationError('TRANSLATION_DISABLED');
  this.#storage=storage;this.#configuration=configuration;this.#clock=clock;this.#root=editorialTranslationBudgetRoot(configuration.projectId);
 }
 get budgetPath():string{return this.#root+'/ledger.json';}
 #time():number{const now=this.#clock();if(!Number.isSafeInteger(now)||now<0)return fail();return now;}
 #path(key:string,paid=false):string {if(!editorialHash(key))return fail();if(paid)return this.#root+'/paid/'+key+'.json';return this.#root+'/bucket-'+(parseInt(key.slice(0,2),16)%BUCKET_COUNT).toString(16).padStart(2,'0')+'.json';}
 async #read(path:string):Promise<OperationalLedgerRecord|null>{try{return await this.#storage.read(path);}catch{return fail();}}
 async #write(path:string,body:string,previous:OperationalLedgerRecord|null,max:number):Promise<void>{
  if(Buffer.byteLength(body,'utf8')>max)return fail();
  const written=previous===null?await this.#storage.create(path,body):await this.#storage.compareAndSwap(path,body,previous.etag);
  if(written.pathname!==path||written.body!==body||typeof written.etag!=='string'||written.etag.length===0)return fail();
 }
 async #book<T>(change:(book:Book,now:number)=>T):Promise<T>{
  for(let attempt=0;attempt<CAS_ATTEMPTS;attempt++){
   const now=this.#time(),stored=await this.#read(this.budgetPath);
   // Missing durable budget is a configuration failure, never permission to reset paid usage.
   if(stored===null)throw new EditorialTranslationError('TRANSLATION_DISABLED');
   const book=readBook(stored,this.budgetPath,this.#configuration,now),result=change(book,now);
   book.counters.sort((a,b)=>a.key.localeCompare(b.key));book.charges.sort((a,b)=>a.key.localeCompare(b.key));
   try{await this.#write(this.budgetPath,JSON.stringify(book),stored,MAX_BOOK_BYTES);return result;}
   catch(error){if(error instanceof OperationalLedgerConflictError)continue;return fail();}
  }
  return fail();
 }
 async #bucket<T>(key:string,change:(bucket:Bucket,now:number)=>BucketChange<T>|Promise<BucketChange<T>>,paid=false):Promise<T>{
  const path=this.#path(key,paid);
  for(let attempt=0;attempt<CAS_ATTEMPTS;attempt++){
   const now=this.#time(),stored=await this.#read(path),bucket=readBucket(stored,path,this.#configuration,now);
   const result=await change(bucket,now);if(!result.write)return result.value;
   bucket.entries.sort((a,b)=>a.key.localeCompare(b.key));
   try{await this.#write(path,JSON.stringify(bucket),stored,MAX_BUCKET_BYTES);return result.value;}
   catch(error){if(error instanceof OperationalLedgerConflictError)continue;return fail();}
  }
  return fail();
 }
 async permitRead():Promise<EditorialPaidFence|null>{
  return this.#book((book,now)=>{
   for(const key of ['M:'+new Date(now).toISOString().slice(0,7),'T:'+Math.floor(now/60000)]){
    let counter=book.counters.find(value=>value.key===key);
    if(!counter){counter={key,codepoints:0,providers:0,reads:0};book.counters.push(counter);}
    const max=key.startsWith('M:')?book.limits.monthlyReads:book.limits.minuteReads;
    if(counter.reads>=max)throw new EditorialTranslationError(key.startsWith('M:')?'TRANSLATION_BUDGET_EXHAUSTED':'TRANSLATION_RATE_LIMITED');
    counter.reads++;
   }
   return book.cutoverAt===undefined?null:{cutoverAt:book.cutoverAt,coveredSince:book.coverage?.since??null};
  });
 }
 /** Existing v1 content may finish its original entitlement. A missing historical
  * row cannot prove a supplier call never occurred, so it cannot initiate one. */
 async priorReading(key:string,codepoints:number):Promise<EditorialTranslationClaim>{
  return this.#bucket(key,bucket=>{
   const entry=bucket.entries.find(value=>value.key===key);
   if(entry?.codepoints===codepoints&&entry.state==='complete'&&entry.response!==null){
    return {write:false,value:{state:'cached',response:JSON.parse(entry.response) as unknown}};
   }
   throw new EditorialTranslationError(entry?.failure??'TRANSLATION_PREVIOUS_ATTEMPT');
  });
 }
 /** Only inspect completed output. No reservation, quota recovery, charge or cache
  * write is possible here. The service must still revalidate current rights and
  * source identity before exposing any returned private provider bytes. */
 async cachedReading(key:string,codepoints:number,expiresAt:number,paid=false):Promise<Extract<EditorialTranslationClaim,{state:'cached'}>|null>{
  const now=this.#time();
  if(!editorialHash(key)||!integer(codepoints,EDITORIAL_TRANSLATION_MAX_INPUT_CODEPOINTS)||codepoints===0
   ||!Number.isSafeInteger(expiresAt)||expiresAt<=now)throw new EditorialTranslationError('TRANSLATION_SOURCE_UNAVAILABLE');
  return this.#bucket<Extract<EditorialTranslationClaim,{state:'cached'}>|null>(key,(bucket,time)=>{
   if(expiresAt<=time)return {write:false,value:null};
   const entry=bucket.entries.find(value=>value.key===key);
   if(!entry)return {write:false,value:null};
   if(entry.codepoints!==codepoints||!paid&&entry.expiresAt!==expiresAt)return fail();
   if(entry.state!=='complete'||entry.response===null)return {write:false,value:null};
   let response:unknown;try{response=JSON.parse(entry.response) as unknown;}catch{return fail();}
   return {write:false,value:{state:'cached',response}};
  },paid);
 }
 async claim(key:string,codepoints:number,expiresAt:number,paid?:{readonly cutoverAt:number;readonly publishedAt:number;readonly chargeUntil:number}):Promise<EditorialTranslationClaim>{
  const now=this.#time(),owner=randomUUID();
  if(!editorialHash(key)||!integer(codepoints,EDITORIAL_TRANSLATION_MAX_INPUT_CODEPOINTS)||codepoints===0
   ||!Number.isSafeInteger(expiresAt)||expiresAt<=now+EDITORIAL_TRANSLATION_REQUEST_TIMEOUT_MS
   ||(paid?(!integer(paid.cutoverAt)||!integer(paid.publishedAt)||!integer(paid.chargeUntil)
     ||paid.publishedAt>now+300000||paid.chargeUntil<=paid.publishedAt||paid.chargeUntil>paid.publishedAt+259200000||expiresAt>paid.chargeUntil):expiresAt>now+7200000))
   throw new EditorialTranslationError('TRANSLATION_SOURCE_UNAVAILABLE');
  const initial=await this.#bucket<{state:'new'}|EditorialTranslationClaim>(key,async(bucket,time)=>{
   const existing=bucket.entries.find(entry=>entry.key===key);
   if(existing){
    if(existing.codepoints!==codepoints||(!paid&&existing.expiresAt!==expiresAt))return fail();
    if(existing.state==='complete'){
     if(existing.response===null)return fail();let response:unknown;try{response=JSON.parse(existing.response) as unknown;}catch{return fail();}
     return {write:false,value:{state:'cached',response}};
    }
    if(existing.state==='failed'){
     const code=existing.failure??'TRANSLATION_PREVIOUS_ATTEMPT';
     if(existing.dispatchBefore!==null||(code!=='TRANSLATION_RATE_LIMITED'&&code!=='TRANSLATION_BUDGET_EXHAUSTED')
      ||Math.floor(time/60000)<=Math.floor(existing.createdAt/60000))throw new EditorialTranslationError(code);
     // Previous versions retained an uncharged quota denial as a failed entry. Under this bucket's CAS,
     // prove the durable book has no debit before replacing its owner. Dispatched/uncertain attempts stay final.
     const stored=await this.#read(this.budgetPath);
     if(stored===null)throw new EditorialTranslationError('TRANSLATION_DISABLED');
     const charged=readBook(stored,this.budgetPath,this.#configuration,time);
     if(Object.hasOwn(charged.tombstones??{},key)||charged.charges.some(charge=>charge.key===key))throw new EditorialTranslationError(code);
     existing.owner=owner;existing.createdAt=time;existing.expiresAt=expiresAt;existing.state='reserved';existing.failure=null;
     return {write:true,value:{state:'new'}};
    }
    if(time>existing.createdAt+45000)throw new EditorialTranslationError('TRANSLATION_PREVIOUS_ATTEMPT');
    return {write:false,value:{state:'pending'}};
   }
   if(bucket.entries.length>=BUCKET_ENTRIES)throw new EditorialTranslationError('TRANSLATION_RATE_LIMITED');
   bucket.entries.push({key,owner,codepoints,createdAt:time,expiresAt,dispatchBefore:null,state:'reserved',failure:null,response:null,responseHash:null});
   return {write:true,value:{state:'new'}};
  },paid!==undefined);
  if(initial.state!=='new')return initial;
  try{
   const dispatchBefore=await this.#book((book,time)=>{
    if((book.cutoverAt??null)!==(paid?.cutoverAt??null))return fail();
    if(paid&&paid.publishedAt<=paid.cutoverAt&&(!book.coverage||paid.publishedAt<=book.coverage.since))
     throw new EditorialTranslationError('TRANSLATION_PREVIOUS_ATTEMPT');
    const chargeUntil=paid?Math.min(time+600000,paid.chargeUntil):expiresAt,previous=book.charges.find(value=>value.key===key);
    if(previous){
     if(paid&&previous.owner!==owner)throw new EditorialTranslationError('TRANSLATION_PREVIOUS_ATTEMPT');
     if(previous.owner!==owner||previous.codepoints!==codepoints||!paid&&previous.expiresAt!==chargeUntil)return fail();
     return previous.dispatchBefore;
    }
    if(paid){
     if(!book.tombstones)return fail();
     if(Object.hasOwn(book.tombstones,key))throw new EditorialTranslationError('TRANSLATION_PREVIOUS_ATTEMPT');
     if(Object.keys(book.tombstones).length>=6000)throw new EditorialTranslationError('TRANSLATION_RATE_LIMITED');
     book.tombstones[key]=paid.chargeUntil;
    }
    if(book.charges.length>=512)throw new EditorialTranslationError('TRANSLATION_RATE_LIMITED');
    const before=Math.min(time+15000,expiresAt-EDITORIAL_TRANSLATION_REQUEST_TIMEOUT_MS);
    if(before<=time)throw new EditorialTranslationError('TRANSLATION_SOURCE_UNAVAILABLE');
    // Charge both windows if a bounded dispatch/response can cross a UTC boundary.
    const windows=buckets(time,before+EDITORIAL_TRANSLATION_REQUEST_TIMEOUT_MS);
    for(const period of windows){
     let counter=book.counters.find(value=>value.key===period);
     if(!counter){counter={key:period,codepoints:0,providers:0,reads:0};book.counters.push(counter);}
     const max=period.startsWith('M:')?book.limits.monthlyCodepoints:period.startsWith('D:')?book.limits.dailyCodepoints:book.limits.minuteCodepoints;
     if(counter.codepoints+codepoints>max)throw new EditorialTranslationError(period.startsWith('T:')?'TRANSLATION_RATE_LIMITED':'TRANSLATION_BUDGET_EXHAUSTED');
     if(period.startsWith('T:')&&counter.providers>=book.limits.minuteProviderRequests)throw new EditorialTranslationError('TRANSLATION_RATE_LIMITED');
     counter.codepoints+=codepoints;counter.providers++;
    }
    book.charges.push({key,owner,codepoints,expiresAt:chargeUntil,dispatchBefore:before,buckets:windows});return before;
   });
   await this.#bucket(key,bucket=>{
    const entry=bucket.entries.find(value=>value.key===key);
    if(!entry||entry.owner!==owner||entry.state!=='reserved')return fail();
    entry.dispatchBefore=dispatchBefore;return {write:true,value:undefined};
   },paid!==undefined);
   return Object.freeze({state:'owned',reservation:Object.freeze({key,owner,codepoints,expiresAt,dispatchBefore,...(paid?{paid:true as const}:{})})});
  }catch(error){
   const code=error instanceof EditorialTranslationError?error.code:'TRANSLATION_STORAGE_UNAVAILABLE';
   await this.fail(key,owner,code,paid!==undefined).catch(()=>undefined);throw new EditorialTranslationError(code);
  }
 }
 async dispatch(reservation:EditorialTranslationReservation):Promise<void>{
  await this.#bucket(reservation.key,(bucket,now)=>{
   const entry=bucket.entries.find(value=>value.key===reservation.key);
   if(!entry||entry.owner!==reservation.owner||entry.state!=='reserved'||entry.dispatchBefore!==reservation.dispatchBefore
    ||entry.expiresAt!==reservation.expiresAt||entry.codepoints!==reservation.codepoints)return fail();
   if(now>reservation.dispatchBefore||now>=reservation.expiresAt)throw new EditorialTranslationError('TRANSLATION_SOURCE_UNAVAILABLE');
   entry.state='dispatched';return {write:true,value:undefined};
  },reservation.paid);
  // CAS may finish after the checked timestamp. Retain the debit/intent, but deny late permission.
  const now=this.#time();if(now>reservation.dispatchBefore||now>=reservation.expiresAt)throw new EditorialTranslationError('TRANSLATION_SOURCE_UNAVAILABLE');
 }
 async complete(reservation:EditorialTranslationReservation,response:unknown):Promise<void>{
  let body:string;try{body=JSON.stringify(response);}catch{return fail();}
  if(typeof body!=='string'||Buffer.byteLength(body,'utf8')>EDITORIAL_TRANSLATION_MAX_RESPONSE_BYTES)return fail();
  const digest=hash(body);
  await this.#bucket(reservation.key,(bucket,now)=>{
   const entry=bucket.entries.find(value=>value.key===reservation.key);
   if(!entry||entry.owner!==reservation.owner||entry.expiresAt<=now)return fail();
   if(entry.state==='complete'&&entry.responseHash===digest)return {write:false,value:undefined};
   if(entry.state!=='dispatched')return fail();
   entry.state='complete';entry.response=body;entry.responseHash=digest;return {write:true,value:undefined};
  },reservation.paid);
 }
 async fail(key:string,owner:string,code:EditorialTranslationErrorCode,paid=false):Promise<void>{
  if(!editorialErrorCode(code))return fail();
  await this.#bucket(key,bucket=>{
   const entry=bucket.entries.find(value=>value.key===key);
   if(!entry||entry.owner!==owner||entry.state==='complete')return {write:false,value:undefined};
   entry.state='failed';entry.failure=code;return {write:true,value:undefined};
  },paid);
 }
}
