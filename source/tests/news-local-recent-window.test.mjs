import test from 'node:test';
import assert from 'node:assert/strict';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {validNewsPage,validNewsPageItem} from '../.build/src/iceo/news-page-contracts.js';
import {newsCard} from '../.build/src/local/service.js';
import {NOW,iso,article,local,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';
const KEY='test-only-news-cursor-writer-123456789012345678901234567890';
const DAY=86400000;
const query={language:'ro',cityId:'683506',sourceScope:'all',filter:'all',cursor:null};
function mixedLocal(published,now=NOW){
 const entry=local(published.length,{now});
 entry.snapshot.articles=entry.snapshot.articles.map((item,index)=>({...item,publishedAt:iso(published[index])}));
 return entry;
}
test('recent applies the same strict 24h original publication window to both local and global records',async()=>{
 const times=[NOW-2*DAY,NOW-DAY,NOW-DAY+1000,NOW-1000],entry=mixedLocal(times);
 const globals=times.map((published,i)=>article(i+1,{published})),edition=epoch(globals,[entry]);
 assert.equal(edition.corpus.local[0].snapshot.articles.length,4,'collection retains the original local history');
 let now=NOW;const service=new NewsPageService(new CorpusMemoryStore([edition]),KEY,()=>now);
 for(const language of ['ro','en','ja']){
  const page=await service.read({...query,language});
  assert.equal(page.total,4);
  assert.equal(page.expiresAt,iso(NOW+1000));
  assert.deepEqual(new Set(page.items.map(item=>item.card.id)),new Set([...globals.slice(2).map(card=>card.id),...entry.snapshot.articles.slice(2).map(card=>card.id)]));
  assert.ok(validNewsPage(page,NOW,entry.city));
 }
 now+=1000;
 const page=await service.read(query);
 assert.equal(page.total,2,'publication edge is exclusive at exactly 24h');
});
test('today is still the calendar day in the reading city timezone',async()=>{
 const midnight=Date.parse('2026-11-21T22:00:00.000Z');
 const times=[midnight-1000,midnight,NOW-1000],entry=mixedLocal(times),globals=times.map((published,i)=>article(i+1,{published}));
 const page=await new NewsPageService(new CorpusMemoryStore([epoch(globals,[entry])]),KEY,()=>NOW).read({...query,period:'today'});
 assert.equal(page.day.start,iso(midnight));
 assert.equal(page.total,4);
 assert.deepEqual(new Set(page.items.map(item=>item.card.id)),new Set([...globals.slice(1).map(card=>card.id),...entry.snapshot.articles.slice(1).map(card=>card.id)]));
});
test('a newer source check cannot renew local publication age or move signed reading positions',async()=>{
 const published=NOW-DAY+1000,entry=local(25,{published}),store=new CorpusMemoryStore([epoch([],[entry])]);
 let now=NOW;const service=new NewsPageService(store,KEY,()=>now),leased={...query,pageLease:true,positionLease:true};
 const first=await service.read(leased);
 assert.equal(first.total,25);assert.equal(first.items.length,20);assert.equal(first.expiresAt,iso(NOW+1000));assert.ok(first.nextCursor);
 now+=1000;
 const refreshed=epoch([],[local(25,{published,now})],{now,id:'2',revision:2});
 assert.equal(refreshed.corpus.local[0].snapshot.articles.length,25,'the original articles are independently reobserved in the new committed corpus');
 store.epochs.set(refreshed.epoch,refreshed);store.latest=refreshed.epoch;
 const remaining=await service.read({...leased,cursor:first.nextCursor});
 assert.equal(remaining.items.length,0);assert.equal(remaining.total,25);assert.equal(remaining.resolution.from,20);assert.equal(remaining.resolution.to,25);
 assert.ok(remaining.resolution.entries.every(entry=>entry.outcome==='unavailable'&&entry.cause.reason==='evidence-expired'&&entry.cause.expiresAt===iso(now)));
 assert.equal(remaining.nextCursor,null);assert.ok(validNewsPage(remaining,now,entry.city));
 assert.equal((await service.read(leased)).total,0);
});

test('the delivery contract also rejects a forged recent page containing otherwise valid retained local history',async()=>{
 const entry=local(1),page=await new NewsPageService(new CorpusMemoryStore([epoch([],[entry])]),KEY,()=>NOW).read(query);
 assert.ok(validNewsPage(page,NOW,entry.city));
 const stale={...page.items[0].card.news,publishedAt:iso(NOW-DAY-1000)};
 const item={...page.items[0],card:newsCard(stale,entry.city),nf:{...page.items[0].nf,publishedAt:stale.publishedAt}};
 assert.ok(validNewsPageItem(item,NOW,entry.city),'local collection evidence remains structurally valid');
 assert.equal(validNewsPage({...page,items:[item]},NOW,entry.city),false,'a valid retained original is not automatically a valid recent delivery');
});
