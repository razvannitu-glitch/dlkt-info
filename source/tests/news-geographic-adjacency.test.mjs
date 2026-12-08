import test from 'node:test';
import assert from 'node:assert/strict';
import {geographicHomePackages,planGeographicSlots} from '../.build/src/iceo/news-geographic-packages.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {newsCitationKeys,newsPresentationCategory,geographicPackageSlots} from '../.build/src/iceo/news-page-contracts.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {NEWS_SOURCES} from '../.build/src/iceo/news-sources.js';
import {NOW,CATEGORIES,CorpusMemoryStore,article,epoch,hash} from './fixtures/news-corpus.mjs';

const key='controlled-news-adjacency-cursor-123456789012345678901234567890';
const papers=[
 ['DW',i=>'https://www.dw.com/en/controlled-adjacency/a-'+(15000000+i)],
 ['BBC',i=>'https://www.bbc.com/news/articles/controlled-adjacency-'+i],
 ['Reuters',i=>'https://www.reuters.com/world/controlled-adjacency-'+i+'/'],
 ['The Guardian',i=>'https://www.theguardian.com/world/2026/nov/22/controlled-adjacency-'+i],
 ['CNBC',i=>'https://www.cnbc.com/2026/11/22/controlled-adjacency-'+i+'.html'],
 ['RTE',i=>'https://www.rte.ie/news/2026/1122/controlled-adjacency-'+i+'/'],
];
const topics=['science','technology','health','work-education','other'];
function report(i,paper,category,topic,title=CATEGORIES[category]+' '+i){
 const [publisher,url]=papers[paper],sourceUrl=url(i),source=NEWS_SOURCES.find(s=>s.id!=='editorial-frontpage'&&s.topic===topic);
 assert.ok(source);
 const card={...article(i,{published:NOW-10_000-i}),sourceUrl,id:hash(sourceUrl).slice(0,24),identity:sourceUrl,title,publisher,
  attribution:'Source: '+publisher+'. Open the original publication.',sourceIds:[source.id],topic};
 card.contentHash=hash(cardContent(card));return card;
}
function reports(){
 const categories=Object.keys(CATEGORIES);
 const singles=Array.from({length:72},(_,i)=>report(26000+i,(i*7+Math.floor(i/5))%papers.length,categories[(i*5)%categories.length],topics[(i*3+Math.floor(i/4))%topics.length]));
 const group=papers.slice(0,5).map((_,i)=>report(27000+i,i,'13000000','technology','Researchers disclose CVE-2026-43111 in a browser security report '+i));
 return [...singles,...group];
}
const home={language:'en',cityId:null,geographicHome:true,sourceScope:'all',filter:'all',cursor:null};
async function walk(service,query){
 const pages=[];let cursor=null;
 do{const page=await service.read({...query,cursor});pages.push(page);cursor=page.nextCursor;}while(cursor);
 return {items:pages.flatMap(page=>page.items),pages};
}
async function identities(reader,items){
 return Promise.all(items.map(async item=>{
  const sources=[item,...(item.story?.related??[])];let cursor=item.story?.nextSourcesCursor;
  while(cursor){const page=await reader.readSources(cursor);sources.push(...page.sources);cursor=page.nextCursor;}
  const keys=new Set(['category:'+(newsPresentationCategory(item)??'other'),...newsCitationKeys(sources)]);
  return {keys,urls:sources.map(source=>source.card.sourceUrl)};
 }));
}
const score=(a,b)=>['category:','topic:','publisher:'].filter(type=>[...a].some(key=>key.startsWith(type)&&b.has(key))).length;
test('at every new geographic round the first remaining story in its scope minimizes overlap across all cited originals',async()=>{
 const cards=reports(),stored=epoch(cards),service=new NewsPageService(new CorpusMemoryStore([stored]),key,()=>NOW+1000);
 const {items,pages}=await walk(service,home),proofs=await identities(service,items);
 const slots=[...geographicPackageSlots(pages[0].geographicPackages)];
 assert.ok(items.some(item=>item.story?.sourceTotal===5&&item.story.nextSourcesCursor),'some evidence must be outside the initial preview');
 assert.deepEqual(proofs.flatMap(proof=>proof.urls).sort(),cards.map(card=>card.sourceUrl).sort());
 let borders=0,fallbacks=0;
 for(let i=1;i<slots.length;i++){
  if(slots[i-1].round===slots[i].round)continue;
  const previous=proofs[i-1].keys;
  const best=Math.min(...proofs.slice(i).filter((_,j)=>slots[i+j].scope===slots[i].scope).map(proof=>score(previous,proof.keys)));
  assert.equal(score(previous,proofs[i].keys),best,'suboptimal transition at story '+(i+1));
  borders++;if(best>0)fallbacks++;
 }
 assert.ok(borders>10&&fallbacks>0);
 const repeat=new NewsPageService(new CorpusMemoryStore([epoch([...cards].reverse())]),key,()=>NOW+1000);
 assert.deepEqual((await walk(repeat,home)).items.map(item=>item.key),items.map(item=>item.key));
});

test('NF-first browsing binds signed pagination and source continuations to the same full-inventory order in both source scopes',async()=>{
 const cards=reports(),service=new NewsPageService(new CorpusMemoryStore([epoch(cards)]),key,()=>NOW+1000);
 for(const sourceScope of ['edition','all']){
  const query={...home,sourceScope};
  const nf=await service.read({...query,selection:'nf'}),ordinary=await walk(service,query);
  const expanded=await walk(service,{...query,afterDaily:true});
  assert.ok(expanded.pages.length>1&&nf.items.length>1);
  assert.deepEqual(expanded.items.slice(0,nf.items.length).map(item=>item.key),nf.items.map(item=>item.key));
  assert.deepEqual(new Set(expanded.items.map(item=>item.key)),new Set(ordinary.items.map(item=>item.key)));
  const proofs=await identities(service,expanded.items);
  const truncated=expanded.items.filter(item=>item.story?.nextSourcesCursor);
  if(sourceScope==='all')assert.ok(truncated.length>0);
  for(const item of truncated){
   const all=proofs[expanded.items.indexOf(item)].keys;
   assert.deepEqual(item.story.citationKeys,[...all].filter(key=>!key.startsWith('category:')).sort());
  }
  assert.ok(ordinary.items.every(item=>item.story?.citationKeys===undefined));
  const tail=proofs[nf.items.length-1].keys,rest=proofs.slice(nf.items.length);
  assert.equal(score(tail,rest[0].keys),Math.min(...rest.map(proof=>score(tail,proof.keys))));
  assert.deepEqual(expanded.pages[0].counts,ordinary.pages[0].counts);
  assert.deepEqual(expanded.pages[0].coverage,ordinary.pages[0].coverage);
  assert.ok(expanded.pages.every(page=>page.afterDaily===true));
  assert.ok(ordinary.pages.every(page=>page.afterDaily===undefined));
  for(const [cursor,mode] of [[expanded.pages[0].nextCursor,{}],[ordinary.pages[0].nextCursor,{afterDaily:true}]]){
   await assert.rejects(service.read({...query,...mode,cursor}),error=>error.code==='NEWS_EDITION_EXPIRED');
  }
 }
 for(const suffix of ['&afterDaily=0','&afterDaily=1&afterDaily=1','&afterDaily=1&selection=nf','&afterDaily=1&category=03000000']){
  assert.throws(()=>parseNewsPageRequest('/api/news?lang=en&geographicHome=3'+suffix),/NEWS_PAGE_QUERY_INVALID/u);
 }
 assert.throws(()=>parseNewsPageRequest('/api/news?lang=en&afterDaily=1'),/NEWS_PAGE_QUERY_INVALID/u);
});

test('the signed start cursor opens the exact live NF snapshot after another revision is published, and honors the shorter browse lease',async()=>{
 const cards=reports(),first=epoch(cards),second=epoch(cards.slice(0,30),[],{now:NOW+100,id:'2',revision:2});
 const store=new CorpusMemoryStore([first,second]);store.latest=first.epoch;
 let now=NOW+1000,anchor;
 const reader=new NewsPageService(store,key,()=>now),query={...home,period:'today'};
 const nf=await reader.read({...query,selection:'nf'},false,cursor=>{anchor=cursor;});
 assert.ok(anchor);
 store.latest=second.epoch;now+=5000;
 const browse={...query,selection:'browse',afterDaily:true,cursor:anchor};
 const pinned=await reader.read(browse);
 assert.equal(pinned.epoch,nf.epoch);assert.equal(pinned.revision,nf.revision);assert.equal(pinned.startedAt,nf.startedAt);
 assert.deepEqual(pinned.items.slice(0,nf.items.length).map(item=>item.key),nf.items.map(item=>item.key));
 assert.equal((await reader.read({...browse,cursor:null})).epoch,second.epoch);
 for(const edit of [{language:'fr'},{cityId:'683506'},{sourceScope:'edition'},{period:'recent'}])
  await assert.rejects(reader.read({...browse,...edit}),error=>error.code==='NEWS_CONTEXT_MISMATCH');
 await assert.rejects(reader.read({...query,cursor:anchor}),error=>error.code==='NEWS_EDITION_EXPIRED');
 await assert.rejects(reader.readSources(anchor),error=>error.code==='NEWS_CURSOR_INVALID');
 const [body,signature]=anchor.split('.'),decoded=JSON.parse(Buffer.from(body,'base64url'));
 assert.equal(decoded.after,0);assert.equal(decoded.expiresAt,nf.expiresAt);
 const altered=Buffer.from(JSON.stringify({...decoded,after:20})).toString('base64url')+'.'+signature;
 await assert.rejects(reader.read({...browse,cursor:altered}),error=>error.code==='NEWS_CURSOR_INVALID');
 now=Date.parse(nf.expiresAt);
 await assert.rejects(reader.read(browse),error=>error.code==='NEWS_EDITION_EXPIRED');
 now=NOW+1000;
 const marginal=article(60001,{observed:NOW-3600000+3000}),preferred=article(60000,{published:NOW-5000});
 const aging=new NewsPageService(new CorpusMemoryStore([epoch([preferred,marginal])]),key,()=>now);
 const opening=await aging.read({...query,selection:'nf'},false,cursor=>{anchor=cursor;});
 assert.equal(opening.items.length,1);assert.equal(opening.items[0].card.id,preferred.id);
 const full=await aging.read({...query,afterDaily:true,cursor:anchor});
 assert.ok(Date.parse(full.expiresAt)<Date.parse(opening.expiresAt));
 now=Date.parse(full.expiresAt);
 await assert.rejects(aging.read({...query,afterDaily:true,cursor:anchor}),error=>error.code==='NEWS_EDITION_EXPIRED');
});

test('five thousand identically classified originals retain their rank and all remain reachable',()=>{
 const stories=Array.from({length:5000},(_,i)=>i);
 const ordered=geographicHomePackages({local:[],national:[],international:stories},()=>['category:other','topic:other','publisher:single']);
 assert.deepEqual(ordered.items,stories);
 assert.deepEqual(ordered.geographicPackages.international,Array(5000).fill(1));
});

test('a renewed unseen window can draw from a later round in the same scope while retaining the other geographic slots',()=>{
 const keys=(category,topic,publisher)=>['category:'+category,'topic:'+topic,'publisher:'+publisher];
 const old=keys('science','space','one'),local=keys('school','education','local'),clash=keys('weather','space','one');
 const alternate=keys('music','culture','two'),remote=keys('garden','nature','three');
 const slots=[
  {item:'first national',scope:'national',round:8,keys:clash},
  {item:'first international',scope:'international',round:8,keys:remote},
  {item:'next local',scope:'local',round:9,keys:local},
  {item:'later national',scope:'national',round:9,keys:alternate},
  {item:'later international',scope:'international',round:9,keys:clash},
 ];
 const planned=planGeographicSlots(slots,new Set(old));
 assert.equal(planned[0].item,'later national');assert.equal(planned[0].scope,'national');
 assert.deepEqual(new Set(planned.map(slot=>slot.item)),new Set(slots.map(slot=>slot.item)));
 let last=-1,used=new Set();
 for(const entry of planned){
  if(entry.round!==last){last=entry.round;used=new Set();}
  const origin=slots.find(slot=>slot.item===entry.item);assert.equal(entry.scope,origin.scope);
  for(const key of origin.keys){assert.ok(!used.has(key));used.add(key);}
 }
 assert.deepEqual(planned,planGeographicSlots(slots,new Set(old)));
});
