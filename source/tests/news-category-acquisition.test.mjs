import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {NEWS_INDEX_URL,NEWS_DISCOVERY_INDEXES,sourceLanguage,publisherForNewsUrl,sourcePublicationContext} from '../.build/src/iceo/news-sources.js';
import {classifyNewsHeadline,EDITORIAL_CATEGORY_TOPICS} from '../.build/src/iceo/editorial-categories.js';
import {classifyNewsSubject} from '../.build/src/iceo/news-taxonomy.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {groupStories} from '../.build/src/iceo/story-grouping.js';
import {createNewsBackoffFetch} from '../.build/src/iceo/news-backoff.js';
import {NEWS_CATEGORY_ACQUISITION_POLICY,NEWS_ACQUISITION_ROTATION_MS,newsAcquisitionOrder,validateNewsCandidate,discoverNews,discoverNewsWithDiagnostics,rotatedPublisherIndexes,readNewsArticleMetadata} from '../.build/src/iceo/news-discovery.js';

const now=Date.parse('2026-11-23T12:00:00.000Z'),stamp=new Date(now).toISOString(),date=new Date(now-60_000).toISOString();
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function row(category,index,language='en'){
 const base=language==='ro'?'https://www.digi24.ro/stiri/':'https://www.theguardian.com/';
 const section=category==='health'?'health':'technology',sourceUrl=base+section+'/coverage-fixture-'+index;
 const title=(category==='health'?'Hospital care standards in district ':'Software support standards in district ')+index;
 return {sourceUrl,title,publisher:language==='ro'?'Digi24':'The Guardian',indexedAt:stamp,category:classifyNewsHeadline(title,sourceUrl)};
}
function evidence(candidate,overrides={}){
 const base={identity:candidate.sourceUrl,title:candidate.title,sourceUrl:candidate.sourceUrl,date,dateLabel:'Published',publisher:candidate.publisher,deadline:null,version:null,...overrides};
 return {...base,id:digest(base.identity).slice(0,24),contentHash:digest(cardContent(base)),topic:candidate.category===null?'other':EDITORIAL_CATEGORY_TOPICS[candidate.category],kind:'publication',
  sourceIds:[candidate.category===null?'news-unclassified':'news-'+candidate.category],observedAt:stamp,boundary:'Original source metadata checked.',attribution:'Source: '+candidate.publisher+'.',sourceState:'verified'};
}
const category=entry=>classifyNewsSubject(entry.title,entry.sourceUrl)?.category;
const health=id=>row('health',id),technology=id=>row('technology',id);
const metadata=(candidate,overrides={})=>'<html><head><link rel="canonical" href="'+candidate.sourceUrl+'"><script type="application/ld+json">'+JSON.stringify({'@type':'NewsArticle',url:candidate.sourceUrl,headline:candidate.title,datePublished:date,...overrides})+'</script></head></html>';
const xmlEscape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const rss=rows=>'<rss><channel><title>GDELT Article List RSS Feed</title><link>'+NEWS_INDEX_URL+'</link><lastBuildDate>'+new Date(now).toUTCString()+'</lastBuildDate>'+rows.map(entry=>'<item><title>'+xmlEscape(entry.title)+'</title><link>'+xmlEscape(entry.sourceUrl)+'</link></item>').join('')+'</channel></rss>';
const options={publisherIndexes:false,frontpageHighlights:false};

test('undersupplied IPTC category receives enough attempts before an already covered category in the same language',()=>{
 assert.deepEqual(NEWS_CATEGORY_ACQUISITION_POLICY,{minimum:7,target:10});
 const retained=Array.from({length:10},(_,index)=>evidence(technology(index)));
 const candidates=[...Array.from({length:30},(_,index)=>technology(100+index)),...Array.from({length:12},(_,index)=>health(100+index))];
 const chosen=newsAcquisitionOrder(candidates,10,now,new Set(),retained);
 assert.equal(chosen.length,10);
 assert.ok(chosen.every(entry=>category(entry)==='07000000'),'the ten verification opportunities fill the health gap, not existing technology coverage');
});

test('seven covered subjects get three new attempts toward ten without rechecking unchanged originals first',()=>{
 const current=Array.from({length:7},(_,index)=>health(index)),retained=[...current.map(entry=>evidence(entry)),...Array.from({length:10},(_,index)=>evidence(technology(index)))];
 const candidates=[...current,...Array.from({length:10},(_,index)=>technology(100+index)),...Array.from({length:10},(_,index)=>health(100+index))];
 const chosen=newsAcquisitionOrder(candidates,3,now,new Set(),retained);
 assert.equal(chosen.length,3);assert.ok(chosen.every(entry=>category(entry)==='07000000'));
 assert.ok(chosen.every(entry=>!current.some(old=>old.sourceUrl===entry.sourceUrl)));
});

test('English coverage cannot satisfy the Romanian category deficit',()=>{
 const retained=Array.from({length:10},(_,index)=>evidence(health(index)));
 const candidates=[...Array.from({length:30},(_,index)=>health(100+index)),...Array.from({length:12},(_,index)=>row('health',100+index,'ro'))];
 const chosen=newsAcquisitionOrder(candidates,12,now,new Set(),retained);
 assert.ok(chosen.filter(entry=>sourceLanguage(entry.sourceUrl)==='ro').length>=7);
 assert.ok(chosen.some(entry=>sourceLanguage(entry.sourceUrl)==='en'),'larger deficit preserves other reviewed-language opportunities');
});

test('canonical duplicates and unchanged fresh originals cannot consume the gap allocation',()=>{
 const current=Array.from({length:3},(_,index)=>health(index)),fresh=Array.from({length:10},(_,index)=>health(100+index));
 const chosen=newsAcquisitionOrder([...current,...fresh,...fresh],7,now,new Set(),current.map(entry=>evidence(entry)));
 assert.equal(chosen.length,7);assert.equal(new Set(chosen.map(entry=>entry.sourceUrl)).size,7);
 assert.ok(chosen.every(entry=>fresh.includes(entry)));
});

test('expired, tampered, conflicting or private retained evidence does not satisfy a category target',()=>{
 const validTechnology=Array.from({length:10},(_,index)=>evidence(technology(index)));
 const invalid=Array.from({length:10},(_,index)=>({...evidence(health(index)),observedAt:new Date(now-3_600_000).toISOString()}));
 invalid.push({...evidence(health(20)),accountId:'private'});
 invalid.push({...evidence(health(21)),contentHash:'0'.repeat(64)});
 const conflict=evidence(health(22));invalid.push(conflict,evidence(health(22),{title:'Conflicting hospital report'}));
 const chosen=newsAcquisitionOrder([...Array.from({length:12},(_,index)=>health(100+index)),...Array.from({length:12},(_,index)=>technology(100+index))],10,now,new Set(),[...validTechnology,...invalid]);
 assert.equal(chosen.length,10);assert.ok(chosen.every(entry=>category(entry)==='07000000'));
});

test('reviewed languages keep finite opportunities and candidate rotation inside the unchanged eighty-request ceiling',()=>{
 const candidates=[...Array.from({length:120},(_,index)=>health(index)),...Array.from({length:120},(_,index)=>row('health',index,'ro'))];
 const seen=new Set();
 for(let slot=0;slot<3;slot++){
  const chosen=newsAcquisitionOrder(candidates,80,now+slot*NEWS_ACQUISITION_ROTATION_MS);
  assert.equal(chosen.length,80);assert.equal(new Set(chosen.map(entry=>entry.sourceUrl)).size,80);
  assert.ok(chosen.some(entry=>sourceLanguage(entry.sourceUrl)==='ro'));assert.ok(chosen.some(entry=>sourceLanguage(entry.sourceUrl)==='en'));
  chosen.forEach(entry=>seen.add(entry.sourceUrl));
 }
 assert.ok(seen.size>80,'finite capacity progresses to later candidates');
 assert.throws(()=>newsAcquisitionOrder(candidates,81,now),/NEWS_SCHEDULE_INVALID/u);
});

test('a selected original that fails revalidation is never restored from retained evidence',async()=>{
 const candidate=health(1),old={...evidence(candidate),observedAt:new Date(now-3_480_000).toISOString()},calls=[];
 const results=await discoverNews(async input=>{
  const url=String(input);if(url===NEWS_INDEX_URL)return new Response(rss([candidate]),{headers:{'content-type':'application/rss+xml'}});
  calls.push(url);return new Response('<html><head></head></html>',{headers:{'content-type':'text/html'}});
 },now,[],undefined,{...options,retainedCards:[old],maxArticleRequests:1});
 assert.deepEqual(calls,[candidate.sourceUrl]);assert.equal(results.flatMap(result=>result.cards).length,0);
});

test('explicit advertising markers are excluded before acquisition and from retained evidence',async()=>{
 const clean=health(1),marked=['[P] ','(P) ','Advertorial: ','Publicitate: '].map((prefix,index)=>({...health(index+10),title:prefix+health(index+10).title}));
 for(const candidate of marked){
  assert.equal(validateNewsCandidate(candidate,now),null);
  assert.equal(readNewsArticleMetadata(metadata(candidate),candidate,candidate.sourceUrl,now),null);
 }
 const retained=marked.map(candidate=>evidence(candidate)),calls=[];
 const results=await discoverNews(async input=>{
  const url=String(input);if(url===NEWS_INDEX_URL)return new Response(rss([...marked,clean]),{headers:{'content-type':'application/rss+xml'}});
  calls.push(url);return new Response(metadata(clean),{headers:{'content-type':'text/html'}});
 },now,[],undefined,{...options,retainedCards:retained,maxArticleRequests:80});
 assert.deepEqual(calls,[clean.sourceUrl]);assert.deepEqual(results.flatMap(result=>result.cards).map(card=>card.sourceUrl),[clean.sourceUrl]);
 assert.equal(readNewsArticleMetadata(metadata(clean,{headline:'[P] '+clean.title}),clean,clean.sourceUrl,now),null,'original publisher label cannot disappear behind an unmarked index title');
});

test('ordinary reporting about advertising remains eligible without an explicit paid-content marker',()=>{
 const candidate={...technology(1),title:'Software tools used to identify misleading advertorials and publicitate'};
 candidate.category=classifyNewsHeadline(candidate.title,candidate.sourceUrl);
 assert.ok(validateNewsCandidate(candidate,now));
 assert.ok(readNewsArticleMetadata(metadata(candidate),candidate,candidate.sourceUrl,now));
});

test('yesterday in Bucharest never satisfies the new Today acquisition target after local midnight',()=>{
 const afterMidnight=Date.parse('2026-11-23T22:00:30.000Z'),observedAt=new Date(afterMidnight-1000).toISOString();
 const yesterday=new Date(afterMidnight-60_000).toISOString(),today=new Date(afterMidnight-10_000).toISOString();
 const retained=[...Array.from({length:10},(_,index)=>({...evidence(row('health',index,'ro'),{date:yesterday}),observedAt})),
  ...Array.from({length:10},(_,index)=>({...evidence(row('technology',index,'ro'),{date:today}),observedAt}))];
 const candidates=[...Array.from({length:20},(_,index)=>row('technology',100+index,'ro')),...Array.from({length:10},(_,index)=>row('health',100+index,'ro'))];
 const chosen=newsAcquisitionOrder(candidates,10,afterMidnight,new Set(),retained);
 assert.equal(chosen.length,10);assert.ok(chosen.every(entry=>category(entry)==='07000000'));
 assert.ok(retained.slice(0,10).every(card=>card.date.startsWith('2026-11-23')),'same UTC date is not the Romanian reader day');
});

test('ten differently worded reports about one explicit event cannot satisfy ten category subjects',()=>{
 const sameEvent=Array.from({length:10},(_,index)=>{
  const entry={...technology(index),title:'Software update addresses CVE-2026-1234 for service group '+index};
  entry.category=classifyNewsHeadline(entry.title,entry.sourceUrl);return evidence(entry);
 });
 assert.equal(groupStories(sameEvent).length,1,'fixture is the actual shared-event grouping used by the feed');
 const retained=[...sameEvent,...Array.from({length:10},(_,index)=>evidence(health(index)))];
 const candidates=[...Array.from({length:15},(_,index)=>health(100+index)),...Array.from({length:10},(_,index)=>technology(100+index))];
 const chosen=newsAcquisitionOrder(candidates,9,now,new Set(),retained);
 assert.equal(chosen.length,9);assert.ok(chosen.every(entry=>category(entry)==='13000000'));
});

test('an exact bound publisher suffix is unchanged while a substantive title revision is reverified',()=>{
 const current=Array.from({length:3},(_,index)=>{
  const sourceUrl='https://hotnews.ro/suffix-fixture-'+index,title='Hospital care standards in district '+index;
  return {sourceUrl,title,publisher:'HotNews.ro',indexedAt:stamp,category:classifyNewsHeadline(title,sourceUrl)};
 });
 const retained=current.map(entry=>evidence(entry,{title:entry.title+' - HotNews.ro'}));
 const revised={...current[0],title:current[0].title+' after new patient safety rules'};
 revised.category=classifyNewsHeadline(revised.title,revised.sourceUrl);
 const newcomers=Array.from({length:10},(_,index)=>{
  const sourceUrl='https://hotnews.ro/suffix-new-fixture-'+index,title='Hospital care standards in district '+(100+index);
  return {sourceUrl,title,publisher:'HotNews.ro',indexedAt:stamp,category:classifyNewsHeadline(title,sourceUrl)};
 });
 const selected=newsAcquisitionOrder([...current,...newcomers],7,now,new Set(),retained);
 assert.equal(selected.length,7);assert.ok(selected.every(entry=>newcomers.includes(entry)),'publisher decoration cannot consume a fresh verification slot');
 const changed=newsAcquisitionOrder([revised,...current.slice(1)],1,now,new Set(),retained);
 assert.equal(changed[0]?.sourceUrl,revised.sourceUrl);assert.equal(changed[0]?.title,revised.title);
});

test('unknown subjects keep an original-metadata opportunity while classified deficits fill the bounded batch',()=>{
 const unclassified={sourceUrl:'https://hotnews.ro/undetermined-subject-fixture',title:'O noua etapa incepe maine la ora noua',publisher:'HotNews.ro',indexedAt:stamp,category:null};
 unclassified.category=classifyNewsHeadline(unclassified.title,unclassified.sourceUrl);
 assert.equal(classifyNewsSubject(unclassified.title,unclassified.sourceUrl),null);
 const candidates=[...Array.from({length:120},(_,index)=>health(index)),...Array.from({length:120},(_,index)=>row('health',index,'ro')),unclassified];
 const chosen=newsAcquisitionOrder(candidates,60,now);
 assert.equal(chosen.length,60);assert.equal(new Set(chosen.map(entry=>entry.sourceUrl)).size,60);
 assert.ok(chosen.includes(unclassified),'title classification cannot permanently prevent fetching publisher subject metadata');
 assert.ok(chosen.some(entry=>sourceLanguage(entry.sourceUrl)==='en'));
 assert.ok(chosen.some(entry=>sourceLanguage(entry.sourceUrl)==='ro'));
});

const publisherFixture=(publisher,origin,path,index,title='Hospital care standards for district '+index)=>{
 const sourceUrl=origin+path+index;
 const candidate={sourceUrl,title,publisher,indexedAt:stamp,category:classifyNewsHeadline(title,sourceUrl)};
 assert.ok(validateNewsCandidate(candidate,now),'fixture is a valid reviewed publisher candidate');
 return candidate;
};
const publisherSamples=[
 ['The Verge','https://www.theverge.com','/science/coverage-'],
 ['PC Gamer','https://www.pcgamer.com','/coverage-'],
 ['Live Science','https://www.livescience.com','/health/coverage-'],
 ['Education Week','https://www.edweek.org','/coverage-'],
 ['Știrile ProTV','https://stirileprotv.ro','/stiri/actualitate/coverage-'],
 ['France 24','https://www.france24.com','/en/coverage-'],
];
test('many language editions of one publisher cannot monopolize the distinct publisher first pass',()=>{
 const dwLanguages=['en','de','fr','es','ar','sw','ro','uk'];
 const dominant=dwLanguages.flatMap((language,index)=>Array.from({length:8},(_,n)=>publisherFixture('DW','https://www.dw.com','/'+language+'/coverage-',1000+index*8+n)));
 const alternatives=publisherSamples.map(([publisher,origin,path],index)=>publisherFixture(publisher,origin,path,2000+index));
 const retained=[
  ...Array.from({length:85},(_,index)=>evidence(publisherFixture('DW','https://www.dw.com','/en/retained-',3000+index))),
  ...Array.from({length:61},(_,index)=>evidence(publisherFixture('France 24','https://www.france24.com','/en/retained-',4000+index))),
 ];
 const chosen=newsAcquisitionOrder([...dominant,...alternatives],8,now,new Set(),retained);
 const first=chosen.slice(0,6).map(candidate=>publisherForNewsUrl(candidate.sourceUrl).id);
 assert.equal(chosen.length,8);
 assert.equal(new Set(first).size,6,'the six reserved first-pass slots are different publisher families');
 for(const id of ['the-verge','pcgamer','live-science','edweek','stirile-protv'])assert.ok(first.includes(id),'underrepresented publisher '+id+' receives an opportunity');
 assert.equal(new Set(chosen.map(candidate=>candidate.sourceUrl)).size,8);
});
test('unchanged fresh language representatives never displace new publishers or create redundant requests',()=>{
 const current=publisherFixture('DW','https://www.dw.com','/sw/coverage-',1);
 const newcomers=publisherSamples.flatMap(([publisher,origin,path],index)=>Array.from({length:4},(_,n)=>publisherFixture(publisher,origin,path,5000+index*10+n)));
 for(let slot=0;slot<4;slot++){
  const chosen=newsAcquisitionOrder([current,...newcomers],8,now+slot*NEWS_ACQUISITION_ROTATION_MS,new Set(),[evidence(current)]);
  assert.equal(chosen.length,8);
  assert.ok(chosen.every(candidate=>candidate.sourceUrl!==current.sourceUrl),'one old language anchor cannot be fetched again in each cycle');
 }
 assert.deepEqual(newsAcquisitionOrder([current],8,now,new Set(),[evidence(current)]),[],'spare capacity is not a reason to refetch an identical current original');
 const changed={...current,title:'Hospital care standards changed after new patient safety rules'};
 changed.category=classifyNewsHeadline(changed.title,changed.sourceUrl);
 assert.equal(newsAcquisitionOrder([changed],1,now,new Set(),[evidence(current)])[0]?.title,changed.title,'a real headline change remains eligible');
 const renewalAt=now+3_600_000-2*NEWS_ACQUISITION_ROTATION_MS+1;
 assert.equal(newsAcquisitionOrder([current],1,renewalAt,new Set(),[evidence(current)])[0]?.sourceUrl,current.sourceUrl,'renewal becomes eligible before the observation expires');
});
test('a failed first original cannot pin a sparse publisher queue, including unknown-language publishers',async()=>{
 const candidates=['A','B','C'].map((suffix,index)=>publisherFixture('IGN','https://www.ign.com','/articles/coverage-',6000+index,'A singular publisher report '+suffix));
 assert.equal(sourceLanguage(candidates[0].sourceUrl),null,'fixture exercises an admitted publisher without an inferred language profile');
 const selected=new Set(),verified=new Set(),calls=[];
 for(let slot=0;slot<3;slot++){
  const at=now+slot*NEWS_ACQUISITION_ROTATION_MS;
  const first=newsAcquisitionOrder(candidates,1,at);
  assert.deepEqual(newsAcquisitionOrder(candidates,1,at),first,'same slot produces the same schedule');
  first.forEach(candidate=>selected.add(candidate.sourceUrl));
  const results=await discoverNews(async input=>{
   const url=String(input);
   if(url===NEWS_INDEX_URL)return new Response(rss(candidates).replace(new Date(now).toUTCString(),new Date(at).toUTCString()),{headers:{'content-type':'application/rss+xml'}});
   calls.push(url);
   const candidate=candidates.find(value=>value.sourceUrl===url);
   assert.ok(candidate);
   return new Response(candidate===candidates[0]?'<html><head><title>No eligible original article metadata</title></head></html>':metadata(candidate),{headers:{'content-type':'text/html'}});
  },at,[],undefined,{...options,maxArticleRequests:1});
  for(const card of results.flatMap(result=>result.cards)){verified.add(card.sourceUrl);assert.equal(card.date,date,'index rotation never redates the original');}
 }
 assert.equal(selected.size,3);assert.equal(calls.length,3);
 assert.equal(verified.has(candidates[0].sourceUrl),false);
 assert.deepEqual([...verified].sort(),candidates.slice(1).map(candidate=>candidate.sourceUrl).sort());
});


test('an already blocked first choice cannot consume the only verification opportunity',async()=>{
 const rows=[
  publisherFixture('The Guardian','https://www.theguardian.com','/health/available-supply-',7100),
  publisherFixture('BBC','https://www.bbc.com','/news/articles/available-supply-',7101),
 ];
 const blocked=newsAcquisitionOrder(rows,1,now)[0],available=rows.find(row=>row!==blocked);
 const until=new Date(now+60_000).toISOString(),originBackoff=new Map([[new URL(blocked.sourceUrl).origin,until]]),calls=[];
 let persisted=[];
 const result=await discoverNewsWithDiagnostics(async input=>{
  const url=String(input);if(url===NEWS_INDEX_URL)return new Response(rss(rows),{headers:{'content-type':'application/rss+xml'}});
  calls.push(url);assert.equal(url,available.sourceUrl,'only an available original can reach the network');
  return new Response(metadata(available),{headers:{'content-type':'text/html'}});
 },now,[],async rows=>{persisted=rows;},{...options,originBackoff,maxArticleRequests:1,concurrency:1});
 assert.deepEqual(calls,[available.sourceUrl]);
 assert.deepEqual(new Set(persisted.map(row=>row.sourceUrl)),new Set(rows.map(row=>row.sourceUrl)),'backoff never deletes discovery candidates');
 assert.deepEqual(result.sources.flatMap(source=>source.cards).map(card=>card.sourceUrl),[available.sourceUrl]);
 assert.equal(result.diagnostics.totals.scheduled,1);assert.equal(result.diagnostics.totals.requestAttempts,1);
 const blockedGroup=result.diagnostics.groups.find(group=>group.publisherId===publisherForNewsUrl(blocked.sourceUrl).id);
 assert.deepEqual(blockedGroup.reasons,[{code:'origin-backoff',count:1}]);
 assert.equal(blockedGroup.counts.attempted,0);
});

test('future and indefinite origin backoff defer originals, while the exact expiry restores eligibility',async()=>{
 const current=health(7200),origin=new URL(current.sourceUrl).origin;
 for(const [until,available] of [[new Date(now+1).toISOString(),false],[null,false],[new Date(now).toISOString(),true]]){
  const originBackoff=new Map([[origin,until]]),calls=[];
  const result=await discoverNewsWithDiagnostics(async input=>{
   const url=String(input);if(url===NEWS_INDEX_URL)return new Response(rss([current]),{headers:{'content-type':'application/rss+xml'}});
   calls.push(url);return new Response(metadata(current),{headers:{'content-type':'text/html'}});
  },now,[],undefined,{...options,originBackoff,maxArticleRequests:1});
  assert.equal(calls.length,available?1:0);assert.equal(result.diagnostics.totals.scheduled,available?1:0);
  const cards=result.sources.flatMap(source=>source.cards);assert.equal(cards.length,available?1:0);
  if(available){assert.equal(originBackoff.has(origin),false);assert.equal(cards[0].date,date);}
  else{assert.equal(originBackoff.get(origin),until);assert.equal(result.sources.find(source=>source.health.id==='news-health').health.error,'NEWS_ORIGIN_BLOCKED');}
 }
});

test('an index refusal is applied before original allocation in the same acquisition',async()=>{
 const index=NEWS_DISCOVERY_INDEXES.find(row=>row.id==='guardian-news');assert.ok(index);
 const slot=Math.floor(now/NEWS_ACQUISITION_ROTATION_MS),count=NEWS_DISCOVERY_INDEXES.length;
 const indexSlot=NEWS_DISCOVERY_INDEXES.indexOf(index),at=now+((indexSlot-slot%count+count)%count)*NEWS_ACQUISITION_ROTATION_MS;
 assert.equal(rotatedPublisherIndexes(at,1)[0].id,index.id);
 const rows=[
  publisherFixture('The Guardian','https://www.theguardian.com','/health/available-index-',7300),
  publisherFixture('BBC','https://www.bbc.com','/news/articles/available-index-',7301),
 ];
 const calls=[],originBackoff=new Map();
 const result=await discoverNewsWithDiagnostics(async input=>{
  const url=String(input);
  if(url===NEWS_INDEX_URL)return new Response(rss(rows).replace(new Date(now).toUTCString(),new Date(at).toUTCString()),{headers:{'content-type':'application/rss+xml'}});
  if(url===index.url)return new Response('limited',{status:429,headers:{'retry-after':'600'}});
  calls.push(url);assert.equal(url,rows[1].sourceUrl,'the refused origin cannot reach an original request');
  return new Response(metadata(rows[1]),{headers:{'content-type':'text/html'}});
 },at,[],undefined,{publisherIndexes:true,publisherIndexBatch:1,frontpageHighlights:false,originBackoff,maxArticleRequests:1,concurrency:1});
 assert.deepEqual(calls,[rows[1].sourceUrl]);assert.equal(result.diagnostics.totals.verifiedNow,1);
 assert.equal(originBackoff.get('https://www.theguardian.com'),new Date(at+600_000).toISOString());
 assert.ok(result.diagnostics.groups.find(group=>group.publisherId==='guardian').reasons.some(reason=>reason.code==='origin-backoff'&&reason.count===1));
});

test('a homepage refusal releases original slots before the bounded worker starts',async()=>{
 const rows=[
  publisherFixture('The Guardian','https://www.theguardian.com','/health/available-homepage-',7400),
  publisherFixture('BBC','https://www.bbc.com','/news/articles/available-homepage-',7401),
 ],calls=[],originBackoff=new Map();
 const pages=new Set(['https://apnews.com/','https://www.theguardian.com/international','https://www.pcgamer.com/','https://www.bbc.com/news']);
 const result=await discoverNewsWithDiagnostics(async input=>{
  const url=String(input);if(url===NEWS_INDEX_URL)return new Response(rss(rows),{headers:{'content-type':'application/rss+xml'}});
  if(url==='https://www.theguardian.com/international')return new Response('denied',{status:403});
  if(pages.has(url))return new Response('<main></main>',{headers:{'content-type':'text/html'}});
  calls.push(url);assert.equal(url,rows[1].sourceUrl);
  return new Response(metadata(rows[1]),{headers:{'content-type':'text/html'}});
 },now,[],undefined,{publisherIndexes:false,frontpageHighlights:true,originBackoff,maxArticleRequests:1,concurrency:1});
 assert.deepEqual(calls,[rows[1].sourceUrl]);assert.equal(result.diagnostics.totals.verifiedNow,1);
 assert.ok(originBackoff.has('https://www.theguardian.com'));
});

test('deferral preserves a still-valid observation without refreshing it and never retains it after expiry',async()=>{
 const current=health(7500);
 const old={...evidence(current,{date:new Date(now-3_500_000).toISOString()}),observedAt:new Date(now-3_480_000).toISOString()};
 const originBackoff=new Map([[new URL(current.sourceUrl).origin,new Date(now+3_600_000).toISOString()]]);
 const fetcher=async input=>{
  assert.equal(String(input),NEWS_INDEX_URL,'no original is requested while its origin remains blocked');
  return new Response(rss([current]),{headers:{'content-type':'application/rss+xml'}});
 };
 const result=await discoverNewsWithDiagnostics(fetcher,now,[],undefined,{...options,originBackoff,retainedCards:[old],maxArticleRequests:1});
 assert.deepEqual(result.sources.flatMap(source=>source.cards),[old]);
 assert.equal(result.diagnostics.totals.retained,1);assert.equal(result.diagnostics.totals.verifiedNow,0);
 const expired=await discoverNewsWithDiagnostics(fetcher,now+120_001,[],undefined,{...options,originBackoff,retainedCards:[old],maxArticleRequests:1});
 assert.equal(expired.sources.flatMap(source=>source.cards).length,0);assert.equal(expired.diagnostics.totals.retained,0);
});

function serviceUnavailableFixture(phase){
 const index=NEWS_DISCOVERY_INDEXES.find(row=>row.id==='guardian-news');assert.ok(index);
 const slot=Math.floor(now/NEWS_ACQUISITION_ROTATION_MS),count=NEWS_DISCOVERY_INDEXES.length;
 const indexSlot=NEWS_DISCOVERY_INDEXES.indexOf(index);
 const at=phase==='index'?now+((indexSlot-slot%count+count)%count)*NEWS_ACQUISITION_ROTATION_MS:now;
 if(phase==='index')assert.equal(rotatedPublisherIndexes(at,1)[0].id,index.id);
 const rows=[
  publisherFixture('The Guardian','https://www.theguardian.com','/technology/service-unavailable-',7600,
   'Regulator investigates artificial intelligence software maker over export controls'),
  publisherFixture('BBC','https://www.bbc.com','/news/articles/service-unavailable-',7601,
   'New artificial intelligence software launches for laptops'),
 ];
 const refusedUrl=phase==='index'?index.url:'https://www.theguardian.com/international';
 assert.equal(new URL(refusedUrl).origin,new URL(rows[0].sourceUrl).origin);
 assert.equal(newsAcquisitionOrder(rows,1,at)[0]?.sourceUrl,rows[0].sourceUrl,
  'the refused publisher would otherwise consume the only original slot');
 const pages=new Set(['https://apnews.com/','https://www.theguardian.com/international',
  'https://www.pcgamer.com/','https://www.bbc.com/news']);
 return {
  at,rows,refusedUrl,
  options:{publisherIndexes:phase==='index',publisherIndexBatch:1,
   frontpageHighlights:phase==='homepage',maxArticleRequests:1,concurrency:1},
  response(input,articleCalls,retryAfter='600'){
   const url=String(input);
   if(url===NEWS_INDEX_URL)return new Response(
    rss(rows).replace(new Date(now).toUTCString(),new Date(at).toUTCString()),
    {headers:{'content-type':'application/rss+xml'}});
   if(url===refusedUrl)return new Response('publisher unavailable',{
    status:503,headers:retryAfter===null?{}:{'Retry-After':retryAfter}});
   if(pages.has(url))return new Response('<main></main>',{headers:{'content-type':'text/html'}});
   articleCalls.push(url);
   const candidate=rows.find(row=>row.sourceUrl===url);assert.ok(candidate,'only approved fixture originals are requested');
   return new Response(metadata(candidate),{headers:{'content-type':'text/html'}});
  },
 };
}

for(const phase of ['index','homepage'])for(const retryAfter of ['600',null]){
 test(`a ${phase} 503 ${retryAfter===null?'without Retry-After':'with Retry-After'} releases the only original slot`,async()=>{
  const fixture=serviceUnavailableFixture(phase),calls=[],originBackoff=new Map();
  let persisted=[];
  const result=await discoverNewsWithDiagnostics(
   async input=>fixture.response(input,calls,retryAfter),fixture.at,[],
   async rows=>{persisted=rows;},{...fixture.options,originBackoff});
  assert.deepEqual(calls,[fixture.rows[1].sourceUrl],
   'the same one-request budget verifies the other publisher');
  assert.deepEqual(result.sources.flatMap(source=>source.cards).map(card=>({sourceUrl:card.sourceUrl,date:card.date})),
   [{sourceUrl:fixture.rows[1].sourceUrl,date}]);
  assert.equal(result.diagnostics.totals.scheduled,1);
  assert.equal(result.diagnostics.totals.requestAttempts,1);
  assert.equal(result.diagnostics.totals.verifiedNow,1);
  assert.deepEqual(new Set(persisted.map(row=>row.sourceUrl)),new Set(fixture.rows.map(row=>row.sourceUrl)),
   'temporary refusal preserves both discovery candidates');
  const origin=new URL(fixture.rows[0].sourceUrl).origin;
  const duration=retryAfter===null?60_000:600_000;
  assert.equal(originBackoff.get(origin),new Date(fixture.at+duration).toISOString());
  const deferred=result.diagnostics.groups.find(group=>group.publisherId==='guardian');assert.ok(deferred);
  assert.equal(deferred.counts.attempted,0);
  assert.deepEqual(deferred.reasons,[{code:'origin-backoff',count:1}]);
  if(retryAfter===null){
   const resumedAt=fixture.at+60_000,resumedCalls=[];
   const resumed=await discoverNewsWithDiagnostics(async input=>{
    const url=String(input);
    if(url===NEWS_INDEX_URL)return new Response(
     rss(fixture.rows).replace(new Date(now).toUTCString(),new Date(resumedAt).toUTCString()),
     {headers:{'content-type':'application/rss+xml'}});
    resumedCalls.push(url);assert.equal(url,fixture.rows[0].sourceUrl);
    return new Response(metadata(fixture.rows[0]),{headers:{'content-type':'text/html'}});
   },resumedAt,[],undefined,{...options,originBackoff,maxArticleRequests:1,concurrency:1});
   assert.deepEqual(resumedCalls,[fixture.rows[0].sourceUrl],
    'the missing-header fallback restores eligibility at exactly sixty seconds');
   assert.equal(originBackoff.has(origin),false);
   assert.equal(resumed.diagnostics.totals.requestAttempts,1);
   assert.equal(resumed.diagnostics.totals.verifiedNow,1);
   assert.equal(resumed.sources.flatMap(source=>source.cards)[0]?.date,date);
  }
 });
}

test('a different backoff worker releases the original slot when a stored 503 denies the publisher index',async()=>{
 const fixture=serviceUnavailableFixture('index'),records=new Map();
 const store={
  read:async key=>records.get(key),
  write:async(key,value)=>{records.set(key,structuredClone(value));},
 };
 const first=createNewsBackoffFetch(async input=>{
  assert.equal(String(input),fixture.refusedUrl);
  return new Response('publisher unavailable',{status:503,headers:{'Retry-After':'600'}});
 },store,()=>fixture.at);
 const refused=await first(fixture.refusedUrl);assert.equal(refused.status,503);await refused.body?.cancel();
 const wireCalls=[],articleCalls=[],originBackoff=new Map();
 const blockedOrigin=new URL(fixture.rows[0].sourceUrl).origin;
 const second=createNewsBackoffFetch(async input=>{
  const url=String(input);wireCalls.push(url);
  assert.notEqual(new URL(url).origin,blockedOrigin,'a stored refusal never contacts its publisher');
  return fixture.response(input,articleCalls);
 },store,()=>fixture.at);
 const result=await discoverNewsWithDiagnostics(second,fixture.at,[],undefined,{...fixture.options,originBackoff});
 assert.deepEqual(articleCalls,[fixture.rows[1].sourceUrl],
  'a local 503 from the shared gate cannot consume the only original slot');
 assert.equal(wireCalls.length,2);
 assert.deepEqual(new Set(wireCalls),new Set([NEWS_INDEX_URL,fixture.rows[1].sourceUrl]));
 assert.equal(originBackoff.get(blockedOrigin),new Date(fixture.at+600_000).toISOString());
 assert.equal(result.diagnostics.totals.scheduled,1);
 assert.equal(result.diagnostics.totals.requestAttempts,1);
 assert.equal(result.diagnostics.totals.verifiedNow,1);
 assert.deepEqual(result.sources.flatMap(source=>source.cards).map(card=>({sourceUrl:card.sourceUrl,date:card.date})),
  [{sourceUrl:fixture.rows[1].sourceUrl,date}]);
});


test('ICEO 2 gives equally underserved publication countries distinct verification opportunities within the existing request budget',()=>{
 const examples=[
  ['Associated Press','https://apnews.com','/article/controlled-country-'],
  ['The Verge','https://www.theverge.com','/science/controlled-country-'],
  ['Live Science','https://www.livescience.com','/health/controlled-country-'],
  ['Education Week','https://www.edweek.org','/controlled-country-'],
  ['Parents','https://www.parents.com','/controlled-country-'],
  ['BBC','https://www.bbc.com','/news/articles/controlled-country-'],
  ['The Guardian','https://www.theguardian.com','/health/controlled-country-'],
  ['PC Gamer','https://www.pcgamer.com','/controlled-country-'],
  ['The Japan Times','https://www.japantimes.co.jp','/controlled-country-'],
  ['RTE','https://www.rte.ie','/news/controlled-country-'],
  ['The Hindu','https://www.thehindu.com','/controlled-country-'],
  ['ABC Australia','https://www.abc.net.au','/news/controlled-country-'],
  ['CNA','https://www.channelnewsasia.com','/controlled-country-'],
 ];
 const rows=examples.map(([publisher,origin,path],i)=>publisherFixture(publisher,origin,path,8500+i));
 const country=row=>sourcePublicationContext(row.sourceUrl)?.publisherCountryCode;
 assert.equal(new Set(rows.map(country)).size,7);
 assert.ok(rows.every(row=>country(row)&&sourceLanguage(row.sourceUrl)==='en'));
 const before=JSON.stringify(rows);
 for(let slot=0;slot<8;slot++){
  const at=now+slot*NEWS_ACQUISITION_ROTATION_MS;
  const chosen=newsAcquisitionOrder(rows,8,at);
  const first=chosen.slice(0,6);
  assert.equal(chosen.length,8);assert.equal(new Set(chosen.map(row=>row.sourceUrl)).size,8);
  assert.equal(new Set(first.map(country)).size,6,'a large country must not exhaust the first-pass slots');
  assert.deepEqual(chosen,newsAcquisitionOrder([...rows].reverse(),8,at));
 }
 assert.equal(JSON.stringify(rows),before,'no candidate evidence is rewritten');
});

test('ICEO 2 preserves unknown publication provenance and does not infer a country from an article headline or language',()=>{
 const unknown=publisherFixture('IGN','https://www.ign.com','/articles/controlled-country-',8601,'Hospital care standards for district 8601 in Japan');
 const first=publisherFixture('The Japan Times','https://www.japantimes.co.jp','/controlled-country-',8602);
 const second=publisherFixture('The Hindu','https://www.thehindu.com','/controlled-country-',8603);
 const rows=[unknown,first,second];
 assert.equal(sourcePublicationContext(unknown.sourceUrl),null);
 assert.ok(rows.every(row=>validateNewsCandidate(row,now)));
 const chosen=newsAcquisitionOrder(rows,4,now);
 assert.deepEqual(new Set(chosen.map(row=>row.sourceUrl)),new Set(rows.map(row=>row.sourceUrl)));
 assert.equal(sourcePublicationContext(unknown.sourceUrl),null);
});

test('a reviewed country with no fresh stock rotates mixed-priority originals inside its publisher slot',()=>{
 const candidate=(id,title)=>publisherFixture('The Japan Times','https://www.japantimes.co.jp','/news/coverage-',id,title);
 const lead=candidate(9101,'New artificial intelligence software launches for laptops in district Alpha');
 const other=candidate(9102,'Hospital care standards in district Beta');
 const rows=[lead,other,...Array.from({length:120},(_,i)=>health(9200+i))];
 const firstChoices=new Set();
 for(let offset=0;offset<4;offset++){
  const at=now+offset*NEWS_ACQUISITION_ROTATION_MS;
  const schedule=(input,retained=[])=>newsAcquisitionOrder(input,60,at,new Set(),retained,undefined,true,4);
  const batch=schedule(rows);
  assert.equal(batch.length,60);
  assert.equal(new Set(batch.map(row=>row.sourceUrl)).size,60);
  const first=batch.slice(0,2).find(row=>row.publisher===lead.publisher);
  assert.ok(first,'publisher opportunity precedes the general sweep');
  assert.equal(schedule([...rows].reverse()).find(row=>row.publisher===lead.publisher)?.sourceUrl,first.sourceUrl);
  firstChoices.add(first.sourceUrl);
  assert.equal(readNewsArticleMetadata('<html><head></head></html>',lead,lead.sourceUrl,at),null);
  assert.equal(readNewsArticleMetadata(metadata(other),other,other.sourceUrl,at)?.date,date);
  const stock=evidence(candidate(9103,'Local council discusses new housing plans'));
  assert.equal(schedule(rows,[stock]).find(row=>row.publisher===lead.publisher)?.sourceUrl,lead.sourceUrl);
 }
 assert.deepEqual(firstChoices,new Set([lead.sourceUrl,other.sourceUrl]));
});
