import assert from 'node:assert/strict';
import {buildNewsCorpus,validNewsCorpus} from '../../.build/src/iceo/news-corpus.js';
import {NewsDiagnosticsBuilder,validNewsDiagnostics} from '../../.build/src/iceo/news-diagnostics.js';
import {publicSnapshotDigest} from '../../.build/src/iceo/refresh-ledger.js';

const clone=value=>structuredClone(value),iso=value=>new Date(value).toISOString();

/** Complete controlled producer output; validation uses the production corpus builder. */
export function completeCollection(snapshot,full=snapshot,diagnostics){
 const now=Date.parse(full.generatedAt),corpus=buildNewsCorpus(full,[],now);
 assert.equal(snapshot.generatedAt,corpus.generatedAt);
 return {snapshot,corpus,diagnostics:diagnostics??new NewsDiagnosticsBuilder(now).finish()};
}

const stores=new WeakMap();
/** A committed corpus exists only after the same fenced ledger publication succeeds. */
export function completeCorpusStore(ledger,clock){
 if(stores.has(ledger))return stores.get(ledger);
 const staged=new Map(),committed=new Map(),stages=[],reads=[];
 const publish=ledger.publish.bind(ledger);
 ledger.publish=async(claim,snapshot,digest)=>{
  const pending=staged.get(String(claim.fence));
  assert.ok(pending,'publication requires a staged full corpus');
  assert.equal(pending.claim.leaseToken,claim.leaseToken);
  assert.equal(pending.corpus.generatedAt,snapshot.generatedAt);
  assert.equal(digest,publicSnapshotDigest(snapshot));
  const envelope=await publish(claim,snapshot,digest);
  assert.equal(envelope.digest,digest);
  committed.set(String(claim.fence),{version:'dlkt-news-epoch-1',epoch:String(claim.fence),revision:envelope.revision,
   generatedAt:pending.corpus.generatedAt,publishedAt:iso(clock()),
   expiresAt:iso(Date.parse(pending.corpus.generatedAt)+3_600_000),digest:pending.digest,corpus:clone(pending.corpus)});
  return envelope;
 };
 const store={stages,reads,
  async stage(claim,corpus,diagnostics){
   assert.equal(validNewsCorpus(corpus,clock()),true,'staged fixture must satisfy the complete corpus contract');
   assert.equal(validNewsDiagnostics(diagnostics,clock()),true);
   assert.equal(claim.fence,ledger.lease?.claim.fence);assert.equal(claim.leaseToken,ledger.lease?.claim.leaseToken);
   assert.ok(Date.parse(claim.leaseExpiresAt)>clock());
   const digest=publicSnapshotDigest(corpus),value={claim:clone(claim),corpus:clone(corpus),diagnostics:clone(diagnostics),digest};
   staged.set(String(claim.fence),value);stages.push(value);
   return {epoch:String(claim.fence),digest};
  },
  async read(epoch){reads.push(epoch);return clone(committed.get(epoch)??null);},
  async lookup(){assert.fail('refresh must not look up individual reader references');},
 };
 stores.set(ledger,store);return store;
}
