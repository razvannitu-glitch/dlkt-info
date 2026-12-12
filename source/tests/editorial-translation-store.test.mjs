import test from 'node:test';
import assert from 'node:assert/strict';
import {EditorialTranslationStore} from '../.build/src/iceo/editorial-translation-store.js';
import {createEditorialTranslationService} from '../.build/src/iceo/editorial-translation-service.js';
import {InMemoryOperationalLedgerStorage} from '../.build/src/operational-ledger/storage.js';
import {NOW,fixture,configuration,environment,providerReply} from './fixtures/editorial-translation.mjs';

const key=number=>'a'.repeat(60)+number.toString(16).padStart(4,'0');
const limits={DLKT_INFO_TRANSLATION_DAILY_CODEPOINT_LIMIT:'500',DLKT_INFO_TRANSLATION_MONTHLY_CODEPOINT_LIMIT:'500',
 DLKT_INFO_TRANSLATION_MINUTE_CODEPOINT_LIMIT:'500',DLKT_INFO_TRANSLATION_MINUTE_PROVIDER_REQUEST_LIMIT:'2',
 DLKT_INFO_TRANSLATION_MINUTE_READ_LIMIT:'2',DLKT_INFO_TRANSLATION_MONTHLY_READ_LIMIT:'3'};

test('missing durable budget or missing CAS cannot reset or authorize provider usage',async()=>{
 const config=configuration(),memory=new InMemoryOperationalLedgerStorage(),store=new EditorialTranslationStore(memory,config,()=>NOW);
 await assert.rejects(store.permitRead(),{code:'TRANSLATION_DISABLED'});assert.equal(memory.list().length,0);
 assert.throws(()=>new EditorialTranslationStore({read:memory.read.bind(memory),create:memory.create.bind(memory)},config),{code:'TRANSLATION_DISABLED'});
});

test('same-key atomic reservation has one owner across workers and never repeats uncertain dispatch',async()=>{
 const item=await fixture(),a=new EditorialTranslationStore(item.storage,item.config,item.clock),b=new EditorialTranslationStore(item.storage,item.config,item.clock);
 const results=await Promise.all([a.claim(key(1),100,NOW+120000),b.claim(key(1),100,NOW+120000)]);
 assert.deepEqual(results.map(value=>value.state).sort(),['owned','pending']);
 const owned=results.find(value=>value.state==='owned');assert.ok(owned);
 const book=await item.budget();assert.equal(book.charges.length,1);assert.ok(book.counters.every(value=>value.codepoints===100&&value.providers===1));
 await a.dispatch(owned.reservation);
 await assert.rejects(b.dispatch(owned.reservation),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 await a.fail(owned.reservation.key,owned.reservation.owner,'TRANSLATION_PROVIDER_TIMEOUT');
 await assert.rejects(b.claim(key(1),100,NOW+120000),{code:'TRANSLATION_PROVIDER_TIMEOUT'});
 assert.deepEqual(await item.budget(),book);
});

test('concurrent distinct requests cannot both spend past one remaining provider slot',async()=>{
 const item=await fixture({envPatch:{...limits,DLKT_INFO_TRANSLATION_MINUTE_PROVIDER_REQUEST_LIMIT:'1'}});
 const stores=[new EditorialTranslationStore(item.storage,item.config,item.clock),new EditorialTranslationStore(item.storage,item.config,item.clock)];
 const results=await Promise.allSettled(stores.map((store,index)=>store.claim(key(index+1),100,NOW+120000)));
 assert.equal(results.filter(value=>value.status==='fulfilled').length,1);
 assert.equal(results.find(value=>value.status==='rejected').reason.code,'TRANSLATION_RATE_LIMITED');
 const book=await item.budget();assert.equal(book.charges.length,1);assert.ok(book.counters.every(value=>value.codepoints===100&&value.providers===1));
});

test('a precharge applicant can retry the same key after its quota window, including concurrent readers',async()=>{
 const item=await fixture({envPatch:{...limits,DLKT_INFO_TRANSLATION_MINUTE_PROVIDER_REQUEST_LIMIT:'1'}});
 const store=new EditorialTranslationStore(item.storage,item.config,item.clock),expires=NOW+300000;
 await store.claim(key(1),100,expires);
 await assert.rejects(store.claim(key(2),100,expires),{code:'TRANSLATION_RATE_LIMITED'});
 const rejected=await item.budget();assert.deepEqual(rejected.charges.map(charge=>charge.key),[key(1)]);
 await assert.rejects(store.claim(key(2),100,expires),{code:'TRANSLATION_RATE_LIMITED'});
 item.advance(120000);
 const retry=await Promise.all([store.claim(key(2),100,expires),store.claim(key(2),100,expires)]);
 assert.deepEqual(retry.map(claim=>claim.state).sort(),['owned','pending']);
 const granted=retry.find(claim=>claim.state==='owned');
 await store.dispatch(granted.reservation);await store.complete(granted.reservation,{once:true});
 assert.deepEqual(await store.claim(key(2),100,expires),{state:'cached',response:{once:true}});
 const book=await item.budget();assert.equal(book.charges.filter(charge=>charge.key===key(2)).length,1);
 assert.equal(book.counters.find(counter=>counter.key.startsWith('M:')).codepoints,200);
});

test('the reader reaches its provider exactly once after an earlier pre-dispatch throttle',async()=>{
 const item=await fixture({envPatch:{DLKT_INFO_TRANSLATION_MINUTE_PROVIDER_REQUEST_LIMIT:'1'}});
 const store=new EditorialTranslationStore(item.storage,item.config,item.clock);
 await store.claim(key(1),1,NOW+300000);
 let calls=0;
 const reader=createEditorialTranslationService(item.env,{corpus:item.corpus,storage:item.storage,now:item.clock,
  observeFailure:()=>{},provider:{async translate(request){calls++;return providerReply(request);}}});
 await assert.rejects(reader.read(item.query),{code:'TRANSLATION_RATE_LIMITED'});
 assert.equal(calls,0);
 item.advance(60000);
 assert.equal((await reader.read(item.query)).status,'translated');
 assert.equal((await reader.read(item.query)).status,'translated');
 assert.equal(calls,1);
 assert.equal((await item.budget()).charges.filter(charge=>charge.key===item.request.key).length,1);
});

test('an existing debit prevents reopening even a legacy quota failure whose bucket lost its dispatch time',async()=>{
 const item=await fixture(),store=new EditorialTranslationStore(item.storage,item.config,item.clock),expires=NOW+300000;
 const claim=await store.claim(key(1),100,expires);await store.fail(key(1),claim.reservation.owner,'TRANSLATION_RATE_LIMITED');
 const record=item.storage.list().find(value=>value.pathname.includes('/bucket-'));
 const bucket=JSON.parse(record.body);bucket.entries[0].dispatchBefore=null;
 await item.storage.compareAndSwap(record.pathname,JSON.stringify(bucket),record.etag);
 const budget=await item.budget();item.advance(120000);
 await assert.rejects(store.claim(key(1),100,expires),{code:'TRANSLATION_RATE_LIMITED'});
 assert.deepEqual(await item.budget(),budget);
 assert.equal(JSON.parse((await item.storage.read(record.pathname)).body).entries[0].owner,claim.reservation.owner);
});

test('bounded cache preserves active claims and rejects modified response bytes',async()=>{
 const item=await fixture(),store=new EditorialTranslationStore(item.storage,item.config,item.clock);
 const first=await store.claim(key(1),10,NOW+120000);await store.dispatch(first.reservation);
 const response={synthetic:'private normalized provider reply'};await store.complete(first.reservation,response);
 await store.complete(first.reservation,response);
 assert.deepEqual(await store.claim(key(1),10,NOW+120000),{state:'cached',response});
 await assert.rejects(store.claim(key(1),11,NOW+120000),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 for(let index=2;index<=8;index++)assert.equal((await store.claim(key(index),10,NOW+120000)).state,'owned');
 await assert.rejects(store.claim(key(9),10,NOW+120000),{code:'TRANSLATION_RATE_LIMITED'});
 assert.equal((await store.claim(key(1),10,NOW+120000)).state,'cached');
 const stored=item.storage.list().find(value=>value.pathname.includes('/bucket-'));assert.ok(stored);
 const bucket=JSON.parse(stored.body);bucket.entries.find(value=>value.key===key(1)).response='{"tampered":true}';
 await item.storage.compareAndSwap(stored.pathname,JSON.stringify(bucket),stored.etag);
 await assert.rejects(store.claim(key(1),10,NOW+120000),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
});

test('month and project budget survives daily rollover, instance rotation and attempted config-only reset',async()=>{
 const item=await fixture({envPatch:limits}),store=new EditorialTranslationStore(item.storage,item.config,item.clock);
 await store.claim(key(1),300,NOW+120000);
 item.advance(86400000);
 const rotated=configuration({...item.env,DLKT_INFO_TRANSLATION_INSTANCE_ID:'33333333-3333-4333-8333-333333333333'});
 const next=new EditorialTranslationStore(item.storage,rotated,item.clock);
 await assert.rejects(next.claim(key(2),250,item.clock()+120000),{code:'TRANSLATION_BUDGET_EXHAUSTED'});
 assert.equal((await item.budget()).counters.find(value=>value.key==='M:2026-12').codepoints,300);
 for(const patch of [
  {DLKT_INFO_TRANSLATION_BUDGET_ID:'33333333-3333-4333-8333-333333333333'},
  {DLKT_INFO_TRANSLATION_MONTHLY_CODEPOINT_LIMIT:'600'},
 ]){
  const changed=new EditorialTranslationStore(item.storage,configuration({...item.env,...patch}),item.clock);
  await assert.rejects(changed.permitRead(),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 }
});

test('UTC boundary reserves every affected provider interval before dispatch, including next month',async()=>{
 const time=Date.parse('2026-12-31T23:59:50.000Z'),item=await fixture(),store=new EditorialTranslationStore(item.storage,item.config,item.clock);
 item.advance(time-NOW);
 const claim=await store.claim(key(1),120,time+120000);assert.equal(claim.state,'owned');
 const book=await item.budget(),periods=book.counters.map(value=>value.key);
 for(const expected of ['D:2026-12-31','D:2027-01-01','M:2026-12','M:2027-01','T:'+Math.floor(time/60000),'T:'+(Math.floor(time/60000)+1)])
  assert.ok(periods.includes(expected),expected);
 assert.ok(book.counters.every(value=>value.codepoints===120&&value.providers===1));
});

test('admitted-read limits are separate from provider counters and rejected requests do not create refunds',async()=>{
 const item=await fixture({envPatch:limits}),store=new EditorialTranslationStore(item.storage,item.config,item.clock);
 await store.permitRead();await store.permitRead();
 await assert.rejects(store.permitRead(),{code:'TRANSLATION_RATE_LIMITED'});
 item.advance(60000);await store.permitRead();
 await assert.rejects(store.permitRead(),{code:'TRANSLATION_BUDGET_EXHAUSTED'});
 const book=await item.budget();assert.equal(book.counters.find(value=>value.key==='M:2026-12').reads,3);
 assert.ok(book.counters.every(value=>value.codepoints===0&&value.providers===0));assert.equal(book.charges.length,0);
});

test('late CAS cannot grant dispatch permission and conservatively retains the already reserved intent',async()=>{
 const item=await fixture();let slow=false;
 const storage={read:async path=>{if(slow&&path.includes('/bucket-'))item.advance(7000);return item.storage.read(path);},
  create:(...args)=>item.storage.create(...args),
  compareAndSwap:async(path,...args)=>{if(slow&&path.includes('/bucket-'))item.advance(7000);return item.storage.compareAndSwap(path,...args);}};
 const store=new EditorialTranslationStore(storage,item.config,item.clock),claim=await store.claim(key(1),100,NOW+120000);
 item.advance(14000);slow=true;
 await assert.rejects(store.dispatch(claim.reservation),{code:'TRANSLATION_SOURCE_UNAVAILABLE'});
 const bucket=JSON.parse(item.storage.list().find(value=>value.pathname.includes('/bucket-')).body);
 assert.equal(bucket.entries[0].state,'dispatched');assert.ok(item.clock()>claim.reservation.dispatchBefore);
 assert.equal((await item.budget()).charges.length,1);
});

test('unknown crashed attempts are never taken over and storage errors do not expose credentials',async()=>{
 const item=await fixture(),store=new EditorialTranslationStore(item.storage,item.config,item.clock);
 await store.claim(key(1),10,NOW+120000);item.advance(45001);
 await assert.rejects(store.claim(key(1),10,NOW+120000),{code:'TRANSLATION_PREVIOUS_ATTEMPT'});
 const broken={read:async()=>{throw Error('private credential must never escape');},create:()=>assert.fail(),compareAndSwap:()=>assert.fail()};
 await assert.rejects(new EditorialTranslationStore(broken,configuration(environment()),()=>NOW).permitRead(),
  error=>error.code==='TRANSLATION_STORAGE_UNAVAILABLE'&&!error.message.includes('credential'));
});

test('ambiguous successful budget write retains its debit and never grants dispatch after the adapter reports failure',async()=>{
 const item=await fixture();let uncertain=true;
 const storage={read:(...args)=>item.storage.read(...args),create:(...args)=>item.storage.create(...args),
  async compareAndSwap(path,body,etag){
   const record=await item.storage.compareAndSwap(path,body,etag);
   if(uncertain&&path===item.budgetPath&&JSON.parse(body).charges.length>0){uncertain=false;throw Error('Connection lost after committed CAS');}
   return record;
  }};
 const store=new EditorialTranslationStore(storage,item.config,item.clock);
 await assert.rejects(store.claim(key(1),100,NOW+120000),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 const book=await item.budget();assert.equal(book.charges.length,1);assert.ok(book.counters.every(value=>value.codepoints===100));
 await assert.rejects(store.claim(key(1),100,NOW+120000),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 assert.deepEqual(await item.budget(),book);
});

test('ambiguous claim creation cannot be taken over or dispatch without a durable budget reservation',async()=>{
 const item=await fixture();let uncertain=true;
 const storage={read:(...args)=>item.storage.read(...args),compareAndSwap:(...args)=>item.storage.compareAndSwap(...args),
  async create(path,body){
   const record=await item.storage.create(path,body);
   if(uncertain&&path.includes('/bucket-')){uncertain=false;throw Error('Connection lost after committed create');}
   return record;
  }};
 const store=new EditorialTranslationStore(storage,item.config,item.clock);
 await assert.rejects(store.claim(key(1),100,NOW+120000),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 assert.equal((await store.claim(key(1),100,NOW+120000)).state,'pending');
 item.advance(45001);await assert.rejects(store.claim(key(1),100,NOW+120000),{code:'TRANSLATION_PREVIOUS_ATTEMPT'});
 assert.equal((await item.budget()).charges.length,0);
});

test('prepared cache inspection never creates or mutates a reservation, debit or cache record',async()=>{
 const item=await fixture(),store=new EditorialTranslationStore(item.storage,item.config,item.clock),expires=NOW+120000;
 const snapshot=()=>JSON.stringify(item.storage.list());
 let before=snapshot();assert.equal(await store.cachedReading(key(1),10,expires),null);assert.equal(snapshot(),before);
 const claim=await store.claim(key(1),10,expires);before=snapshot();
 assert.equal(await store.cachedReading(key(1),10,expires),null);assert.equal(snapshot(),before);
 await store.dispatch(claim.reservation);before=snapshot();
 assert.equal(await store.cachedReading(key(1),10,expires),null);assert.equal(snapshot(),before);
 const value={fields:{title:'Stored text',summary:'Stored summary'}};
 await store.complete(claim.reservation,value);before=snapshot();
 assert.deepEqual(await store.cachedReading(key(1),10,expires),{state:'cached',response:value});
 await assert.rejects(store.cachedReading(key(1),11,expires),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 await assert.rejects(store.cachedReading(key(1),10,expires+1),{code:'TRANSLATION_STORAGE_UNAVAILABLE'});
 assert.equal(snapshot(),before);
 item.advance(120001);await assert.rejects(store.cachedReading(key(1),10,expires),{code:'TRANSLATION_SOURCE_UNAVAILABLE'});
 assert.equal(snapshot(),before);
});
