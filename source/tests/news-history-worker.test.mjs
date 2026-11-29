import test from 'node:test';
import assert from 'node:assert/strict';
import {HistoryArchiveWorker} from '../.build/src/iceo/news-history-worker.js';
import {publicSnapshotDigest} from '../.build/src/iceo/refresh-ledger.js';
import {article,epoch,NOW,iso} from './fixtures/news-corpus.mjs';
const DAY=86400000;
const rights={id:'worker-fixture-grant',revision:1,kind:'global',publisher:'DW',origin:'https://www.dw.com',pathPrefix:'/en/',sourceIds:['news-unclassified'],evidenceUrl:'https://example.com/fixture',reviewedAt:iso(NOW-DAY),expiresAt:iso(NOW+DAY),retentionApproved:true,commercialHistoricalDisplayApproved:true,fields:'original-title-link-metadata'};
const epochs=[epoch([article(101)],[],{id:'4',revision:11}),epoch([article(102)],[],{id:'5',revision:12})];
const reference=value=>({epoch:value.epoch,revision:value.revision,digest:value.digest,expiresAt:value.expiresAt});
const ack=(batch,patch={})=>({epoch:batch.epoch,revision:batch.revision,epochDigest:batch.epochDigest,batchDigest:publicSnapshotDigest(batch),considered:batch.considered,admitted:batch.admitted,omitted:batch.omitted,replayed:false,...patch});
function harness({pending=epochs.map(reference),read,write,grants=[rights]}={}){
 const calls=[],batches=[];
 const store={async pending(limit,signal){assert.ok(!signal.aborted);calls.push('pending:'+limit);return pending;},
  async capture(batch,signal){assert.ok(!signal.aborted);calls.push('capture:'+batch.epoch);batches.push(batch);return write?write(batch,signal):ack(batch);}};
 const corpus={async read(id,signal){assert.ok(!signal.aborted);calls.push('read:'+id);return read?read(id,signal):epochs.find(value=>value.epoch===id)??null;}};
 return {worker:new HistoryArchiveWorker(store,corpus,grants,()=>NOW),calls,batches};
}
test('worker consumes committed epochs oldest first and correlates exact persisted receipts',async()=>{
 const h=harness(),receipt=await h.worker.run();
 assert.deepEqual(h.calls,['pending:4','read:4','capture:4','read:5','capture:5']);
 assert.deepEqual(receipt,{version:'dlkt-history-worker-1',state:'processed',reason:null,selected:2,processed:2,considered:2,admitted:2,omitted:0,replayed:0});
 assert.equal(h.batches[0].records[0].original.publishedAt,epochs[0].corpus.cards[0].date);
 assert.equal(JSON.stringify(receipt).includes('DW'),false);
 const replay=harness({write:batch=>ack(batch,{replayed:true})});
 assert.equal((await replay.worker.run()).replayed,2);
});
test('idle and default-deny projections never fabricate archive content',async()=>{
 const idle=harness({pending:[]});assert.equal((await idle.worker.run()).state,'idle');assert.deepEqual(idle.calls,['pending:4']);
 const noRights=harness({grants:[]}),result=await noRights.worker.run();
 assert.equal(result.admitted,0);assert.equal(result.omitted,2);assert.ok(noRights.batches.every(batch=>batch.records.length===0));
});
test('malformed, duplicate, unsorted and expired pending references fail before any corpus read',async()=>{
 for(const pending of [[reference(epochs[1]),reference(epochs[0])],[reference(epochs[0]),reference(epochs[0])],
  [{...reference(epochs[0]),digest:'bad'}],[{...reference(epochs[0]),expiresAt:iso(NOW)}],
  [{...reference(epochs[0]),private:'do not expose'}],Array.from({length:5},()=>reference(epochs[0]))]){
  const h=harness({pending}),result=await h.worker.run();
  assert.equal(result.state,'blocked');assert.equal(result.reason,'pending-invalid');assert.deepEqual(h.calls,['pending:4']);
 }
});
test('invalid corpus or ambiguous receipt stops before later epochs and never claims capture success',async()=>{
 for(const read of [()=>null,()=>epochs[1],()=>({...epochs[0],digest:'f'.repeat(64)}),()=>({...epochs[0],publishedAt:iso(NOW+1)})]){
  const h=harness({read}),result=await h.worker.run();
  assert.equal(result.reason,'corpus-invalid');assert.equal(result.processed,0);assert.deepEqual(h.calls,['pending:4','read:4']);
 }
 for(const patch of [{batchDigest:'0'.repeat(64)},{epochDigest:'1'.repeat(64)},{admitted:0},{replayed:'true'},{unexpected:true}]){
  const h=harness({write:batch=>ack(batch,patch)}),result=await h.worker.run();
  assert.equal(result.reason,'receipt-invalid');assert.equal(result.processed,0);assert.deepEqual(h.calls,['pending:4','read:4','capture:4']);
 }
 const partial=harness({write:batch=>{if(batch.epoch==='5')throw Error('private upstream text');return ack(batch);}});
 const result=await partial.worker.run();assert.equal(result.state,'blocked');assert.equal(result.reason,'capture-unavailable');assert.equal(result.processed,1);
 assert.equal(JSON.stringify(result).includes('private upstream text'),false);
});
test('bounded deadline aborts an uncertain write; no automatic replay or later epoch',async()=>{
 let aborted=false;
 const h=harness({write:(_batch,signal)=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('cancelled'));},{once:true}))});
 const result=await h.worker.run(4,30);
 assert.equal(result.reason,'deadline');assert.equal(result.processed,0);assert.equal(aborted,true);assert.deepEqual(h.calls,['pending:4','read:4','capture:4']);
 await assert.rejects(h.worker.run(9),/NEWS_HISTORY_WORKER_CONFIG_INVALID/);
});
