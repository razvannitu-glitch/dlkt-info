import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {ICEO_SOURCES,sourceRequest} from '../.build/src/iceo/registry.js';
import {PUBLIC_TOPICS} from '../.build/src/iceo/topics.js';
import {extract} from '../.build/src/iceo/extract.js';
import {IceoEngine} from '../.build/src/iceo/engine.js';
import {validCard,copyCard} from '../.build/src/iceo/card-validation.js';
import {validSettings} from '../.build/src/iceo/device-memory.js';
import {metadataChanges} from '../.build/src/iceo/comparison.js';
import {readingCard,selectReadingCards} from '../.build/src/iceo/reader.js';
import {validProfile} from '../.build/src/daily/contracts.js';
import {cardPath,sharedTopic} from '../.build/src/share/link.js';
import {emptyInsight} from '../.build/src/iceo/insight.js';
import {validInsight} from '../.build/src/iceo/insight-contracts.js';

const now=Date.parse('2026-11-15T12:00:00Z');
const source=id=>{const s=ICEO_SOURCES.find(s=>s.id===id);assert.ok(s);return s;};
const nasa=source('nasa-news'),usgs=source('usgs-news'),fda=source('fda-news'),gov=source('govuk-news');
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function rss(s,{title='Publisher finding',link=s.feed.articleOrigins[0]+s.feed.articlePaths[0]+'example',summary='The publisher reports a bounded finding with its original qualification.',at='Sun, 15 Nov 2026 10:00:00 +0000',channel=s.feed.title,home=s.feed.homeOrigin}={}){
 return `<rss version="2.0"><channel><title>${xml(channel)}</title><link>${home}</link><item><title>${xml(title)}</title><link>${xml(link)}</link>${at===null?'':`<pubDate>${at}</pubDate>`}<description><![CDATA[${summary}]]></description></item></channel></rss>`;
}
function atom({at='2026-11-15T10:00:00+00:00',summary='Publisher statement, with its limitation intact.',link='https://www.gov.uk/government/news/example',title='Publisher communication'}={}){
 return `<feed xmlns="http://www.w3.org/2005/Atom"><title>News and communications</title><link rel="alternate" type="text/html" href="https://www.gov.uk"/><entry><title>${title}</title><link rel="alternate" type="text/html" href="${link}"/>${at===null?'':`<updated>${at}</updated>`}<summary type="html">${xml(summary)}</summary></entry></feed>`;
}

test('public feed and publisher counts are distinct and match the release identity',()=>{
 const m=JSON.parse(readFileSync('RELEASE-0.9.46.json','utf8'));
 assert.equal(ICEO_SOURCES.length,51);assert.equal(new Set(ICEO_SOURCES.map(s=>s.id)).size,51);assert.equal(m.publicSourceCount,ICEO_SOURCES.length);
 assert.equal(m.publicPublisherCount,new Set(ICEO_SOURCES.map(s=>s.publisher)).size);
 assert.equal(m.publicPublisherCount,25);
 for(const s of [nasa,usgs,fda,gov])assert.equal(sourceRequest(s,now).href,s.endpoint);
 assert.throws(()=>sourceRequest({...nasa,endpoint:'https://127.0.0.1/'},now),/SOURCE_NOT_REGISTERED/);
});
test('NASA excerpts preserve complete qualifiers and are stored as text',()=>{
 const result=extract(rss(nasa,{summary:'<p>A reported finding <strong>in a limited sample</strong>.</p><script>steal()</script><style>hidden</style>'}),nasa,now);
 assert.equal(result.rejected,0);assert.equal(result.cards.length,1);const c=result.cards[0];
 assert.equal(c.summary,'A reported finding in a limited sample.');assert.ok(validCard(c));
 assert.equal(readingCard(c,now).context,c.summary);assert.equal(readingCard(c,now).label,'Publisher excerpt');
 assert.deepEqual(copyCard(c),c);assert.equal(c.dateLabel,'Published');
 assert.doesNotMatch(c.summary,/<|steal|hidden/);
});
test('NASA embedded HTML documents do not suppress the reviewed RSS metadata',()=>{
 const listing=rss(nasa);
 const document='<content:encoded><![CDATA[<!DOCTYPE html><html><body>Unreviewed page body</body></html>]]></content:encoded>';
 const item=listing.replace('</item>',document+'</item>');
 assert.deepEqual(extract(item,nasa,now),extract(listing,nasa,now));
 assert.throws(()=>extract('<!DOCTYPE rss>'+item,nasa,now),/SOURCE_XML_REJECTED/);
 assert.throws(()=>extract(item.replaceAll('content:encoded','other'),nasa,now),/SOURCE_XML_REJECTED/);
 assert.throws(()=>extract(item.replace('</content:encoded>','</other>'),nasa,now),/SOURCE_XML_REJECTED/);
 assert.throws(()=>extract(item.replace(nasa.feed.title,'Unverified feed'),nasa,now),/SOURCE_IDENTITY_MISMATCH/);
});
test('NASA APOD navigation and a repeated title fragment do not become a publisher excerpt',()=>{
 const title='APOD: 2026 November 15 – Nebula and stars';
 const template='APOD Science APOD APOD: 2026 November 15 –… Today’s APOD Archive Submissions Index Search Calendar RSS Education About Discuss APOD Astronomy Picture of the Day Discover the cosmos! Each day a different image or photograph of our fascinating universe is featured, along with a brief explanation written by a professional astronomer. ';
 for(const path of ['/image-article/apod-2026-november-15-nebula-and-stars/','/image-article/apod/apod-2026-november-15-nebula-and-stars/']){
  const link='https://science.nasa.gov'+path;
  const listing=extract(rss(nasa,{title,link,summary:template+'Nebula and […]'}),nasa,now);
  assert.equal(listing.rejected,0);assert.equal(listing.cards.length,1);
  assert.equal(listing.cards[0].title,title);assert.equal(listing.cards[0].sourceUrl,link);assert.equal(listing.cards[0].summary,undefined,link);
  for(const summary of ['An original account of the image.',template+'The image shows newly identified stars […]']){
   assert.equal(extract(rss(nasa,{title,link,summary}),nasa,now).cards[0].summary,summary);
  }
 }
 for(const link of ['https://science.nasa.gov/image-article/mission/apod-example/','https://www.nasa.gov/image-article/apod/apod-example/']){
  assert.equal(extract(rss(nasa,{title,link,summary:template+'Nebula and […]'}),nasa,now).cards[0].summary,template+'Nebula and […]');
 }
});
test('publisher excerpts are included in content identity without observation-time churn',()=>{
 const a=extract(rss(nasa),nasa,now).cards[0],b=extract(rss(nasa),nasa,now+1000).cards[0];
 assert.equal(a.contentHash,b.contentHash);assert.notEqual(a.observedAt,b.observedAt);
 const changed=extract(rss(nasa,{summary:'The publisher corrected the qualification.'}),nasa,now).cards[0];
 assert.equal(changed.id,a.id);assert.notEqual(changed.contentHash,a.contentHash);
 assert.deepEqual(metadataChanges(a,changed),[{field:'summary',before:a.summary,after:changed.summary}]);
 const legacy={...a};delete legacy.summary;assert.deepEqual(metadataChanges(legacy,a),[{field:'summary',before:null,after:a.summary}]);
});
test('a long publisher excerpt is omitted rather than truncated or fabricated',()=>{
 const r=extract(rss(nasa,{summary:'word '.repeat(250)+'Only in this limited setting.'}),nasa,now);
 assert.equal(r.cards.length,1);assert.equal(r.cards[0].summary,undefined);assert.equal(r.rejected,0);
});
test('reviewed feeds reject DTD, entities, incorrect feed identity and homepage',()=>{
 assert.throws(()=>extract('<!DOCTYPE rss>'+rss(nasa),nasa,now),/SOURCE_XML_REJECTED/);
 assert.throws(()=>extract('<!ENTITY bad "x">'+rss(nasa),nasa,now),/SOURCE_XML_REJECTED/);
 assert.throws(()=>extract(rss(nasa,{channel:'NASA lookalike'}),nasa,now),/SOURCE_IDENTITY_MISMATCH/);
 assert.throws(()=>extract(rss(nasa,{home:'https://www.nasa.gov.attacker.invalid'}),nasa,now),/SOURCE_LINK_REJECTED/);
});
test('NASA accepts its reviewed science origin but no wildcard host or unsafe link',()=>{
 assert.equal(extract(rss(nasa,{link:'https://science.nasa.gov/missions/example'}),nasa,now).cards.length,1);
 for(const link of ['https://science.nasa.gov.attacker.invalid/x','https://127.0.0.1/x','https://user:pass@www.nasa.gov/x','http://www.nasa.gov/x','https://www.nasa.gov:8443/x','javascript:alert(1)','https://www.nasa.gov/x?redirect=other','https://www.nasa.gov/<b>example</b>','https://www.nasa.gov/&lt;b&gt;example&lt;/b&gt;']){
  const r=extract(rss(nasa,{link}),nasa,now);assert.equal(r.cards.length,0,link);assert.equal(r.rejected,1);
 }
});
test('USGS canonicalisation removes only reviewed tracking parameters',()=>{
 const clean=extract(rss(usgs),usgs,now).cards[0];
 const tracked=extract(rss(usgs,{link:clean.sourceUrl+'?utm_source=comms&amp;utm_medium=rss&utm_campaign=news'}),usgs,now).cards[0];
 assert.ok(tracked);assert.equal(tracked.sourceUrl,clean.sourceUrl);assert.equal(tracked.contentHash,clean.contentHash);
 assert.equal(extract(rss(usgs,{link:clean.sourceUrl+'?download=private'}),usgs,now).rejected,1);
 assert.equal(extract(rss(usgs,{link:'https://www.usgs.gov/admin/example'}),usgs,now).rejected,1);
});
test('FDA legacy links upgrade only the reviewed first-party hostname and path',()=>{
 const r=extract(rss(fda,{home:'http://www.fda.gov/',link:'http://www.fda.gov/news-events/press-announcements/example'}),fda,now);
 assert.equal(r.cards[0].sourceUrl,'https://www.fda.gov/news-events/press-announcements/example');
 assert.match(r.cards[0].boundary,/US regulatory information/);
 assert.equal(extract(rss(fda,{link:'http://www.fda.gov.attacker.invalid/news-events/press-announcements/example'}),fda,now).rejected,1);
});
test('feed records need source dates and respect future tolerance and publication window',()=>{
 for(const at of [null,'2030-01-01','not a date']){
  const r=extract(rss(nasa,{at}),nasa,now);assert.equal(r.cards.length,0);assert.equal(r.rejected,1);
 }
 const old=extract(rss(nasa,{at:new Date(now-31*86400000).toUTCString()}),nasa,now);
 assert.equal(old.cards.length,0);assert.equal(old.rejected,0);
});
test('Atom update dates never become publication dates and need an explicit timezone',()=>{
 const r=extract(atom({summary:'A publisher statement about people&#39;s choices.'}),gov,now);
 assert.equal(r.cards.length,1);assert.equal(r.cards[0].dateLabel,'Updated');
 assert.equal(r.cards[0].summary,"A publisher statement about people's choices.");
 for(const at of [null,'2026-11-15T10:00:00','not a date'])assert.equal(extract(atom({at}),gov,now).rejected,1);
 const duplicated=atom().replace('<entry>','<entry><link rel="alternate" type="text/html" href="https://www.gov.uk/government/news/other"/>');
 assert.equal(extract(duplicated,gov,now).rejected,1);
});
test('new topics survive personal settings and card sharing without altering old profiles',()=>{
 const settings={topics:[...PUBLIC_TOPICS],query:'',budget:12,mode:'briefing'};
 assert.ok(validSettings(settings));assert.ok(validProfile({cityId:null,topics:[...PUBLIC_TOPICS],query:'',budget:12,timezone:'Europe/Bucharest'}));
 assert.ok(validProfile({cityId:null,topics:['technology'],query:'',budget:6,timezone:'Europe/London'}));
 assert.equal(sharedTopic('#briefing-topic=public-affairs'),'public-affairs');
 assert.equal(sharedTopic('#briefing-topic=private-admin'),null);
 const cards=[extract(rss(nasa),nasa,now).cards[0],extract(atom(),gov,now).cards[0]];
 assert.equal(selectReadingCards(cards,settings,now).cards.length,2);
 for(const c of cards)assert.equal(cardPath(c),`/card/${c.id}?v=${c.contentHash}`);
});
test('saved excerpt validation is bounded and copied without unknown fields',()=>{
 const c=extract(rss(nasa),nasa,now).cards[0];
 assert.equal(validCard({...c,summary:'x'.repeat(1001)}),false);
 assert.equal(validCard({...c,summary:12}),false);
 assert.equal(copyCard({...c,untrusted:'drop'}).untrusted,undefined);
});
test('new source exports keep their actual terms even when full-document extraction is unsupported',()=>{
 for(const s of [nasa,usgs,fda,gov]){
  const c=extract(s===gov?atom():rss(s),s,now).cards[0];assert.ok(c);
  const i=emptyInsight(c,now,'unsupported','FORMAT_NOT_REVIEWED');assert.equal(i.termsUrl,s.termsUrl);assert.ok(validInsight(i,c));
 }
});
test('new source cache intervals avoid repeated FDA acquisition and 304 does not extend the item window',async()=>{
 let clock=now,calls=0;
 const engine=new IceoEngine(async()=>{calls++;return calls===1?new Response(rss(fda),{headers:{'content-type':'application/rss+xml',etag:'"feed"'}}):new Response(null,{status:304});},()=>clock);
 await engine.read(fda);clock+=3599999;await engine.read(fda);assert.equal(calls,1);
 clock+=2;await engine.read(fda);assert.equal(calls,2);
 const age=now-30*86400000+3600000;clock=now;calls=0;
 const windowed=new IceoEngine(async()=>{calls++;return calls===1?new Response(rss(nasa,{at:new Date(age).toUTCString()}),{headers:{'content-type':'application/rss+xml',etag:'"feed"'}}):new Response(null,{status:304});},()=>clock);
 assert.equal((await windowed.read(nasa)).cards.length,1);clock+=3600001;
 assert.equal((await windowed.read(nasa)).cards.length,0);assert.equal(calls,2);
});

// The renewed source review does not change discovery endpoints or exceptions.
// Each verified feed must remain collectible beyond the old expiry and fail
// closed after the new date rather than silently granting perpetual rights.
test('current reviewed feed evidence restores collection without bypassing the next rights deadline',()=>{
 for(const source of [nasa,usgs,fda,gov,ICEO_SOURCES.find(s=>s.id==='eff-digital')]){
  assert.ok(source);
  assert.equal(source.rightsCheckedAt,'2026-12-16');
  assert.equal(sourceRequest(source,Date.parse('2026-12-17T00:00:00Z')).href,source.endpoint);
  assert.equal(sourceRequest(source,Date.parse('2027-01-15T23:59:59Z')).href,source.endpoint);
  assert.throws(()=>sourceRequest(source,Date.parse('2027-01-16T00:00:00Z')),/RIGHTS_REVIEW_EXPIRED/);
 }
});

test('December 18 publisher review restores only registered feeds through the inclusive UTC cutoff',()=>{
 for(const id of ['gv-world','gv-culture','govuk-products','ncsc-news']){
  const source=ICEO_SOURCES.find(s=>s.id===id);
  assert.ok(source);
  assert.equal(sourceRequest(source,Date.parse('2026-12-18T12:00:00Z')).href,source.endpoint);
  assert.equal(source.rightsCheckedAt,'2026-12-18');
  assert.equal(sourceRequest(source,Date.parse('2027-01-17T23:59:59.999Z')).href,source.endpoint);
  assert.throws(()=>sourceRequest(source,Date.parse('2027-01-18T00:00:00Z')),/RIGHTS_REVIEW_EXPIRED/);
  assert.throws(()=>sourceRequest({...source,rightsReviewBy:'2028-01-01'},Date.parse('2027-01-18T00:00:00Z')),/SOURCE_NOT_REGISTERED/);
 }
});
