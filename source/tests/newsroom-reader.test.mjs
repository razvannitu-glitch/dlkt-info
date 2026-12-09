import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {fetchNewsroomReadings} from '../.build/src/iceo/news-continuation.js';
import {parseNewsroomReadings} from '../.build/src/iceo/newsroom-readings.js';
import {NewsroomEditionReadings,prepareReviewedEventBriefs,reviewedEventBrief,reviewedEvidenceDigest} from '../.build/src/iceo/reviewed-event-briefs.js';
import {reviewedBriefForCurrentSources} from '../.build/src/iceo/news-story-browser.js';
import {CITY_NEWS_FEEDS,NEWS_WINDOW_MS,localNewsArticleExpiry} from '../.build/src/local/news-policy.js';

const fixture=JSON.parse(readFileSync(new URL('./fixtures/reviewed-singleton-originals.json',import.meta.url),'utf8'));
const now=Date.parse(fixture.asOf);
const edition={language:'ro',epoch:'1',revision:1,generatedAt:fixture.asOf,startedAt:fixture.asOf,expiresAt:new Date(now+60000).toISOString()};
const batch=(locale,rows)=>({version:1,locale,rows});
async function editorialRow(item,locale,changes={}){
 const sources=[item,...(item.story?.related??[])];
 return {key:item.story?.key??item.key,url:item.card.sourceUrl,revision:locale+'-'+'1'.repeat(24),evidenceSha256:await reviewedEvidenceDigest(sources),
  title:'Titlul revizuit al articolului',summary:'Detalii suplimentare despre eveniment din sursa verificata.',
  evidence:sources.map(source=>({url:source.card.sourceUrl,note:'Articolul original.'})),...changes};
}
function stream(items){
 const requests=[];
 const reader=new NewsroomEditionReadings((locale,signal)=>new Promise((resolve,reject)=>{requests.push({locale,signal,resolve,reject});}),()=>{version++;});
 let version=0;
 const until=async (page,cards=items)=>{
  for(let turn=0;turn<100;turn++){
   const state=reader.sync(page,cards);
   if(state!=='pending')return state;
   await delay(1);
  }
  assert.fail('reader did not settle');
 };
 return {reader,requests,until,version:()=>version};
}

test('the reader fetches only the selected public catalog and rejects wrong locale, oversize and failed snapshots',async()=>{
 const signal=new AbortController().signal;
 const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
 const empty=batch('ro',[]);
 assert.deepEqual(await fetchNewsroomReadings('ro',signal,async(url,options)=>{
  assert.equal(url,'/api/news-page?view=readings&lang=ro');assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  assert.equal(options.signal,signal);return json(empty);
 }),empty);
 for(const response of [json(batch('fr',[])),json(empty,503),json(empty,200,{'content-length':'2000000'}),json({...empty,rows:[{}]})]){
  await assert.rejects(fetchNewsroomReadings('ro',signal,async()=>response));
 }
});

test('a late catalog updates already visible originals and later pages without refetching or changing source selection',async()=>{
 const items=structuredClone(fixture.items),before=JSON.stringify(items);
 const rows=await Promise.all(items.map(item=>editorialRow(item,'ro')));
 const catalog=parseNewsroomReadings(batch('ro',rows),'ro');assert.ok(catalog);
 const {reader,requests,until,version}=stream(items);
 assert.equal(reader.sync(edition,[items[0]]),'pending');
 assert.equal(reader.sync({...edition},[items[0]]),'pending');
 assert.equal(requests.length,1);assert.equal(reader.reading(items[0],'ro',now),null);
 requests[0].resolve(catalog);
 assert.equal(await until(edition,[items[0]]),'ready');assert.ok(version()>0);
 const brief=reader.reading(items[0],'ro',now);
 assert.equal(brief.title,rows[0].title);assert.equal(brief.summary,rows[0].summary);assert.match(brief.credit,/B365/u);
 assert.equal(reader.reading(items[1],'ro',now),null);
 assert.equal(await until({...edition,nextCursor:'later'},items),'ready');
 assert.equal(requests.length,1);assert.equal(reader.reading(items[1],'ro',now).title,rows[1].title);
 assert.equal(reader.reading(items[0],'ro',now+86400000),null);
 const receipt={item:items[0],edition};assert.deepEqual(reviewedBriefForCurrentSources(items[0],edition,receipt,'ro',now,reader.reading),brief);
 assert.equal(reviewedBriefForCurrentSources(items[0],edition,receipt,'fr',now,reader.reading),null);
 assert.equal(JSON.stringify(items),before);
 const qaItems=structuredClone(items);await prepareReviewedEventBriefs(qaItems,'ro',0,catalog);
 assert.deepEqual(reviewedEventBrief(qaItems[0],'ro',now),brief);
 reader.reset();
});

test('cursor expiry preserves only the same displayed revision while its original evidence is valid',async()=>{
 const [item]=structuredClone(fixture.items),items=[item],row=await editorialRow(item,'ro');
 const {reader,requests,until}=stream(items);
 reader.sync(edition,items);requests[0].resolve(batch('ro',[row]));await until(edition);
 const receipt={item,edition},afterExpiry=Date.parse(edition.expiresAt)+1;
 const project=(revision,time=afterExpiry)=>reviewedBriefForCurrentSources(item,edition,receipt,'ro',time,reader.reading,revision);
 assert.equal(project(undefined),null);
 assert.equal(project('different-review'),null);
 assert.equal(project(row.revision).title,row.title);
 assert.equal(project(row.revision,afterExpiry+86400000),null,'the article evidence itself still expires');
 const renewed={...edition,revision:2};
 reader.sync(renewed,items);requests[1].resolve(batch('ro',[]));await until(renewed);
 assert.equal(project(row.revision),null,'withdrawal cannot revive the retained review');
});

test('a language or edition switch cancels old requests, and a withdrawal or outage leaves the original accessible',async()=>{
 const [item]=structuredClone(fixture.items),items=[item],{reader,requests,until}=stream(items);
 const ro=await editorialRow(item,'ro'),en=await editorialRow(item,'en');
 const english={...edition,language:'en'},renewed={...english,revision:2};
 reader.sync(edition,items);reader.sync(english,items);
 assert.equal(requests[0].signal.aborted,true);
 requests[1].resolve(batch('en',[en]));assert.equal(await until(english),'ready');
 requests[0].resolve(batch('ro',[ro]));await delay(0);
 assert.equal(reader.reading(item,'ro',now),null);assert.equal(reader.reading(item,'en',now).revision,en.revision);
 reader.sync(renewed,items);assert.equal(reader.reading(item,'en',now),null);
 requests[2].resolve(batch('en',[]));assert.equal(await until(renewed),'ready');assert.equal(reader.reading(item,'en',now),null);
 const newer={...english,revision:3};reader.sync(newer,items);requests[3].reject(Error('outage'));
 assert.equal(await until(newer),'unavailable');assert.equal(reader.reading(item,'en',now),null);
 assert.equal(item.card.sourceUrl,fixture.items[0].card.sourceUrl);
 reader.reset();
});

test('dynamic evidence binds complete event membership and current original wording independently of display order',async()=>{
 const [first,other]=structuredClone(fixture.items);
 const group={...first,story:{key:'story:'+'a'.repeat(64),basis:'shared-event',related:[other],sourceTotal:2,nextSourcesCursor:null}};
 const updated=structuredClone(first);updated.card.news.summary+=' Corectie.';
 const row=await editorialRow(group,'ro',{url:other.card.sourceUrl}),single=await editorialRow(first,'ro');
 const catalog=parseNewsroomReadings(batch('ro',[row,single]),'ro');assert.ok(catalog);
 const reordered={...other,story:{...group.story,related:[first]}};
 const partial={...group,story:{...group.story,sourceTotal:3,nextSourcesCursor:'next'}};
 const different={...group,story:{...group.story,related:[updated]}};
 const loose={...group,story:{...group.story,basis:'matching-headlines'}};
 const items=[group,reordered,partial,different,loose,first,updated];
 await prepareReviewedEventBriefs(items,'ro',0,catalog);
 assert.equal(reviewedEventBrief(group,'ro',now).title,row.title);
 assert.deepEqual(reviewedEventBrief(reordered,'ro',now),reviewedEventBrief(group,'ro',now));
 for(const item of [partial,different,loose,updated])assert.equal(reviewedEventBrief(item,'ro',now),null);
 assert.equal(reviewedBriefForCurrentSources(first,edition,{item:updated,edition},'ro',now),null);
 const missingEvidence={...row,evidence:[{url:row.url,note:'One source only.'}]};
 await prepareReviewedEventBriefs([group],'ro',0,batch('ro',[missingEvidence]));
 assert.equal(reviewedEventBrief(group,'ro',now),null);
});

test('a successful French catalog retracts bundled copy, including after an outage or a return to French',async()=>{
 const items=structuredClone(fixture.items),item=items[0];
 await prepareReviewedEventBriefs(items,'fr');
 assert.ok(reviewedEventBrief(item,'fr',now),'fixture has a pre-migration bundled French reading');
 const {reader,requests,until}=stream(items),fr={...edition,language:'fr'};
 reader.sync(fr,items);requests[0].reject(Error('offline on first visit'));
 assert.equal(await until(fr),'unavailable');assert.equal(reader.reading(item,'fr',now),null);
 const published={...fr,revision:2},row=await editorialRow(item,'fr');reader.sync(published,items);
 requests[1].resolve(batch('fr',[row]));await until(published);assert.equal(reader.reading(item,'fr',now).revision,row.revision);
 const next={...fr,revision:3};reader.sync(next,items);requests[2].resolve(batch('fr',[]));
 assert.equal(await until(next),'ready');assert.equal(reader.reading(item,'fr',now),null);
 const en={...edition,language:'en'};reader.sync(en,items);requests[3].resolve(batch('en',[]));await until(en);
 reader.reset();reader.sync(fr,items);requests[4].reject(Error('temporary outage after withdrawal'));
 assert.equal(await until(fr),'unavailable');assert.equal(reader.reading(item,'fr',now),null);
 await prepareReviewedEventBriefs(items,'fr',300,batch('fr',[]));assert.equal(reviewedEventBrief(item,'fr',now),null);
 await prepareReviewedEventBriefs(items,'fr');assert.ok(reviewedEventBrief(item,'fr',now));
 await prepareReviewedEventBriefs(items,'fr',300,null);assert.equal(reviewedEventBrief(item,'fr',now),null);
 const mismatch=await editorialRow(item,'fr',{evidenceSha256:'f'.repeat(64)});
 await prepareReviewedEventBriefs(items,'fr',300,batch('fr',[mismatch]));assert.equal(reviewedEventBrief(item,'fr',now),null);
 reader.reset();
});

test('retained local readings expire at the earliest source, publication-window or rights boundary',async()=>{
 const seed=fixture.items.find(item=>item.kind==='local');assert.ok(seed);
 for(const feed of CITY_NEWS_FEEDS){
  const cutoff=Date.parse(feed.rightsReviewBy+'T00:00:00.000Z')+86400000;
  const cases=[
   {name:'rights review',published:cutoff-60000,validUntil:cutoff+120000,expected:cutoff},
   {name:'publication window',published:cutoff-NEWS_WINDOW_MS-600000,validUntil:cutoff-300000,expected:cutoff-599999},
   {name:'source check',published:cutoff-600000,validUntil:cutoff-300000,expected:cutoff-300000},
  ];
  for(const entry of cases){
   const item=structuredClone(seed),article=item.card.news;
   article.sourceId=feed.id;article.publisher=feed.publisher;
   article.publishedAt=new Date(entry.published).toISOString();
   article.checkedAt=new Date(entry.validUntil-300000).toISOString();
   article.validUntil=new Date(entry.validUntil).toISOString();
   item.card.publisher=feed.publisher;item.card.checkedAt=article.checkedAt;item.card.validTo=article.validUntil;
   const sourceUrl=feed.id==='bucharest-b365'?'https://b365.ro/test-expirare-123456/':'https://buletin.de/bucuresti/test-expirare-editoriala/';
   item.card.sourceUrl=article.url=sourceUrl;
   const id='local-news:'+feed.cityId+':'+feed.id+':'+'7'.repeat(24);
   item.card.id=article.id=id;item.key='local:'+id;
   assert.equal(localNewsArticleExpiry(article),entry.expected,entry.name);
   const row=await editorialRow(item,'ro'),catalog=batch('ro',[row]);
   await prepareReviewedEventBriefs([item],'ro',0,catalog);
   const receipt={...edition,generatedAt:new Date(entry.expected-1000).toISOString(),expiresAt:new Date(entry.expected-500).toISOString()};
   const read=time=>reviewedBriefForCurrentSources(item,receipt,{item,edition:receipt},'ro',time,reviewedEventBrief,row.revision);
   assert.equal(read(entry.expected-1)?.title,row.title,entry.name+' before expiry');
   assert.equal(read(entry.expected),null,entry.name+' at expiry');
   assert.equal(read(entry.expected+1),null,entry.name+' after expiry');
  }
 }
 assert.equal(localNewsArticleExpiry({...seed.card.news,sourceId:'unknown-fixture'}),0);
});
