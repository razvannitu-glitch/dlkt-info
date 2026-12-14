import assert from 'node:assert/strict';
import test from 'node:test';
import {retainedEditorialCards} from '../.build/src/iceo/editorial-engine.js';

const generatedAt='2026-12-14T05:12:58.564Z';

test('no eligible previous snapshot triggers no costly corpus read',async()=>{
 let calls=0;
 const controller=new AbortController();
 const retained=await retainedEditorialCards(undefined,controller.signal,async()=>{calls++;throw Error('unnecessary backend access');});
 assert.equal(retained,undefined);
 assert.equal(calls,0);
});
test('an eligible previous snapshot retains full verified article originals',async()=>{
 const previous={generatedAt,cards:[{id:'first'}]};
 const corpus={generatedAt,corpus:{cards:[{id:'first'},{id:'second'}]}};
 let calls=0;
 const retained=await retainedEditorialCards(previous,new AbortController().signal,async()=>{calls++;return corpus;});
 assert.equal(calls,1);
 assert.deepEqual(retained?.cards,corpus.corpus.cards);
});
test('a missing or failed full-corpus read blocks any downgrade to the eligible bounded snapshot',async()=>{
 const previous={generatedAt,cards:[{id:'eligible'}]};
 await assert.rejects(retainedEditorialCards(previous,new AbortController().signal,async()=>{throw Error('private provider failure');}),/private provider failure/u);
 for(const absent of [null,undefined])await assert.rejects(
  retainedEditorialCards(previous,new AbortController().signal,async()=>absent),/NEWS_CORPUS_UNAVAILABLE/u);
});
test('a corpus from another completed generation cannot replace the retained publication',async()=>{
 const previous={generatedAt,cards:[{id:'current-original'}]};
 for(const offset of [-120_000,120_000]){
  const corpus={generatedAt:new Date(Date.parse(generatedAt)+offset).toISOString(),corpus:{cards:[{id:'other-generation-original'}]}};
  await assert.rejects(retainedEditorialCards(previous,new AbortController().signal,async()=>corpus),/NEWS_CORPUS_INVALID/u);
 }
});
test('abort before or during optional retained read never proceeds to publication',async()=>{
 const early=new AbortController();
 early.abort(new Error('COLLECTOR_CANCELLED'));
 let calls=0;
 await assert.rejects(retainedEditorialCards(undefined,early.signal,async()=>{calls++;return null;}),/COLLECTOR_CANCELLED/);
 assert.equal(calls,0);
 const during=new AbortController();
 const previous={generatedAt,cards:[{id:'old'}]};
 await assert.rejects(retainedEditorialCards(previous,during.signal,async()=>{during.abort(new Error('COLLECTOR_CANCELLED'));return null;}),/COLLECTOR_CANCELLED/);
});
