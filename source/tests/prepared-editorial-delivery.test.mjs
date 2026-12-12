import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {handleNewsPage} from '../.build/api/news-page.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {validNewsPage,NEWS_MAX_RESPONSE_BYTES} from '../.build/src/iceo/news-page-contracts.js';
import {newsroomRevisionPayload} from '../.build/src/iceo/newsroom-readings.js';
import {NewsroomEditionReadings,reviewedEvidenceDigest,verifyPreparedEditorialReading} from '../.build/src/iceo/reviewed-event-briefs.js';
import {withPreparedEditorialReadings} from '../.build/src/iceo/newsroom-preparation.js';
import {NOW,article,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const KEY='prepared-editorial-delivery-test-key-'.repeat(3);
const BASE='/api/news-page?lang=ro&category=all&sourceScope=all';
const catalogue=rows=>({version:1,locale:'ro',rows});
const roTitle='Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.';
const roSummary='Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.';
const enSummary='Local residents will receive additional public transport services under the new investment programme.';
function resign(row,locale='ro'){
 return {...row,revision:locale+'-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24)};
}
async function rowFor(item,patch={}){
 const sources=[item,...(item.story?.related??[])];
 return resign({key:item.story?.key??item.key,url:item.card.sourceUrl,
  evidenceSha256:await reviewedEvidenceDigest(sources),title:roTitle,summary:roSummary,
  evidence:sources.map(source=>({url:source.card.sourceUrl,note:'Controlled editorial test evidence.'})),...patch});
}
function service(){
 const categories=['03000000','05000000','13000000','11000000'];
 const cards=Array.from({length:24},(_,i)=>article(801+i,{category:categories[i%4],language:'en'}));
 return new NewsPageService(new CorpusMemoryStore([epoch(cards)]),KEY,()=>NOW);
}
async function call(url,source,fetcher,clock=()=>NOW){
 const response={headers:{},statusCode:0,body:'',setHeader(key,value){this.headers[key]=value;},end(body=''){this.body=body;}};
 await handleNewsPage({url,method:'GET',headers:{}},response,source,clock,fetcher);
 return response;
}
async function settle(reader,page,items=page.items){
 for(let attempt=0;attempt<100;attempt++){
  const result=reader.sync(page,items);if(result!=='pending')return result;
  await delay(2);
 }
 assert.fail('prepared editorial receipt verification did not settle');
}

test('negotiated actual endpoint prepares the selected editorial pair, retains signed pages and shares a bounded catalogue read',async()=>{
 const source=service(),request=parseNewsPageRequest(BASE),raw=await source.read(request);
 assert.equal(raw.items.length,20);assert.ok(raw.nextCursor);
 assert.deepEqual(parseNewsPageRequest(BASE+'&readingFields=2'),request);
 const nextUrl=BASE+'&cursor='+encodeURIComponent(raw.nextCursor),next=await source.read(parseNewsPageRequest(nextUrl));
 const good=await rowFor(raw.items[0]),foreign=await rowFor(raw.items[1],{summary:enSummary}),stale=await rowFor(raw.items[2],{evidenceSha256:'0'.repeat(64)}),later=await rowFor(next.items[0]);
 let upstream=catalogue([good,foreign,stale,later]),reads=0;
 const fetcher=async(url,options)=>{
  reads++;assert.equal(url,'https://raw.githubusercontent.com/razvannitu-glitch/dlkt-info/refs/heads/dlkt-newsroom/readings/ro.json');
  assert.equal(options.method,'GET');assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  return new Response(JSON.stringify(upstream),{headers:{'content-type':'application/json'}});
 };
 const [legacy,modern]=await Promise.all([call(BASE+'&readingFields=1',source,fetcher),call(BASE+'&readingFields=2',source,fetcher)]);
 assert.equal(legacy.statusCode,200);assert.equal(modern.statusCode,200);
 assert.equal(reads,1);
 const first=JSON.parse(modern.body),old=JSON.parse(legacy.body);
 assert.ok(validNewsPage(first,NOW));assert.ok(Buffer.byteLength(modern.body)<=NEWS_MAX_RESPONSE_BYTES);
 assert.ok(old.items.every(item=>!Object.hasOwn(item,'editorialReading')));
 assert.deepEqual(first.items.map(item=>item.key),raw.items.map(item=>item.key));
 assert.deepEqual(first.items.map(item=>item.card),raw.items.map(item=>item.card));
 assert.deepEqual(first.coverage,raw.coverage);assert.equal(first.total,raw.total);assert.equal(first.nextCursor,raw.nextCursor);
 assert.deepEqual(first.items[0].editorialReading,{locale:'ro',row:good});
 assert.ok(first.items.slice(1).every(item=>item.editorialReading===null));
 assert.notEqual(modern.headers.ETag,legacy.headers.ETag);
 const continued=await call(nextUrl+'&readingFields=2',source,fetcher);
 assert.equal(continued.statusCode,200);assert.equal(reads,1,'continuation reuses the same recent catalogue');
 const second=JSON.parse(continued.body);
 assert.deepEqual(second.items.map(item=>item.key),next.items.map(item=>item.key));
 assert.deepEqual(second.items[0].editorialReading,{locale:'ro',row:later});
 assert.equal(second.nextCursor,next.nextCursor);
 const reader=new NewsroomEditionReadings(()=>{assert.fail('attached pages must not request the separate catalogue');},()=>{});
 assert.equal(await settle(reader,first),'ready');
 assert.equal(reader.reading(first.items[0],'ro',NOW)?.title,roTitle);
 assert.equal(reader.reading(first.items[0],'ro',NOW)?.summary,roSummary);
 assert.equal(reader.reading(first.items[1],'ro',NOW),null);
 assert.equal(reader.reading(first.items[0],'en',NOW),null);
 assert.equal(await settle(reader,first,[...first.items,...second.items]),'ready');
 assert.equal(reader.reading(second.items[0],'ro',NOW)?.title,roTitle);
 reader.reset();
 // Explicit catalogue reload observes a withdrawal and invalidates the recent
 // snapshot without changing the existing legacy endpoint's refresh semantics.
 upstream=catalogue([]);
 const withdrawn=await call('/api/news-page?view=readings&lang=ro&prepared=1',source,fetcher);
 assert.equal(withdrawn.statusCode,200);assert.equal(reads,2);
 const fresh=await call(BASE+'&readingFields=2',source,fetcher);
 assert.equal(fresh.statusCode,200);assert.equal(reads,2);
 assert.ok(JSON.parse(fresh.body).items.every(item=>item.editorialReading===null));
});

test('wrong original, changed editorial revision, incomplete evidence and expired source cannot be presented',async()=>{
 const source=service(),raw=await source.read(parseNewsPageRequest(BASE)),item=raw.items[0],good=await rowFor(item);
 const page=await withPreparedEditorialReadings(raw,catalogue([good]),()=>NOW);
 const attached=page.items[0],receipt=attached.editorialReading;assert.ok(receipt);
 assert.ok(await verifyPreparedEditorialReading(attached,'ro',receipt));
 assert.equal(await verifyPreparedEditorialReading(attached,'en',receipt),undefined);
 assert.equal(await verifyPreparedEditorialReading(attached,'ro',{...receipt,row:{...good,title:roTitle+' Nou'}}),undefined);
 const changed={...attached,card:{...attached.card,title:attached.card.title+' changed'}};
 assert.equal(await verifyPreparedEditorialReading(changed,'ro',receipt),undefined);
 const wrongKey={...receipt,row:resign({...good,key:raw.items[1].key})};
 assert.equal(validNewsPage({...page,items:[{...attached,editorialReading:wrongKey},...page.items.slice(1)]},NOW),false);
 const wrongLocale={locale:'en',row:resign(good,'en')};
 assert.equal(validNewsPage({...page,items:[{...attached,editorialReading:wrongLocale},...page.items.slice(1)]},NOW),false);
 const missing=await withPreparedEditorialReadings(raw,null,()=>NOW);
 assert.ok(missing.items.every(value=>value.editorialReading===null));
 const expired=await withPreparedEditorialReadings(raw,catalogue([good]),()=>Date.parse(raw.expiresAt));
 assert.ok(expired.items.every(value=>value.editorialReading===null));
 const reader=new NewsroomEditionReadings(()=>{assert.fail('missing receipt cannot trigger a fallback fetch');},()=>{});
 assert.equal(await settle(reader,missing),'ready');assert.equal(reader.reading(missing.items[0],'ro',NOW),null);
 reader.reset();
});
