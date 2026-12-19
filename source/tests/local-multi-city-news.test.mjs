import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {findCity} from '../.build/src/local/cities.js';
import {newsFeed,newsFeedsFor,newsGeographicAnchors,newsSourceForUrl,validLocalNewsArticle,NEWS_CHECK_MS} from '../.build/src/local/news-policy.js';
import {LocalNewsService,parseLocalNews} from '../.build/src/local/news-service.js';

const osaka=findCity('1853909'),bucharest=findCity('683506'),tokyo=findCity('1850147');
const source=newsFeed('osaka-city-press'),b365=newsFeed('bucharest-b365'),buletin=newsFeed('bucharest-buletin');
assert.ok(osaka&&bucharest&&tokyo&&source&&b365&&buletin);
const now=Date.parse('2026-12-19T08:15:00Z'),checkedAt=new Date(now).toISOString();
const xmlEscape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
// Original item identity/title/date observed in the reviewed live municipal RSS,
// 2026-12-19. Test variants below are explicitly synthetic rejection cases.
const original={title:'大阪市立住まいのミュージアム「大阪くらしの今昔館」が1月6日から再オープンします',
 url:'https://www.city.osaka.lg.jp/hodoshiryo/toshiseibi/0000691623.html',date:'Fri, 18 Dec 2026 14:00:00 +0900',description:''};
const entry=({title,url,date,description})=>`<item><title>${xmlEscape(title)}</title><link>${xmlEscape(url)}</link><description>${xmlEscape(description)}</description><pubDate>${xmlEscape(date)}</pubDate></item>`;
const feed=(items=[original],{title=source.title,home=source.home}={})=>`<rss version="2.0"><channel><title>${xmlEscape(title)}</title><link>${xmlEscape(home)}</link>${items.map(entry).join('')}</channel></rss>`;
const parse=(body=feed(),city=osaka,time=now)=>parseLocalNews(body,source.id,city,new Date(time).toISOString(),time,{full:true});

test('reviewed Osaka municipal press headline retains original title, explicit city evidence and corporate attribution',()=>{
 assert.deepEqual(newsFeedsFor(osaka).map(s=>s.id),[source.id]);
 assert.deepEqual(newsFeedsFor(bucharest).map(s=>s.id),['bucharest-b365','bucharest-buletin']);
 assert.deepEqual(newsFeedsFor(tokyo),[]);
 const body=feed(),{articles,rejected}=parse(body);
 assert.equal(rejected,0);assert.equal(articles.length,1);
 const a=articles[0];assert.ok(validLocalNewsArticle(a,osaka,now));
 assert.equal(a.title,original.title);assert.equal(a.url,original.url);assert.equal(a.publishedAt,'2026-12-18T05:00:00.000Z');
 assert.equal(a.checkedAt,checkedAt);assert.equal(a.validUntil,new Date(now+NEWS_CHECK_MS).toISOString());
 assert.equal(a.id,'local-news:1853909:osaka-city-press:'+createHash('sha256').update(original.url).digest('hex').slice(0,24));
 assert.equal(a.documentHash,createHash('sha256').update(body).digest('hex'));assert.equal(a.documentUrl,source.endpoint);
 assert.equal(a.geographyBasis,'article-place-reference');assert.deepEqual(a.geoAnchors,['大阪市']);assert.equal(a.topic,'city');
 assert.equal(a.byline,'City of Osaka');assert.equal(a.licenseUrl,'https://creativecommons.org/licenses/by/4.0/');
 assert.equal(a.attribution,'Source: City of Osaka (大阪市ホームページ). CC BY 4.0. Original publisher headline; read the linked original for full context.');
 assert.equal(Object.hasOwn(a,'summary'),false);assert.equal(newsSourceForUrl(a.url),source);
});

test('a publisher identity, description, Osaka prefecture, or another city cannot create the literal title-place evidence',()=>{
 const rejectedTitles=['大阪府の教育委員会が発表しました','京都市が博物館を再オープンします','市のお知らせ'];
 for(const title of rejectedTitles){const result=parse(feed([{...original,title,description:'大阪市'}]));assert.equal(result.articles.length,0);assert.equal(result.rejected,1);}
 assert.deepEqual(newsGeographicAnchors('大阪府の情報','大阪市',source.id,osaka),[]);
 assert.deepEqual(newsGeographicAnchors(original.title,undefined,source.id,tokyo),[]);
 assert.throws(()=>parse(feed(),tokyo),/NEWS_SOURCE_IDENTITY/u);
 assert.throws(()=>parse(feed(),bucharest),/NEWS_SOURCE_IDENTITY/u);
 const article=parse().articles[0];
 for(const wrong of [tokyo,bucharest,{...osaka,countryCode:'RO'},{...osaka,timezone:'Europe/Bucharest'}])assert.equal(validLocalNewsArticle(article,wrong,now),false);
});

test('Osaka source is title-only even if the feed supplies a description or an incidental foreign topic keyword',()=>{
 const result=parse(feed([{...original,title:'大阪市 trafic',description:'This description must not be published.'}]));
 assert.equal(result.articles.length,1);assert.equal(result.articles[0].topic,'city');assert.equal(Object.hasOwn(result.articles[0],'summary'),false);
 const originalArticle=parse().articles[0];
 for(const change of [{summary:'Invented body.'},{byline:'By Invented Author'},{byline:undefined},{licenseUrl:undefined},{licenseUrl:source.termsUrl},
  {attribution:'No credit'},{topic:'transport'},{geoAnchors:['大阪府']},{geoAnchors:['大阪市','大阪市']},{title:'大阪府の情報'}])
  assert.equal(validLocalNewsArticle({...originalArticle,...change},osaka,now),false,JSON.stringify(change));
});

test('exact RSS channel identity, reviewed HTTPS paths and current rights are enforced',()=>{
 assert.throws(()=>parse(feed(undefined,{title:'Unofficial Osaka'})),/SOURCE_IDENTITY_MISMATCH/u);
 assert.throws(()=>parse(feed(undefined,{home:'https://www.city.osaka.lg.jp/hodoshiryo/'})),/SOURCE_IDENTITY_MISMATCH/u);
 for(const url of ['https://city.osaka.lg.jp/hodoshiryo/toshiseibi/0000691623.html','https://www.city.osaka.lg.jp/hodoshiryo/0-Curr.html',
  'https://www.city.osaka.lg.jp/hodoshiryo/toshiseibi/0000691623.html?q=other','https://www.city.osaka.lg.jp/main/site_policy/0000000148.html',
  'https://www.city.osaka.lg.jp/hodoshiryo/toshiseibi/00001.html','http://www.city.osaka.lg.jp/hodoshiryo/toshiseibi/0000691623.html']){
  assert.equal(newsSourceForUrl(url),undefined);assert.equal(parse(feed([{...original,url}])).articles.length,0);
 }
 assert.throws(()=>parse(feed(),osaka,Date.parse('2027-01-19T00:00:00Z')),/NEWS_RIGHTS_EXPIRED/u);
});

test('one multi-city collector admits independently reviewed local sources and never queries expired or uncovered sources',async()=>{
 const buletinBody=`<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>${buletin.title}</title><link>${buletin.home}</link><item><title>București: Metrorex publică programul</title><link>https://buletin.de/bucuresti/program-metrorex-control/</link><description>Metrorex publică programul.</description><pubDate>${new Date(now-1000).toUTCString()}</pubDate><dc:creator>Autor Exemplu</dc:creator></item></channel></rss>`;
 const b365Body=`<rss version="2.0"><channel><title>${b365.title}</title><link>${b365.home}</link><item><title>București: programul bibliotecii din Sectorul 6</title><link>https://b365.ro/program-biblioteca-sectorul-6-123456/</link><description>Biblioteca își modifică programul.</description><pubDate>${new Date(now-2000).toUTCString()}</pubDate></item></channel></rss>`;
 let time=now;
 const calls=[],service=new LocalNewsService(async input=>{
  const url=String(input);calls.push(url);
  if(url.endsWith('/robots.txt'))return url.startsWith('https://www.city.osaka.lg.jp/')?new Response('Not found',{status:404}):new Response('User-agent: *\nAllow: /\n',{headers:{'content-type':'text/plain'}});
  assert.ok([source.endpoint,b365.endpoint,buletin.endpoint].includes(url));
  return new Response(url===source.endpoint?feed():url===b365.endpoint?b365Body:buletinBody,{headers:{'content-type':'application/xml'}});
 },()=>time);
 const rows=await service.snapshotMany([osaka,bucharest,tokyo],{full:true});
 assert.deepEqual(rows.map(row=>row.city.id),[osaka.id,bucharest.id,tokyo.id]);
 assert.deepEqual(rows[0].snapshot.articles.map(a=>a.sourceId),[source.id]);
 assert.deepEqual(rows[1].snapshot.articles.map(a=>a.sourceId),[buletin.id,b365.id]);
 assert.deepEqual(rows[2].snapshot,{articles:[],sources:[]});
 assert.deepEqual(rows[0].snapshot.sources.map(h=>[h.sourceId,h.state,h.count]),[[source.id,'ready',1]]);
 assert.deepEqual(rows[1].snapshot.sources.map(h=>[h.sourceId,h.state,h.count,h.error]),[[b365.id,'ready',1,null],[buletin.id,'ready',1,null]]);
 assert.equal(calls.length,6);assert.ok(calls.includes(b365.endpoint));
 assert.ok(rows.every(row=>row.snapshot.articles.every(a=>validLocalNewsArticle(a,row.city,now))));
 time=Date.parse('2027-01-19T00:00:00Z');
 const expired=await service.snapshotMany([osaka,bucharest,tokyo],{full:true});
 assert.equal(calls.length,6);
 assert.deepEqual(expired[1].snapshot.articles,[]);
 assert.deepEqual(expired[1].snapshot.sources.map(h=>[h.sourceId,h.state,h.count,h.error]),[[b365.id,'unavailable',0,'NEWS_RIGHTS_EXPIRED'],[buletin.id,'unavailable',0,'NEWS_RIGHTS_EXPIRED']]);
 assert.deepEqual(expired[0].snapshot.sources.map(h=>[h.sourceId,h.state,h.count,h.error]),[[source.id,'unavailable',0,'NEWS_RIGHTS_EXPIRED']]);
 assert.deepEqual(expired[2].snapshot,{articles:[],sources:[]});
});
