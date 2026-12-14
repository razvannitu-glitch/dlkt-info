import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {handleArticlePhoto} from '../.build/api/article-photo.js';
import {articlePhotoPath} from '../.build/src/media/article-photo-reference.js';

const now=Date.parse('2026-11-22T16:00:00.000Z');
const seed=JSON.parse(readFileSync(new URL('./fixtures/card-photos.json',import.meta.url),'utf8'))[0];
const cards=Array.from({length:10},(_,index)=>{
 const identity=seed.sourceUrl+'admission-'+index+'/',card={...seed,identity,sourceUrl:identity,
  date:new Date(now-60000).toISOString(),observedAt:new Date(now).toISOString()};
 card.id=createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0,24);
 card.contentHash=createHash('sha256').update(JSON.stringify({identity:card.identity,title:card.title,sourceUrl:card.sourceUrl,
  date:card.date,dateLabel:card.dateLabel,publisher:card.publisher,deadline:card.deadline,version:card.version,
  summary:card.summary,byline:card.byline,licenseUrl:card.licenseUrl})).digest('hex');
 return card;
});
const reference=index=>({id:cards[index].id,revision:cards[index].contentHash});
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
const photo=article=>({bytes:Buffer.from('fixture raster'),mime:'image/png',width:640,height:360,sha256:'d'.repeat(64),
 metadata:{articleUrl:article.sourceUrl,imageUrl:'https://globalvoices.org/photo.png',basis:'article-opengraph',alt:'',credit:null,caption:null},
 checkedAt:now,until:now+60000});
const dependencies=overrides=>({global:async()=>({generatedAt:new Date(now).toISOString(),state:'ready',cards}),
 local:async()=>({articles:[],sources:[]}),photos:{read:async article=>photo(article)},clock:()=>now,...overrides});
function request(services,ref=reference(0),headers={}){
 const req={method:'GET',url:articlePhotoPath(ref),headers,aborted:false};
 const res={statusCode:200,destroyed:false,writableEnded:false,headers:new Map(),body:undefined,
  setHeader(name,value){this.headers.set(name.toLowerCase(),value);},end(body){this.body=body;this.writableEnded=true;}};
 return{req,res,done:handleArticlePhoto(req,res,services).then(()=>res)};
}

test('a ninth unresolved photo reference is rejected before corpus or snapshot lookup',async()=>{
 const release=deferred(),entered=deferred();let lookups=0,snapshots=0;
 const services=dependencies({corpus:{lookup:async()=>{if(++lookups===8)entered.resolve();await release.promise;return null;}},
  global:async()=>{snapshots++;return{generatedAt:new Date(now).toISOString(),state:'unavailable',cards:[]};}});
 const readers=Array.from({length:8},(_,index)=>request(services,reference(index)));
 let overflow;
 try{
  await entered.promise;
  overflow=request(services,reference(8));
  await Promise.resolve();await Promise.resolve();
  assert.equal(lookups,8,'a busy source-resolution pool must not start a ninth corpus RPC');
  assert.equal(snapshots,0,'no fallback snapshot may bypass the busy source-resolution pool');
  const result=await overflow.done;
  assert.equal(result.statusCode,503);assert.equal(result.headers.get('retry-after'),'30');
  assert.equal(result.headers.get('cache-control'),'no-store');
  assert.deepEqual(JSON.parse(result.body),{error:'ARTICLE_PHOTO_UNAVAILABLE'});
 }finally{
  release.resolve();await Promise.allSettled([...readers,overflow].filter(Boolean).map(reader=>reader.done));
 }
});

test('identical unfinished references share admission at capacity and one abort cannot release or cancel shared work',async()=>{
 const release=deferred(),entered=deferred();let lookups=0,photos=0;
 const services=dependencies({corpus:{lookup:async()=>{if(++lookups===8)entered.resolve();await release.promise;return null;}},
  photos:{read:async article=>{photos++;return photo(article);}}});
 const readers=Array.from({length:8},(_,index)=>request(services,reference(index)));
 let shared,overflow;
 try{
  await entered.promise;
  shared=request(services,reference(0));
  readers[0].req.aborted=true;readers[0].res.destroyed=true;
  let abandonedSettled=false;void readers[0].done.then(()=>{abandonedSettled=true;});
  overflow=request(services,reference(8));
  assert.equal((await overflow.done).statusCode,503);
  assert.equal(lookups,8);assert.equal(abandonedSettled,false,'abandonment must not release an unresolved shared slot');
  release.resolve();
  assert.equal((await shared.done).statusCode,200);
  await Promise.all(readers.map(reader=>reader.done));
  assert.equal(readers[0].res.writableEnded,false);assert.equal(photos,8,'the disconnected subscriber must not start photo acquisition');
  assert.equal((await request(services,reference(0)).done).statusCode,200);
  assert.equal(lookups,9,'the completed authority must not be reused by a later request');
 }finally{
  release.resolve();await Promise.allSettled([...readers,shared,overflow].filter(Boolean).map(reader=>reader.done));
 }
});

test('different revisions of one article never share source resolution',async()=>{
 const release=deferred(),entered=deferred();let lookups=0;
 const services=dependencies({corpus:{lookup:async()=>{if(++lookups===2)entered.resolve();await release.promise;return null;}}});
 const current=request(services),changed=request(services,{...reference(0),revision:'f'.repeat(64)});
 try{
  await entered.promise;assert.equal(lookups,2);release.resolve();
  assert.equal((await current.done).statusCode,200);assert.equal((await changed.done).statusCode,404);
 }finally{release.resolve();await Promise.allSettled([current.done,changed.done]);}
});

test('a shared resolution rejection after one subscriber aborts still returns the normal error to the other',async()=>{
 const release=deferred(),entered=deferred();let lookups=0;
 const services=dependencies({corpus:{lookup:async()=>{lookups++;entered.resolve();await release.promise;throw Error('fixture corpus unavailable');}},
  global:async()=>{throw Error('fixture fallback unavailable');}});
 const abandoned=request(services);let remaining;
 try{
  await entered.promise;remaining=request(services);
  abandoned.req.aborted=true;abandoned.res.destroyed=true;
  release.resolve();
  const error=await remaining.done;await abandoned.done;
  assert.equal(lookups,1);assert.equal(error.statusCode,503);
  assert.equal(error.headers.get('retry-after'),'30');assert.equal(error.headers.get('cache-control'),'no-store');
  assert.deepEqual(JSON.parse(error.body),{error:'ARTICLE_PHOTO_UNAVAILABLE'});
  assert.equal(abandoned.res.writableEnded,false,'a shared failure must not write to the disconnected subscriber');
  assert.equal((await request(services,reference(1)).done).statusCode,503);
  assert.equal(lookups,2,'a rejected shared resolution must release its slot');
 }finally{release.resolve();await Promise.allSettled([abandoned,remaining].filter(Boolean).map(reader=>reader.done));}
});

for(const mode of ['success','null','synchronous throw','asynchronous rejection']){
 test('source-resolution capacity is released after '+mode,async()=>{
  let lookups=0;
  const normal=dependencies(),services=dependencies({corpus:{lookup:()=>{lookups++;return Promise.resolve(null);}},
   global:()=>{
    if(mode==='synchronous throw')throw Error('fixture snapshot rejected');
    if(mode==='asynchronous rejection')return Promise.reject(Error('fixture snapshot rejected'));
    if(mode==='null')return Promise.resolve({generatedAt:new Date(now).toISOString(),state:'unavailable',cards:[]});
    return normal.global();
   }});
  const expected=mode==='success'?200:mode==='null'?404:503;
  const results=await Promise.all(Array.from({length:8},(_,index)=>request(services,reference(index)).done));
  assert.ok(results.every(result=>result.statusCode===expected));
  assert.equal((await request(services,reference(8)).done).statusCode,expected);
  assert.equal(lookups,9,'settled resolutions must not retain admission slots');
 });
}

test('a later ETag/cache hit still requires current source authority',async()=>{
 let available=true,lookups=0,photos=0;
 const services=dependencies({corpus:{lookup:async()=>{lookups++;return null;}},
  global:async()=>({generatedAt:new Date(now).toISOString(),state:available?'ready':'unavailable',cards}),
  photos:{read:async article=>{photos++;return photo(article);}}});
 const first=await request(services).done;assert.equal(first.statusCode,200);
 available=false;
 const second=await request(services,reference(0),{'if-none-match':first.headers.get('etag')}).done;
 assert.equal(second.statusCode,404);assert.equal(lookups,2);assert.equal(photos,1);
 assert.notEqual(second.statusCode,304,'cached bytes cannot authorize a withdrawn source');
});

test('source expiry while resolution is pending prevents photo acquisition',async()=>{
 const release=deferred(),entered=deferred();let clock=now,photos=0;
 const services=dependencies({clock:()=>clock,corpus:{lookup:async()=>{entered.resolve();await release.promise;return null;}},
  photos:{read:async article=>{photos++;return photo(article);}}});
 const reader=request(services);
 try{
  await entered.promise;clock=now+3600001;release.resolve();
  assert.equal((await reader.done).statusCode,404);assert.equal(photos,0);
 }finally{release.resolve();await reader.done;}
});

test('eight pending photo downloads do not block fresh resolution of a cached photo',async()=>{
 const release=deferred(),entered=deferred();let lookups=0,downloads=0;
 const cachedId=cards[8].id;
 const services=dependencies({corpus:{lookup:async()=>{lookups++;return null;}},photos:{read:async article=>{
  if(article.id===cachedId)return photo(article);
  if(++downloads===8)entered.resolve();await release.promise;return photo(article);
 }}});
 const readers=Array.from({length:8},(_,index)=>request(services,reference(index)));
 try{
  await entered.promise;
  const cached=await request(services,reference(8)).done;
  assert.equal(cached.statusCode,200);assert.equal(lookups,9);assert.equal(downloads,8);
 }finally{release.resolve();await Promise.allSettled(readers.map(reader=>reader.done));}
});
