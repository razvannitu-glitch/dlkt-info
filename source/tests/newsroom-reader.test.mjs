import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {handleNewsPage} from '../.build/api/news-page.js';
import {setTimeout as delay} from 'node:timers/promises';
import {fetchNewsroomReadings} from '../.build/src/iceo/news-continuation.js';
import {parseNewsroomReadings,newsroomRevisionPayload} from '../.build/src/iceo/newsroom-readings.js';
import {NewsroomEditionReadings,prepareReviewedEventBriefs,reviewedEventBrief,reviewedEvidenceDigest} from '../.build/src/iceo/reviewed-event-briefs.js';
import {reviewedBriefForCurrentSources} from '../.build/src/iceo/news-story-browser.js';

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
async function settleLocale(reader,page,items,locale){
 for(let turn=0;turn<100;turn++){
  const state=reader.sync(page,items,locale);if(state!=='pending')return state;
  await delay(1);
 }
 assert.fail('selected-locale catalog did not settle');
}

test('selected-locale readings change over the same source edition and restore its attached original-locale receipt',async t=>{
 const original=structuredClone(fixture.items[0]),ro=await editorialRow(original,'ro');
 ro.revision='ro-'+createHash('sha256').update(newsroomRevisionPayload(ro)).digest('hex').slice(0,24);
 const item={...original,editorialReading:{locale:'ro',row:ro}},items=[item],page={...edition,items};
 const immutable=JSON.stringify(page),requests=[];
 const en=await editorialRow(original,'en',{title:'The verified event has an English headline',summary:'The independently reviewed source confirms the additional information about this event.'});
 const reader=new NewsroomEditionReadings(async(locale,signal)=>{requests.push({locale,signal});return batch(locale,[en]);},()=>{});
 t.after(()=>reader.reset());
 assert.equal(await settleLocale(reader,page,items,'ro'),'ready');
 assert.equal(reader.reading(item,'ro',now)?.revision,ro.revision);assert.equal(requests.length,0);
 assert.equal(await settleLocale(reader,page,items,'en'),'ready');
 assert.equal(requests.length,1);assert.equal(requests[0].locale,'en');
 assert.equal(reader.reading(item,'en',now)?.title,en.title);assert.equal(reader.reading(item,'en',now)?.summary,en.summary);
 assert.equal(reader.reading(item,'ro',now),null,'the old-locale receipt is never relabeled as the selected language');
 assert.equal(await settleLocale(reader,page,items,'ro'),'ready');
 assert.equal(reader.reading(item,'ro',now)?.revision,ro.revision);assert.equal(reader.reading(item,'en',now),null);
 assert.equal(requests.length,1);assert.equal(JSON.stringify(page),immutable);
});

test('presentation-locale changes fence late catalogs and reject a catalog for the previous locale without changing the source page',async t=>{
 const item={...structuredClone(fixture.items[0]),editorialReading:null},items=[item],page={...edition,items},requests=[];
 const immutable=JSON.stringify(page),en=await editorialRow(item,'en');
 const reader=new NewsroomEditionReadings((locale,signal)=>new Promise(resolve=>requests.push({locale,signal,resolve})),()=>{});
 t.after(()=>reader.reset());
 assert.equal(reader.sync(page,items,'en'),'pending');assert.equal(requests.length,1);
 assert.equal(reader.sync(page,items,'fr'),'pending');assert.equal(requests.length,2);
 assert.equal(requests[0].signal.aborted,true);assert.equal(requests[1].locale,'fr');
 requests[0].resolve(batch('en',[en]));requests[1].resolve(batch('en',[en]));
 assert.equal(await settleLocale(reader,page,items,'fr'),'unavailable');
 assert.equal(reader.reading(item,'en',now),null);assert.equal(reader.reading(item,'fr',now),null);
 assert.equal(await settleLocale(reader,page,items,'ro'),'ready');assert.equal(requests.length,2);
 assert.equal(JSON.stringify(page),immutable);
});

test('the reader fetches only the selected public catalog and rejects wrong locale, oversize and failed snapshots',async()=>{
 const signal=new AbortController().signal;
 const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
 const empty=batch('ro',[]);
 assert.deepEqual(await fetchNewsroomReadings('ro',signal,async(url,options)=>{
  assert.equal(url,'/api/news-page?view=readings&lang=ro&prepared=1');assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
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

test('P0 page evidence deadlines do not reload the same immutable editorial edition',async t=>{
 const items=structuredClone(fixture.items),rows=await Promise.all(items.map(item=>editorialRow(item,'ro')));
 const {reader,requests,until}=stream(items);t.after(()=>reader.reset());
 const first={...edition,editionExpiresAt:new Date(now+300000).toISOString()};
 const next={...first,expiresAt:new Date(now+120000).toISOString(),nextCursor:'later'};
 assert.equal(reader.sync(first,[items[0]]),'pending');
 requests[0].resolve(batch('ro',rows));assert.equal(await until(first,[items[0]]),'ready');
 const previous=reader.reading(items[0],'ro',now);assert.ok(previous);
 assert.equal(reader.sync(next,[items[0]]),'ready','a page deadline is not a new editorial edition');
 assert.equal(requests.length,1);assert.deepEqual(reader.reading(items[0],'ro',now),previous);
 assert.equal(await until(next,items),'ready');
 assert.equal(requests.length,1);assert.equal(reader.reading(items[1],'ro',now).title,rows[1].title);
 const renewal={...next,startedAt:new Date(now+1000).toISOString()};
 assert.equal(reader.sync(renewal,items),'pending');
 assert.equal(requests.length,2,'a genuine order renewal still rechecks the catalog');
 requests[1].resolve(batch('ro',[]));assert.equal(await until(renewal),'ready');
 assert.equal(reader.reading(items[0],'ro',now),null,'withdrawn copy does not survive renewal');
});

test('P0 an uncooperative catalog loader cannot indefinitely suspend rendering',async t=>{
 const [item]=structuredClone(fixture.items),row=await editorialRow(item,'ro');
 let resolve,signal,changes=0;
 const reader=new NewsroomEditionReadings((_locale,s)=>{signal=s;return new Promise(done=>{resolve=done;});},()=>{changes++;},10);
 t.after(()=>reader.reset());
 assert.equal(reader.sync(edition,[item]),'pending');
 await delay(50);
 assert.equal(reader.sync(edition,[item]),'unavailable');
 assert.equal(signal.aborted,true);assert.equal(changes,1);
 resolve(batch('ro',[row]));await delay(5);
 assert.equal(reader.reading(item,'ro',now),null,'a late response cannot silently revive an expired load');
 assert.equal(reader.sync(edition,[item]),'unavailable');assert.equal(changes,1);
});

test('P0 one hung digest cannot suspend the feed or publish a late verification',async t=>{
 const [item]=structuredClone(fixture.items),row=await editorialRow(item,'ro');
 let complete;
 t.mock.method(globalThis.crypto.subtle,'digest',()=>new Promise(resolve=>{complete=resolve;}));
 const reader=new NewsroomEditionReadings(async()=>batch('ro',[row]),()=>{},20);
 t.after(()=>reader.reset());
 assert.equal(reader.sync(edition,[item]),'pending');
 await delay(60);
 assert.equal(reader.sync(edition,[item]),'ready');
 assert.equal(reader.reading(item,'ro',now),null);
 assert.equal(typeof complete,'function');
 complete(Uint8Array.from(Buffer.from(row.evidenceSha256,'hex')).buffer);
 await delay(5);
 assert.equal(reader.reading(item,'ro',now),null);
});

test('actual prepared API and reader deliver a confirmed Romanian brief bound to its unchanged local original',async()=>{
 const items=structuredClone(fixture.items),before=JSON.stringify(items),requests=[];
 const correct=await editorialRow(items[0],'ro',{
  title:'Primarul Sectorului 1 răspunde întrebărilor cetățenilor despre parcările din zonă',
  summary:'George Cristian Tuță a lansat o serie de discuții cu locuitorii despre problemele parcărilor și modalitățile de plată.'});
 const wrong=await editorialRow(items[1],'ro',{
  title:'An astronomical event will take place on the evening before Christmas',
  summary:'The phenomenon will also be visible from Romania according to the original publication.'});
 const rows=[correct,wrong].map(row=>({...row,revision:'ro-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24)}));
 const upstream=async(url,options)=>{
  requests.push(url);assert.equal(options.credentials,'omit');
  return new Response(JSON.stringify(batch('ro',rows)),{headers:{'content-type':'application/json'}});
 };
 const fetcher=async(url,options)=>{
  assert.equal(url,'/api/news-page?view=readings&lang=ro&prepared=1');
  const response={headers:{},setHeader(key,value){this.headers[key]=value;},end(body){this.body=body;}};
  await handleNewsPage({url,method:options.method,headers:{}},response,null,()=>now,upstream);
  assert.equal(response.statusCode,200);assert.equal(response.headers['X-DLKT-Catalog-Rows'],'2');assert.equal(response.headers['X-DLKT-Prepared-Rows'],'1');
  return new Response(response.body,{status:response.statusCode,headers:response.headers});
 };
 const reader=new NewsroomEditionReadings((locale,signal)=>fetchNewsroomReadings(locale,signal,fetcher),()=>{});
 assert.equal(reader.sync(edition,items),'pending');
 for(let turn=0;turn<100&&reader.sync(edition,items)==='pending';turn++)await delay(1);
 assert.equal(reader.sync(edition,items),'ready');
 assert.equal(reader.reading(items[0],'ro',now)?.title,correct.title);
 assert.equal(reader.reading(items[0],'ro',now)?.summary,correct.summary);
 assert.equal(reader.reading(items[1],'ro',now),null);
 assert.equal(reader.reading(items[0],'en',now),null);
 assert.equal(JSON.stringify(items),before);assert.equal(requests.length,1);
 // A different original at the same item key must not inherit the prepared row.
 const changed=structuredClone(items[0]);changed.card.title+=' actualizat';changed.card.news.title=changed.card.title;
 const replacement=[changed,items[1]];
 for(let turn=0;turn<100&&reader.sync(edition,replacement)==='pending';turn++)await delay(1);
 assert.equal(reader.reading(changed,'ro',now),null);assert.equal(requests.length,1);
});


test('P0 a transient prepared-catalogue outage recovers in the same edition without replacing originals or restarting the feed',async t=>{
 const items=structuredClone(fixture.items),before=JSON.stringify(items),row=await editorialRow(items[0],'ro');
 const active={...edition,editionExpiresAt:new Date(Date.now()+60_000).toISOString()};
 const requests=[];
 const reader=new NewsroomEditionReadings((locale,signal)=>new Promise((resolve,reject)=>requests.push({locale,signal,resolve,reject})),()=>{},1000,10);
 t.after(()=>reader.reset());
 assert.equal(reader.sync(active,items),'pending');
 requests[0].reject(Error('temporary catalogue outage'));
 await delay(0);
 assert.equal(reader.sync(active,items),'unavailable');
 assert.equal(reader.reading(items[0],'ro',now),null);
 for(let turn=0;turn<100&&requests.length<2;turn++)await delay(2);
 assert.equal(requests.length,2);
 assert.equal(requests[0].signal.aborted,true);
 assert.equal(requests[1].signal.aborted,false);
 assert.equal(requests[1].locale,'ro');
 assert.equal(reader.sync({...active,nextCursor:'later'},items),'unavailable','recovery does not suspend the visible original feed');
 requests[1].resolve(batch('ro',[row]));
 for(let turn=0;turn<100&&!reader.reading(items[0],'ro',now);turn++)await delay(2);
 assert.equal(reader.sync(active,items),'ready');
 assert.equal(reader.reading(items[0],'ro',now)?.title,row.title);
 assert.equal(reader.reading(items[0],'ro',now)?.summary,row.summary);
 assert.equal(reader.reading(items[0],'en',now),null);
 assert.equal(reader.reading(items[1],'ro',now),null);
 assert.equal(JSON.stringify(items),before);
 assert.equal(requests.length,2);
});

test('P0 prepared-catalogue recovery is single-use, cancels on locale change and never installs a late old result',async t=>{
 const items=structuredClone(fixture.items),ro=await editorialRow(items[0],'ro'),en=await editorialRow(items[0],'en');
 const active={...edition,editionExpiresAt:new Date(Date.now()+60_000).toISOString()};
 const requests=[];
 const reader=new NewsroomEditionReadings((locale,signal)=>new Promise((resolve,reject)=>requests.push({locale,signal,resolve,reject})),()=>{},1000,10);
 t.after(()=>reader.reset());
 const waitFor=async n=>{for(let turn=0;turn<100&&requests.length<n;turn++)await delay(2);assert.equal(requests.length,n);};
 reader.sync(active,items);requests[0].reject(Error('temporary failure'));await waitFor(2);
 const english={...active,language:'en'};
 reader.sync(english,items);await waitFor(3);
 assert.equal(requests[1].signal.aborted,true);
 requests[1].resolve(batch('ro',[ro]));
 requests[2].reject(Error('first failure'));await waitFor(4);
 requests[3].reject(Error('second failure'));await delay(35);
 assert.equal(reader.sync(english,items),'unavailable');
 assert.equal(requests.length,4,'a failed recovery must not create an unbounded retry loop');
 assert.equal(reader.reading(items[0],'ro',now),null);
 assert.equal(reader.reading(items[0],'en',now),null);
 const renewed={...english,revision:2};
 reader.sync(renewed,items);await waitFor(5);
 requests[4].resolve(batch('en',[en]));
 for(let turn=0;turn<100&&!reader.reading(items[0],'en',now);turn++)await delay(2);
 assert.equal(reader.reading(items[0],'en',now)?.revision,en.revision);
 await delay(35);assert.equal(requests.length,5,'successful response must not trigger retry');
});

test('P0 catalogue recovery is fenced by edition lease and reset',async t=>{
 const items=structuredClone(fixture.items),requests=[];
 const reader=new NewsroomEditionReadings((locale,signal)=>new Promise((resolve,reject)=>requests.push({locale,signal,resolve,reject})),()=>{},100,20);
 t.after(()=>reader.reset());
 const expiring={...edition,editionExpiresAt:new Date(Date.now()+50).toISOString()};
 reader.sync(expiring,items);requests[0].reject(Error('outage'));await delay(30);
 assert.equal(reader.sync(expiring,items),'unavailable');assert.equal(requests.length,1);
 const active={...edition,revision:2,editionExpiresAt:new Date(Date.now()+60_000).toISOString()};
 reader.sync(active,items);requests[1].reject(Error('outage'));await delay(0);
 reader.reset();await delay(35);assert.equal(requests.length,2,'reset clears the scheduled recovery');
 reader.sync(active,items);requests[2].resolve(batch('ro',[]));await delay(35);
 assert.equal(reader.sync(active,items),'ready');assert.equal(requests.length,3,'authoritative empty catalogue is not an outage');
});

test('a later public observation can retain an identical verified global singleton, never a corrected or withdrawn one',async t=>{
 const item=structuredClone(fixture.items.find(i=>i.kind==='global')),items=[item],row=await editorialRow(item,'ro');
 const cutoff=Date.parse(item.card.observedAt)+3600000,observed=cutoff-20000;
 const active={...edition,editionExpiresAt:new Date(cutoff+3600000).toISOString()};
 const {reader,requests,until}=stream(items);t.after(()=>reader.reset());
 reader.sync(active,items);requests[0].resolve(batch('ro',[row]));await until(active);
 const fresh={...item.card,observedAt:new Date(observed).toISOString()};
 for(const delta of [{title:'Corrected title'},{sourceState:'stale'},{observedAt:new Date(observed+1).toISOString()},
  {sourceUrl:'https://example.org/'},{id:'a'.repeat(24)},{attribution:'Different author'}]){
  assert.equal(reader.renewGlobalEvidence(item,{...fresh,...delta},observed),false);
 }
 assert.equal(reader.reading(item,'ro',cutoff),null);
 assert.equal(reader.renewGlobalEvidence(item,fresh,observed),true);
 assert.equal(reader.renewGlobalEvidence(item,fresh,observed),false);
 assert.equal(reader.reading(item,'ro',cutoff+5000)?.revision,row.revision);
 assert.equal(reader.reading(item,'ro',observed+3600000),null);
});
