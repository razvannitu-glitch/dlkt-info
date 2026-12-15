import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {handleNewsPage} from '../.build/api/news-page.js';
import {NewsPageService,NewsPageError,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {confirmedReadingFields,eventReadingOriginal} from '../.build/src/iceo/news-page-contracts.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {withPreparedNativeReadings,prepareNativeOriginalFields} from '../.build/src/iceo/news-original-language.js';
import {NEWS_MAX_RESPONSE_BYTES,validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {NOW,iso,hash,article,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const KEY='story-api-test-writer-key-'.repeat(3);
const request=(url='/api/news-page?lang=en',headers={},method='GET')=>({method,url,headers});
const response=()=>({statusCode:0,headers:{},body:'',setHeader(name,value){this.headers[name]=value;},end(value=''){this.body=value;}});
const query={language:'en',cityId:null,filter:'all',cursor:null};
const etag=body=>'"'+createHash('sha256').update(body,'utf8').digest('hex')+'"';
function event(id,options){
 const card=article(id,options);card.title='COP31 negotiators discuss a new draft agreement: original '+id;card.contentHash=hash(cardContent(card));return card;
}
function reader(cards=[article(1)]){
 return new NewsPageService(new CorpusMemoryStore([epoch(cards)]),KEY,()=>NOW);
}
test('only an anonymous valid first page has a fresh bounded CDN lifetime and an exact-body ETag for GET and HEAD',async()=>{
 const real=reader(),page=await real.read(query);let calls=0;
 const source={async read(){calls++;return page;},async readSources(){throw Error('Unexpected sources');}};
 const get=response();await handleNewsPage(request(),get,source,()=>NOW);
 assert.equal(get.statusCode,200);assert.equal(get.headers['Cache-Control'],'public, max-age=0, s-maxage=10, must-revalidate');
 assert.equal(get.headers.ETag,etag(get.body));assert.equal(get.headers['Content-Type'],'application/json; charset=utf-8');
 assert.equal(get.headers['X-Content-Type-Options'],'nosniff');assert.equal(get.headers['Referrer-Policy'],'no-referrer');
 assert.equal(get.headers['X-DLKT-News-Epoch'],page.epoch);assert.equal(get.headers.Vary,undefined);
 assert.doesNotMatch(get.headers['Cache-Control'],/stale-while-revalidate|stale-if-error/);
 const head=response();await handleNewsPage(request(undefined,{},'HEAD'),head,source,()=>NOW);
 assert.equal(head.statusCode,200);assert.equal(head.body,'');assert.equal(head.headers.ETag,get.headers.ETag);assert.equal(head.headers['Cache-Control'],get.headers['Cache-Control']);
 const conditional=response();await handleNewsPage(request(undefined,{'if-none-match':'W/'+get.headers.ETag}),conditional,source,()=>NOW);
 assert.equal(conditional.statusCode,304);assert.equal(conditional.body,'');assert.equal(conditional.headers.ETag,get.headers.ETag);assert.equal(calls,3);
 const list=response();await handleNewsPage(request(undefined,{'if-none-match':'"different", '+get.headers.ETag}),list,source,()=>NOW);assert.equal(list.statusCode,304);assert.equal(calls,4);
});
test('the cache TTL is measured after serialization and never extends past the edition expiry',async()=>{
 const real=reader(),base=await real.read(query),page={...base,expiresAt:iso(NOW+9500)};
 let ticks=0;const get=response();
 await handleNewsPage(request(),get,{read:async()=>page},()=>NOW+(ticks++===0?0:2200));
 assert.equal(get.statusCode,200);assert.equal(get.headers['Cache-Control'],'public, max-age=0, s-maxage=7, must-revalidate');
 const short=response();await handleNewsPage(request(),short,{read:async()=>({...base,expiresAt:iso(NOW+999)})},()=>NOW);
 assert.equal(short.statusCode,200);assert.equal(short.headers['Cache-Control'],'no-store');assert.equal(short.headers.ETag,undefined);
 const expired=response();let reads=0;await handleNewsPage(request(undefined,{'if-none-match':'*'}),expired,{read:async()=>{reads++;return page;}},()=>Date.parse(page.expiresAt));
 assert.equal(expired.statusCode,503);assert.equal(expired.headers['Cache-Control'],'no-store');assert.equal(expired.headers.ETag,undefined);assert.equal(reads,1);
 const elapsed=response();let clockCalls=0;await handleNewsPage(request(),elapsed,{read:async()=>page},()=>clockCalls++===0?NOW:Date.parse(page.expiresAt));
 assert.equal(elapsed.statusCode,410);assert.equal(elapsed.headers['Cache-Control'],'no-store');assert.equal(elapsed.headers.ETag,undefined);
});
test('a reader-selected neighborhood has no shared cache or conditional response',async()=>{
 const result=response();
 const url='/api/news-page?lang=ro&city=683506&cityConfirmed=1&geographicHome=3&sourceScope=all&neighborhood=Drumul+Taberei';
 await handleNewsPage(request(url,{'if-none-match':'*'}),result,reader(),()=>NOW);
 assert.equal(result.statusCode,200);assert.equal(JSON.parse(result.body).neighborhood,'Drumul Taberei');
 assert.equal(result.headers['Cache-Control'],'no-store');assert.equal(result.headers.ETag,undefined);
});
test('a valid signed continuation expiring at HTTP delivery returns the recovery signal for both stories and their originals',async()=>{
 const stories=reader(Array.from({length:24},(_,i)=>article(600+i))),grouped=reader(Array.from({length:7},(_,i)=>event(700+i)));
 const first=await stories.read(query),pageToken=first.nextCursor;
 const card=await grouped.read(query),sourcesToken=card.items[0].story.nextSourcesCursor;
 assert.ok(pageToken);assert.ok(sourcesToken);
 const page=await stories.read({...query,cursor:pageToken}),sources=await grouped.readSources(sourcesToken);
 for(const [url,method,value,broken] of [
  ['/api/news-page?lang=en&cursor='+pageToken,'read',page,{...page,articleTotal:0}],
  ['/api/news-page?sources='+sourcesToken,'readSources',sources,{...sources,sourceTotal:0}],
 ]){
  const atExpiry=()=>Date.parse(value.expiresAt);
  const expired=response();await handleNewsPage(request(url,{'if-none-match':'*'}),expired,{[method]:async()=>value},atExpiry);
  assert.equal(expired.statusCode,410);assert.deepEqual(JSON.parse(expired.body),{error:'NEWS_EDITION_EXPIRED'});
  assert.equal(expired.headers['Cache-Control'],'no-store');assert.equal(expired.headers['Retry-After'],undefined);
  assert.equal(expired.headers.ETag,undefined);
  const invalid=response();await handleNewsPage(request(url),invalid,{[method]:async()=>broken},atExpiry);
  assert.equal(invalid.statusCode,503);assert.deepEqual(JSON.parse(invalid.body),{error:'NEWS_CORPUS_UNAVAILABLE'});
 }
});
test('credential-bearing first pages, cursor pages and source-detail pages keep no-store and never emit304',async()=>{
 const real=reader(Array.from({length:25},(_,index)=>article(100+index))),first=await real.read(query);
 for(const headers of [{authorization:'Bearer controlled-fixture'},{cookie:'controlled=fixture'}]){
  const result=response();await handleNewsPage(request(undefined,{...headers,'if-none-match':'*'}),result,real,()=>NOW);
  assert.equal(result.statusCode,200);assert.equal(result.headers['Cache-Control'],'no-store');assert.equal(result.headers.ETag,undefined);
 }
 const next=response();await handleNewsPage(request('/api/news-page?lang=en&cursor='+first.nextCursor,{'if-none-match':'*'}),next,real,()=>NOW);
 assert.equal(next.statusCode,200);assert.equal(JSON.parse(next.body).items.length,5);assert.equal(next.headers['Cache-Control'],'no-store');assert.equal(next.headers.ETag,undefined);
 const grouped=reader(Array.from({length:7},(_,index)=>event(200+index))),main=await grouped.read(query),token=main.items[0].story.nextSourcesCursor;
 const sources=response();await handleNewsPage(request('/api/news-page?sources='+token,{'if-none-match':'*'}),sources,grouped,()=>NOW);
 assert.equal(sources.statusCode,200);assert.equal(sources.headers['Cache-Control'],'no-store');assert.equal(sources.headers.ETag,undefined);
 const value=JSON.parse(sources.body);assert.equal(value.offset,4);assert.equal(value.sources.length,3);assert.equal(value.sourceTotal,7);assert.equal(value.nextCursor,null);
 const head=response();await handleNewsPage(request('/api/news-page?sources='+token,{},'HEAD'),head,grouped,()=>NOW);
 assert.equal(head.statusCode,200);assert.equal(head.body,'');assert.equal(head.headers['Cache-Control'],'no-store');
});
test('strict query errors, unavailable or invalid pages, expired cursors and unsupported methods remain uncacheable',async()=>{
 const real=reader(Array.from({length:6},(_,index)=>event(300+index))),page=await real.read(query),token=page.items[0].story.nextSourcesCursor;
 let calls=0;const source={async read(){calls++;return page;},async readSources(){calls++;return real.readSources(token);}};
 for(const url of ['/api/news-page?sources='+token+'&lang=en','/api/news-page?sources='+token+'&sources='+token,
  '/api/news-page?sources='+token+'&url=https://example.org','/api/news-page?lang=en&_vercel_share=fixture']){
  const bad=response();await handleNewsPage(request(url,{'if-none-match':'*'}),bad,source,()=>NOW);assert.equal(bad.statusCode,400);assert.equal(bad.headers['Cache-Control'],'no-store');
 }
 assert.equal(calls,0);
 const post=response();await handleNewsPage(request(undefined,{},'POST'),post,source,()=>NOW);
 assert.equal(post.statusCode,405);assert.equal(post.headers.Allow,'GET, HEAD');assert.equal(calls,0);
 for(const failed of [null,{read:async()=>({...page,articleTotal:0})},{read:async()=>{throw Error('Unavailable');}}]){
  const bad=response();await handleNewsPage(request(undefined,{'if-none-match':'*'}),bad,failed,()=>NOW);
  assert.equal(bad.statusCode,503);assert.equal(bad.headers['Cache-Control'],'no-store');assert.equal(bad.headers['Retry-After'],'30');assert.equal(bad.headers.ETag,undefined);
 }
 const expired=response();await handleNewsPage(request('/api/news-page?sources='+token),expired,{readSources:async()=>{throw new NewsPageError('NEWS_EDITION_EXPIRED');}},()=>NOW);
 assert.equal(expired.statusCode,410);assert.equal(expired.headers['Cache-Control'],'no-store');assert.equal(expired.headers.ETag,undefined);
});

test('a matching publisher edition beyond the preview is visible without losing the ranked original or its signed continuation',async()=>{
 const cards=Array.from({length:7},(_,i)=>event(500+i,{language:i===6?'fr':'en',published:NOW-10000-i*60000}));
 const withoutFrench=await reader(cards).read({...query,language:'fr',sourceScope:'all'});
 assert.equal(withoutFrench.items[0].story.nativeReading,null,'the French publisher URL alone does not authenticate the English fixture headline');
 const published={...cards[6],title:'Les négociateurs de la COP31 examinent le nouveau projet d’accord sur le climat.'};
 cards[6]={...published,contentHash:hash(cardContent(published))};
 const reports=reader(cards);
 const english=await reports.read({...query,sourceScope:'all'});
 const french=await reports.read({...query,language:'fr',sourceScope:'all'});
 const sourceId=cards[6].id,baseline=english.items[0],shown=french.items[0];
 assert.equal(french.total,1);
 assert.equal(shown.card.id,baseline.card.id);
 assert.equal(shown.story.key,baseline.story.key);
 assert.deepEqual(shown.nf,baseline.nf);
 assert.equal(baseline.story.related.some(source=>source.card.id===sourceId),false);
 assert.equal(shown.story.related.some(source=>source.card.id===sourceId),true);
 const reading=eventReadingOriginal(shown,'fr',null);
 assert.equal(reading.card.id,sourceId);assert.equal(reading.card.title,cards[6].title);
 assert.equal(confirmedReadingFields(shown,reading,'fr'),'title','the exact French headline is available without claiming a missing excerpt');
 assert.equal(confirmedReadingFields(shown,reading,'en'),null);
 assert.equal(shown.story.related.length,baseline.story.related.length);
 const proof=[shown.card,...shown.story.related.map(source=>source.card)];
 assert.ok(proof.some(card=>card.id===shown.nf.sourceId));
 const tail=await reports.readSources(shown.story.nextSourcesCursor);
 assert.equal(tail.offset,proof.length);
 const ids=[...proof.map(card=>card.id),...tail.sources.map(source=>source.card.id)];
 assert.deepEqual(ids.slice().sort(),cards.map(card=>card.id).sort());
 assert.equal(tail.nextCursor,null);
});


test('edition field opt-in is strict and transports the same signed page with representation-specific conditional responses',async()=>{
 const cards=Array.from({length:7},(_,i)=>event(700+i,{language:i===6?'fr':'en',published:NOW-10000-i*60000}));
 const french={...cards[6],title:'Les négociateurs de la COP31 examinent le nouveau projet d’accord sur le climat.'};
 cards[6]={...french,contentHash:hash(cardContent(french))};cards.push(article(708,{language:'fr'}));
 const source=reader(cards),base='/api/news-page?lang=fr&category=all&sourceScope=all',opt=base+'&readingFields=1';
 assert.deepEqual(parseNewsPageRequest(base),parseNewsPageRequest(opt),'presentation is not an editorial ranking input');
 const fetch=async(url,headers={})=>{const result=response();await handleNewsPage(request(url,headers),result,source,()=>NOW);return result;};
 const [old,current]=await Promise.all([fetch(base),fetch(opt)]);
 assert.equal(old.statusCode,200);assert.equal(current.statusCode,200);
 const legacy=JSON.parse(old.body),extended=JSON.parse(current.body),group=extended.items.find(i=>i.story),legacyGroup=legacy.items.find(i=>i.story);
 assert.deepEqual(legacy.items.map(i=>i.key),extended.items.map(i=>i.key));
 assert.equal('nativeReading' in legacy.items.find(i=>!i.story),false);
 assert.equal('nativeReading' in extended.items.find(i=>!i.story),true);
 assert.equal(legacyGroup.story.nativeReading,null);assert.equal(group.story.nativeReading.field,'title');
 assert.equal('citationKeys' in legacyGroup.story,false);assert.equal(group.story.nextSourcesCursor,legacyGroup.story.nextSourcesCursor);
 assert.notEqual(old.headers.ETag,current.headers.ETag);
 assert.equal((await fetch(opt,{'if-none-match':old.headers.ETag})).statusCode,200);
 assert.equal((await fetch(base,{'if-none-match':current.headers.ETag})).statusCode,200);
 assert.equal((await fetch(opt,{'if-none-match':current.headers.ETag})).statusCode,304);
 for(const bad of [base+'&readingFields=0',base+'&readingFields=',opt+'&readingFields=1','/api/news-page?view=readings&lang=fr&readingFields=1',
   '/api/news-page?sources='+group.story.nextSourcesCursor+'&readingFields=1']){
  const result=await fetch(bad);assert.equal(result.statusCode,400);assert.equal(result.headers['Cache-Control'],'no-store');
 }
});

test('modern news delivery independently confirms original Swahili wording even when the compact detector has no model',async()=>{
 const title='Kwa mujibu wa serikali ya Uingereza, majukwaa yanayohusika yatalazimika kuthibitisha umri wa watumiaji na kuwazuia walio chini ya miaka 16 kuyatumia.';
 const card={...article(910),title};card.contentHash=hash(cardContent(card));
 const source=reader([card]),raw=await source.read({...query,language:'sw',sourceScope:'all'}),before=JSON.stringify(raw);
 assert.equal(raw.items.length,1);assert.equal(raw.items[0].nativeReading,null);
 const result=response();
 await handleNewsPage(request('/api/news-page?lang=sw&sourceScope=all&readingFields=1'),result,source,()=>NOW);
 assert.equal(result.statusCode,200,result.body);
 const page=JSON.parse(result.body),item=page.items[0];
 assert.equal(confirmedReadingFields(item,item,'sw'),'title');
 assert.deepEqual(item.card,raw.items[0].card);
 assert.equal(item.nativeReading.revision,card.contentHash);
 assert.equal(item.nativeReading.sourceId,card.id);
 assert.equal(confirmedReadingFields(item,item,'id'),null);
 assert.equal(JSON.stringify(raw),before);
 assert.equal(page.total,raw.total);assert.equal(page.nextCursor,raw.nextCursor);
 assert.equal(validNewsPage(page,NOW),true);
 assert.ok(Buffer.byteLength(result.body)<=NEWS_MAX_RESPONSE_BYTES);
});
test('prepared original proof preserves signed source continuation and never joins unrelated fields',async()=>{
 const cards=Array.from({length:7},(_,i)=>event(940+i,{published:NOW-10000-i*60000}));
 const source=reader(cards),raw=await source.read({...query,sourceScope:'all'}),before=JSON.stringify(raw);
 const one=await withPreparedNativeReadings(raw),two=await withPreparedNativeReadings(raw);
 const clean=page=>({...page,items:page.items.map(({nativeReading,story,...item})=>story?{...item,story:Object.fromEntries(Object.entries(story).filter(([key])=>key!=='nativeReading'))}:item)});
 assert.deepEqual(clean(one),clean(raw));assert.deepEqual(one,two);assert.equal(JSON.stringify(raw),before);
 const item=one.items[0];assert.ok(item.story?.nextSourcesCursor);assert.equal(item.story.nextSourcesCursor,raw.items[0].story.nextSourcesCursor);
 const tail=await source.readSources(item.story.nextSourcesCursor),ids=[item.card.id,...item.story.related.map(entry=>entry.card.id),...tail.sources.map(entry=>entry.card.id)];
 assert.equal(ids.length,new Set(ids).size);assert.deepEqual(ids.slice().sort(),cards.map(card=>card.id).sort());
});
test('exact original language evidence is isolated by field bytes and target, not an earlier mutable source object',async()=>{
 const title='The city council approved a new public transport plan after a lengthy debate on Tuesday.';
 const summary='Local residents will receive additional public transport services under the new investment programme.';
 const item={kind:'global',card:{...article(999),title,summary}};
 assert.deepEqual(await prepareNativeOriginalFields(item,'en'),['title','summary']);
 assert.deepEqual(await prepareNativeOriginalFields(item,'ro'),[]);
 item.card.summary=title;assert.deepEqual(await prepareNativeOriginalFields(item,'en'),['title']);
 item.card.title='Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.';
 item.card.summary='Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.';
 assert.deepEqual(await prepareNativeOriginalFields(item,'ro'),['title','summary']);
 assert.deepEqual(await prepareNativeOriginalFields(item,'en'),[]);
});
