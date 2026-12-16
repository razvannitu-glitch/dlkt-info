import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {NEWS_INDEX_URL,NEWS_DISCOVERY_INDEXES,NEWS_SOURCES,sourceLanguage,sourcePublicationContext} from '../.build/src/iceo/news-sources.js';
import {mergeNewsCandidates,newsAcquisitionOrder,NEWS_ACQUISITION_ROTATION_MS,NewsVerificationCache,discoverNews,discoverNewsWithDiagnostics,readPublisherNewsCandidates,readNewsArticleMetadata} from '../.build/src/iceo/news-discovery.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {classifyNewsSubject} from '../.build/src/iceo/news-taxonomy.js';
import {headlineDiscoveryPriority} from '../.build/src/iceo/editorial-categories.js';
import {reconcile,fitPublicSnapshot} from '../.build/src/iceo/engine.js';
import {validDailySnapshot} from '../.build/src/iceo/daily-cache.js';

const now=Date.parse('2026-11-22T17:00:00.000Z'),date=new Date(now-60_000).toISOString();
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const candidate=index=>({sourceUrl:'https://www.reuters.com/technology/controlled-source-'+String(index).padStart(5,'0'),title:'New artificial intelligence software launches for laptops',publisher:'Reuters',indexedAt:new Date(now).toISOString(),category:'technology'});
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const gal=(rows,at)=>'<rss><channel><title>GDELT Article List RSS Feed</title><link>'+NEWS_INDEX_URL+'</link><lastBuildDate>'+new Date(at).toUTCString()+'</lastBuildDate>'+rows.map(row=>'<item><title>'+escape(row.title)+'</title><link>'+escape(row.sourceUrl)+'</link></item>').join('')+'</channel></rss>';
const html=row=>'<html><head><link rel="canonical" href="'+row.sourceUrl+'"><script type="application/ld+json">'+JSON.stringify({'@type':'NewsArticle',url:row.sourceUrl,headline:row.title,datePublished:date})+'</script></head><body>Never republish the article body.</body></html>';
const options={publisherIndexes:false,frontpageHighlights:false};
function fetcher(rows,at,requests=[],failed=new Set()){
  const byUrl=new Map(rows.map(row=>[row.sourceUrl,row]));
  return async input=>{
    const url=String(input);
    if(url===NEWS_INDEX_URL)return new Response(gal(rows,at),{headers:{'content-type':'application/rss+xml'}});
    requests.push(url);const row=byUrl.get(url);assert.ok(row,'requests stay inside discovered approved publishers');
    return new Response(failed.has(url)?'<html><head></head></html>':html(row),{headers:{'content-type':'text/html'}});
  };
}
function card(index,changes={}){
  const row=candidate(index),base={identity:row.sourceUrl,title:row.title,sourceUrl:row.sourceUrl,date,dateLabel:'Published',publisher:row.publisher,deadline:null,version:null,...changes};
  return {...base,id:digest(base.identity).slice(0,24),contentHash:digest(cardContent(base)),topic:'technology',kind:'publication',sourceIds:['news-technology'],
    observedAt:new Date(now).toISOString(),boundary:'Source metadata only.',attribution:'Source: Reuters.',sourceState:'verified'};
}
const health={id:'news-technology',label:'Technology',publisher:'Reviewed news discovery',topic:'technology',state:'partial',checkedAt:new Date(now).toISOString(),
  verifiedAt:new Date(now).toISOString(),count:0,rejected:0,error:null,retryAt:null,scope:'Controlled discovery.',termsUrl:'https://www.gdeltproject.org/about.html',windowed:true};

test('candidate capacity follows the existing5000-row table and imposes no subject quota',()=>{
  const pool=mergeNewsCandidates(Array.from({length:6000},(_,i)=>candidate(i)),now);
  assert.equal(pool.length,5000);assert.equal(new Set(pool.map(row=>row.sourceUrl)).size,5000);
  assert.ok(pool.every(row=>row.category==='technology'));
});

test('stable supply is traversed across rotation slots within unchanged80-request budget',()=>{
  assert.equal(NEWS_ACQUISITION_ROTATION_MS,120_000,'advance at every existing two-minute refresh slot');
  const rows=mergeNewsCandidates(Array.from({length:200},(_,i)=>candidate(i)),now),seen=new Set();
  for(let slot=0;slot<3;slot++){
    const selected=newsAcquisitionOrder(rows,80,now+slot*NEWS_ACQUISITION_ROTATION_MS);
    assert.equal(selected.length,80);assert.equal(new Set(selected.map(row=>row.sourceUrl)).size,80);
    for(const row of selected){assert.ok(rows.includes(row));seen.add(row.sourceUrl);}
    assert.deepEqual(newsAcquisitionOrder(rows,80,now+slot*NEWS_ACQUISITION_ROTATION_MS),selected,'the same slot produces the same bounded schedule');
  }
  assert.equal(seen.size,200,'later valid candidates must not remain permanently behind the same first80');
  assert.throws(()=>newsAcquisitionOrder(rows,81,now),/NEWS_SCHEDULE_INVALID/);
});

test('rotation accumulates eligible earlier observations without changing their exact hashes or timestamps',async()=>{
  const rows=Array.from({length:200},(_,i)=>candidate(i)),firstRequests=[];
  const first=(await discoverNews(fetcher(rows,now,firstRequests),now,[],undefined,options)).flatMap(result=>result.cards);
  const next=now+NEWS_ACQUISITION_ROTATION_MS,secondRequests=[];
  const result=await discoverNews(fetcher(rows,next,secondRequests),next,rows,undefined,{...options,retainedCards:first});
  const second=result.flatMap(value=>value.cards);
  assert.equal(firstRequests.length,80);assert.equal(secondRequests.length,80);assert.equal(second.length,160);
  assert.ok(secondRequests.every(url=>!firstRequests.includes(url)),'fresh unchanged originals never consume the next verification batch');
  for(const old of first)assert.deepEqual(second.find(value=>value.identity===old.identity),old);
  const source=result.find(value=>value.health.id==='news-technology');
  assert.equal(source.health.count,160);assert.match(source.health.scope,/retained without re-dating: 80/u);
  assert.equal(source.health.verifiedAt,new Date(next).toISOString());
});

test('a selected original that fails metadata verification is removed instead of revived from retention',async()=>{
  const rows=Array.from({length:200},(_,i)=>candidate(i));
  const first=(await discoverNews(fetcher(rows,now),now,[],undefined,options)).flatMap(result=>result.cards);
  const next=now+NEWS_ACQUISITION_ROTATION_MS,revisedUrl=first[0].sourceUrl,requests=[];
  const revisedRows=rows.map(row=>row.sourceUrl===revisedUrl?{...row,title:'Regulator investigates artificial intelligence software maker after new evidence'}:row);
  const selected=newsAcquisitionOrder(mergeNewsCandidates(revisedRows,next),80,next,new Set(),first);
  assert.ok(selected.some(row=>row.sourceUrl===revisedUrl),'a substantive revision of a retained original is selected for verification');
  const failed=new Set([revisedUrl]);
  const results=await discoverNews(fetcher(revisedRows,next,requests,failed),next,revisedRows,undefined,{...options,retainedCards:first});
  const cards=results.flatMap(result=>result.cards);
  assert.ok(first.some(value=>failed.has(value.sourceUrl)));assert.ok(requests.includes(revisedUrl),'the failed original was actually requested');
  assert.deepEqual(new Set(requests),new Set(selected.map(row=>row.sourceUrl)),'the fixture uses the same retained evidence as the real acquisition');
  assert.ok(cards.every(value=>!failed.has(value.sourceUrl)));
  assert.equal(results.find(value=>value.health.id==='news-technology').health.rejected,1);
});

test('retention rejects expired evidence, private extras, altered hashes and non-discovery sources',async()=>{
  const fresh=card(9000),expired={...card(9001),observedAt:new Date(now-3_600_000).toISOString()};
  const oldPublication=card(9002,{date:new Date(now-86_400_001).toISOString()});
  const privateCard={...card(9003),accountId:'never public'},badHash={...card(9004),contentHash:'0'.repeat(64)};
  const foreign={...card(9005),sourceIds:['nasa-news']};
  const result=await discoverNews(fetcher([],now),now,[],undefined,{...options,retainedCards:[fresh,expired,oldPublication,privateCard,badHash,foreign]});
  assert.deepEqual(result.flatMap(value=>value.cards),[fresh]);
  const later=await discoverNews(fetcher([],now+3_600_000),now+3_600_000,[],undefined,{...options,retainedCards:[fresh]});
  assert.equal(later.flatMap(value=>value.cards).length,0);
});


function indexedOriginalFetcher(rows,originals,at,requests){
 const documents=new Map(originals.map(row=>[row.sourceUrl,row]));
 return async input=>{
  const url=String(input);
  if(url===NEWS_INDEX_URL)return new Response(gal(rows,at),{headers:{'content-type':'application/rss+xml'}});
  requests.push(url);const original=documents.get(url);assert.ok(original,'only an explicitly provided original can be requested');
  return new Response(html(original),{headers:{'content-type':'text/html'}});
 };
}

test('a verified index title variant releases capacity while a material index update is reverified',async()=>{
 const verificationCache=new NewsVerificationCache();
 const indexed={...candidate(9400),title:'Regulator investigates artificial intelligence software maker over export controls'};
 const original={...indexed,title:indexed.title+' after complaint'},firstCalls=[];
 const settings={...options,maxArticleRequests:1,concurrency:1,verificationCache};
 const first=(await discoverNews(indexedOriginalFetcher([indexed],[original],now,firstCalls),now,[],undefined,settings)).flatMap(result=>result.cards);
 assert.deepEqual(firstCalls,[indexed.sourceUrl]);assert.equal(first.length,1);
 assert.equal(first[0].title,original.title,'the original title remains the published evidence');
 const next=now+NEWS_ACQUISITION_ROTATION_MS,newcomer=candidate(9401),nextCalls=[];
 assert.ok(newsAcquisitionOrder([indexed,newcomer],2,next,new Set(),first).some(row=>row.sourceUrl===indexed.sourceUrl),
  'without the verified binding the different original title remains a verification candidate');
 const second=(await discoverNews(indexedOriginalFetcher([indexed,newcomer],[original,newcomer],next,nextCalls),
  next,[],undefined,{...settings,retainedCards:first})).flatMap(result=>result.cards);
 assert.deepEqual(nextCalls,[newcomer.sourceUrl],'the unchanged original releases the same one-request budget');
 assert.deepEqual(second.find(card=>card.sourceUrl===indexed.sourceUrl),first[0],
  'reuse never changes the original title, publication date, observation time or content hash');
 const revised={...indexed,title:'Regulator does not investigate artificial intelligence software maker over export controls'};
 const revisedOriginal={...revised,title:revised.title+' after complaint'},changedAt=next+NEWS_ACQUISITION_ROTATION_MS,changedCalls=[];
 const changed=(await discoverNews(indexedOriginalFetcher([revised],[revisedOriginal],changedAt,changedCalls),
  changedAt,[],undefined,{...settings,retainedCards:second})).flatMap(result=>result.cards);
 const updated=changed.find(card=>card.sourceUrl===indexed.sourceUrl);assert.ok(updated);
 assert.deepEqual(changedCalls,[indexed.sourceUrl],'a changed index statement cannot reuse the old binding');
 assert.equal(updated.title,revisedOriginal.title);assert.equal(updated.date,date);
 assert.equal(updated.observedAt,new Date(changedAt).toISOString());
 assert.notEqual(updated.contentHash,first[0].contentHash);
 const failedAt=changedAt+NEWS_ACQUISITION_ROTATION_MS,failedCalls=[];
 const corrected={...indexed,title:indexed.title+' after new evidence'};
 const failed=(await discoverNews(fetcher([corrected],failedAt,failedCalls,new Set([indexed.sourceUrl])),
  failedAt,[],undefined,{...settings,retainedCards:changed})).flatMap(result=>result.cards);
 assert.deepEqual(failedCalls,[indexed.sourceUrl]);
 assert.ok(failed.every(card=>card.sourceUrl!==indexed.sourceUrl),
  'a failed material revalidation cannot restore the previously cached original');
});

test('verified index bindings remain tied to the exact original hash and observation',async()=>{
 const verificationCache=new NewsVerificationCache();
 const indexed={...candidate(9500),title:'Regulator investigates artificial intelligence software maker over export controls'};
 const original={...indexed,title:indexed.title+' after complaint'},calls=[];
 const first=(await discoverNews(indexedOriginalFetcher([indexed],[original],now,calls),
  now,[],undefined,{...options,maxArticleRequests:1,verificationCache})).flatMap(result=>result.cards);
 assert.equal(first.length,1);
 const later=now+NEWS_ACQUISITION_ROTATION_MS;
 const changedDate={...first[0],date:new Date(Date.parse(date)+1000).toISOString()};
 changedDate.contentHash=digest(cardContent(changedDate));
 const changedObservation={...first[0],observedAt:new Date(now+1000).toISOString()};
 for(const retained of [changedDate,changedObservation]){
  assert.deepEqual(newsAcquisitionOrder([indexed],1,later,new Set(),[retained],verificationCache),[indexed],
   'a binding to another accepted observation cannot suppress original verification');
 }
 const coldCalls=[];
 const cold=(await discoverNews(indexedOriginalFetcher([indexed],[original],later,coldCalls),
  later,[],undefined,{...options,maxArticleRequests:1,verificationCache:new NewsVerificationCache(),retainedCards:first})).flatMap(result=>result.cards);
 assert.deepEqual(coldCalls,[indexed.sourceUrl],'a cold worker rechecks instead of manufacturing a binding');
 assert.equal(cold[0]?.observedAt,new Date(later).toISOString());
});

test('verified index bindings do not extend the existing fifty-six-minute reuse boundary',async()=>{
 const verificationCache=new NewsVerificationCache();
 const indexed={...candidate(9600),title:'Regulator investigates artificial intelligence software maker over export controls'};
 const original={...indexed,title:indexed.title+' after complaint'},firstCalls=[];
 const settings={...options,maxArticleRequests:1,concurrency:1,verificationCache};
 const first=(await discoverNews(indexedOriginalFetcher([indexed],[original],now,firstCalls),
  now,[],undefined,settings)).flatMap(result=>result.cards);
 assert.equal(first.length,1);
 const renewal=now+3_600_000-2*NEWS_ACQUISITION_ROTATION_MS,beforeCalls=[];
 const retained=(await discoverNews(indexedOriginalFetcher([indexed],[original],renewal-1,beforeCalls),
  renewal-1,[],undefined,{...settings,retainedCards:first})).flatMap(result=>result.cards);
 assert.deepEqual(beforeCalls,[]);assert.deepEqual(retained,first);
 const renewalCalls=[];
 const failed=(await discoverNews(fetcher([indexed],renewal,renewalCalls,new Set([indexed.sourceUrl])),
  renewal,[],undefined,{...settings,retainedCards:first})).flatMap(result=>result.cards);
 assert.deepEqual(renewalCalls,[indexed.sourceUrl],'the original is reverified at the unchanged renewal boundary');
 assert.deepEqual(failed,[],'failed renewal cannot survive through the title binding');
});

function index(id){const value=NEWS_DISCOVERY_INDEXES.find(entry=>entry.id===id);assert.ok(value);return value;}
function rss(source,{language=source.language,title=source.feedTitle,home=source.feedHome,link=source.publisherId==='digi24'?'https://www.digi24.ro/stiri/actualitate/controlled-source-123':'https://hotnews.ro/controlled-source-123',published=date}={}){
  return '<rss><channel><title>'+escape(title)+'</title><link>'+escape(home)+'</link>'+(language===null?'':'<language>'+escape(language)+'</language>')+
    '<item><title>Guvernul anunta noi masuri pentru cetateni</title><link>'+escape(link)+'</link><pubDate>'+new Date(published).toUTCString()+'</pubDate><description>Not imported</description></item></channel></rss>';
}
test('two primary Romanian feeds retain exact channel identities and publisher bounds',()=>{
  const digi=index('digi24-ro-news'),hot=index('hotnews-ro-news');
  assert.equal(digi.url,'https://www.digi24.ro/rss');assert.equal(hot.url,'https://hotnews.ro/feed');
  for(const [source,language] of [[digi,null],[hot,'ro-RO']]){
    const rows=readPublisherNewsCandidates(rss(source,{language}),source,now);
    assert.equal(rows.length,1);assert.equal(sourceLanguage(rows[0]),'ro');
    assert.deepEqual(Object.keys(rows[0]).sort(),['category','indexedAt','publisher','sourceUrl','title']);
    for(const bad of [{title:'Imposter'},{home:'https://attacker.invalid'},{language:'en'}])assert.throws(()=>readPublisherNewsCandidates(rss(source,bad),source,now),/NEWS_INDEX_IDENTITY_INVALID/);
    assert.equal(readPublisherNewsCandidates(rss(source,{language,link:'https://www.digi24.ro.attacker.invalid/stiri/story'}),source,now).length,0);
    assert.equal(readPublisherNewsCandidates(rss(source,{language,published:new Date(now-86_400_001).toISOString()}),source,now).length,0);
  }
  assert.throws(()=>readPublisherNewsCandidates(rss(hot,{language:null}),hot,now),/NEWS_INDEX_IDENTITY_INVALID/);
  assert.throws(()=>readPublisherNewsCandidates(rss(hot,{language:null}),{...hot,allowMissingLanguage:true},now),/NEWS_INDEX_NOT_REGISTERED/);
  assert.equal(readPublisherNewsCandidates(rss(digi,{language:null,link:'https://www.digi24.ro/contact'}),digi,now).length,0);
});

test('Romanian feed candidates still require matching original title and original publication date',()=>{
  const source=index('hotnews-ro-news'),row=readPublisherNewsCandidates(rss(source,{language:'ro-RO'}),source,now)[0];
  assert.ok(readNewsArticleMetadata(html(row),row,row.sourceUrl,now));
  assert.equal(readNewsArticleMetadata(html({...row,title:'Guvernul NU anunta noi masuri pentru cetateni'}),row,row.sourceUrl,now),null);
  assert.equal(readNewsArticleMetadata(html(row).replace('datePublished','dateModified'),row,row.sourceUrl,now),null);
});

test('reviewed existing English editions stop falling into unknown-language coverage',()=>{
  for(const url of ['https://www.theverge.com/tech/controlled','https://www.pcgamer.com/games/controlled','https://www.livescience.com/space/controlled','https://www.parents.com/controlled','https://www.edweek.org/policy-politics/controlled'])assert.equal(sourceLanguage(url),'en');
  assert.equal(sourceLanguage('https://www.reuters.com/world/controlled'),null,'unreviewed language is not guessed');
});

function jsonbText(value){
  if(Array.isArray(value))return '['+value.map(jsonbText).join(', ')+']';
  if(value!==null&&typeof value==='object')return '{'+Object.keys(value).map(key=>JSON.stringify(key)+': '+jsonbText(value[key])).join(', ')+'}';
  return JSON.stringify(value);
}
test('oversized retained catalogs fit the unchanged transport contract with truthful capacity diagnostics',()=>{
  const cards=Array.from({length:1600},(_,i)=>({...card(i),boundary:'Evidence boundary '.repeat(100)}));
  const large=reconcile([{health,cards}]);assert.equal(validDailySnapshot(large,now),false);
  const fitted=fitPublicSnapshot(large);
  assert.equal(validDailySnapshot(fitted,now),true);assert.ok(fitted.cards.length>0&&fitted.cards.length<cards.length);
  assert.ok(Buffer.byteLength(JSON.stringify(fitted))<=900_000);
  assert.ok(Buffer.byteLength(jsonbText(fitted))<1_048_576,'JSONB spacing retains a conservative margin');
  assert.equal(fitted.state,'partial');assert.equal(fitted.sources[0].count,fitted.cards.length);
  assert.match(fitted.sources[0].scope,/Transport capacity: [1-9][0-9]* checked records deferred/u);
  assert.deepEqual(new Set(fitted.coverage),new Set(fitted.cards.map(value=>value.topic)));
  for(const saved of fitted.cards)assert.deepEqual(saved,cards.find(value=>value.identity===saved.identity));
});

test('retained homepage provenance remains dated partial evidence when the new homepage check is unavailable',async()=>{
  const prior={...card(9500),sourceIds:['news-technology','editorial-frontpage'],observedAt:new Date(now-120_000).toISOString()};
  const results=await discoverNews(fetcher([],now),now,[],undefined,{...options,retainedCards:[prior]});
  assert.deepEqual(results.flatMap(result=>result.cards),[prior]);
  const featured=results.find(result=>result.health.id==='editorial-frontpage').health;
  assert.equal(featured.state,'partial');assert.equal(featured.count,1);
  assert.equal(featured.verifiedAt,prior.observedAt);assert.equal(featured.checkedAt,new Date(now).toISOString());
  assert.equal(featured.error,'NEWS_FRONTPAGES_UNAVAILABLE');
  assert.match(featured.scope,/placement is not asserted again at this check/u);
  assert.ok(results.flatMap(result=>result.cards).every(value=>value.sourceIds.every(id=>results.find(result=>result.health.id===id).health.state!=='unavailable')));
});

test('allowed clock skew does not orphan retained homepage provenance',async()=>{
  const prior={...card(9501),sourceIds:['news-technology','editorial-frontpage'],observedAt:new Date(now+60_000).toISOString()};
  const results=await discoverNews(fetcher([],now),now,[],undefined,{...options,retainedCards:[prior]});
  const featured=results.find(result=>result.health.id==='editorial-frontpage').health;
  assert.equal(results.flatMap(result=>result.cards).length,1);assert.equal(featured.state,'partial');assert.equal(featured.verifiedAt,prior.observedAt);
});

test('Digi24 joins only its bound Article local date with the same explicit head publication offset',()=>{
  const row=readPublisherNewsCandidates(rss(index('digi24-ro-news'),{language:null}),index('digi24-ro-news'),now)[0];
  const metadataNow=Date.parse('2026-11-22T18:00:00.000Z'),local='2026-11-22 19:35:37',explicit='2026-11-22T19:35:37+02:00';
  const document=({bound=true,canonical=row.sourceUrl,headline=row.title,localDate=local,published=explicit,extra='',bodyMeta=false,modifiedOnly=false}={})=>{
    const meta='<meta name="'+(modifiedOnly?'article:modified_time':'publish-date')+'" content="'+published+'">';
    return '<html><head><link rel="canonical" href="'+canonical+'">'+(!bodyMeta?meta:'')+extra+
      '<script type="application/ld+json">'+JSON.stringify({'@type':'NewsArticle',...(bound?{url:row.sourceUrl}:{}),headline,datePublished:localDate})+
      '</script></head><body>'+(bodyMeta?meta:'')+'</body></html>';
  };
  const accepted=readNewsArticleMetadata(document(),row,row.sourceUrl,metadataNow);
  assert.equal(accepted.date,'2026-11-22T17:35:37.000Z');assert.equal(accepted.title,row.title);assert.equal(accepted.sourceUrl,row.sourceUrl);
  for(const changes of [
    {bound:false},{canonical:'https://www.digi24.ro/stiri/another-article-456'},
    {headline:'Guvernul NU anunta noi masuri pentru cetateni'},
    {published:'2026-11-22T19:35:37'},{published:'not-a-date'},{published:'2026-11-22T19:35:38+02:00'},
    {localDate:'2026-11-22 19:35:38'},{bodyMeta:true},{modifiedOnly:true},
    {extra:'<meta name="publish-date" content="2026-11-22T19:36:37+02:00">'},
  ])assert.equal(readNewsArticleMetadata(document(changes),row,row.sourceUrl,metadataNow),null,JSON.stringify(changes));
  const canonicalTag='<link rel="canonical" href="'+row.sourceUrl+'">';
  assert.equal(readNewsArticleMetadata(document().replace(canonicalTag,''),row,row.sourceUrl,metadataNow),null,'an inferred final URL does not replace explicit canonical evidence for this fallback');
  assert.equal(readNewsArticleMetadata(document().replace(canonicalTag,'').replace('<body>','<body>'+canonicalTag),row,row.sourceUrl,metadataNow),null,'body markup cannot bind the publication date');
  const splitCanonical=document().replace(canonicalTag,'<link rel="canonical">').replace('<body>','<body>'+canonicalTag);
  assert.equal(readNewsArticleMetadata(splitCanonical,row,row.sourceUrl,metadataNow),null,'a head placeholder and a separate body href cannot jointly satisfy the canonical binding');
  const emptyHeadHref=document().replace(canonicalTag,'<link rel="canonical" href="">').replace('<body>','<body>'+canonicalTag);
  assert.equal(readNewsArticleMetadata(emptyHeadHref,row,row.sourceUrl,metadataNow),null,'an empty head href is not canonical evidence');
  const nestedHead=document().replace('<html><head>','<html><body><head>').replace('</head><body>','</head>');
  assert.equal(readNewsArticleMetadata(nestedHead,row,row.sourceUrl,metadataNow),null,'a head element nested under body is not the document head');
  const dateTag='<meta name="publish-date" content="'+explicit+'">';
  const nestedDate=document().replace(dateTag,'').replace('<body>','<body><head>'+dateTag+'</head>');
  assert.equal(readNewsArticleMetadata(nestedDate,row,row.sourceUrl,metadataNow),null,'nested body head metadata cannot supply the publication timestamp');
  const conflict='<script type="application/ld+json">'+JSON.stringify({'@type':'NewsArticle',url:row.sourceUrl,headline:row.title,datePublished:'2026-11-22 19:36:37'})+'</script>';
  assert.equal(readNewsArticleMetadata(document({extra:conflict}),row,row.sourceUrl,metadataNow),null,'contradictory local publication declarations remain rejected');
  const other={...row,publisher:'HotNews.ro',sourceUrl:'https://hotnews.ro/controlled-source-123'};
  const borrowed=document().replaceAll(row.sourceUrl,other.sourceUrl);
  assert.equal(readNewsArticleMetadata(borrowed,other,other.sourceUrl,metadataNow),null,'publisher-specific metadata must not relax other origins');
});


test('durable revalidation reserves one oldest eligible original without enlarging the request budget',()=>{
 const rows=[candidate(19000),candidate(19001),candidate(19002)],next=now+NEWS_ACQUISITION_ROTATION_MS;
 const retained=rows.map((_,i)=>({...card(19000+i),observedAt:new Date(now-[10_000,30_000,20_000][i]).toISOString()}));
 const original=structuredClone(retained);
 assert.deepEqual(newsAcquisitionOrder(rows,60,next,new Set(),retained),[],
  'ordinary reuse still avoids all unchanged originals');
 assert.deepEqual(newsAcquisitionOrder(rows,60,next,new Set(),retained,undefined,true),[rows[1]],
  'the oldest eligible observation gets the single real renewal opportunity');
 assert.deepEqual(newsAcquisitionOrder([...rows].reverse(),1,next,new Set(),retained,undefined,true),[rows[1]]);
 const newcomers=Array.from({length:120},(_,i)=>candidate(20000+i));
 const selected=newsAcquisitionOrder([...rows,...newcomers,...rows],60,next,new Set(),retained,undefined,true);
 assert.equal(selected.length,60);assert.equal(new Set(selected.map(row=>row.sourceUrl)).size,60);
 assert.equal(selected.filter(row=>rows.some(old=>old.sourceUrl===row.sourceUrl)).length,1);
 assert.ok(selected.some(row=>row.sourceUrl===rows[1].sourceUrl));
 assert.deepEqual(retained,original,'selection cannot manufacture a new observation');
});

test('reserved renewal performs one real original check and rotates while untouched evidence stays exact',async()=>{
 const rows=[candidate(21000),candidate(21001),candidate(21002)],verificationCache=new NewsVerificationCache();
 const settings={...options,verificationCache,maxArticleRequests:60},firstCalls=[];
 const first=(await discoverNews(fetcher(rows,now,firstCalls),now,[],undefined,settings)).flatMap(result=>result.cards);
 assert.equal(firstCalls.length,3);assert.equal(first.length,3);
 const next=now+NEWS_ACQUISITION_ROTATION_MS,cachedCalls=[];
 const cached=(await discoverNews(fetcher(rows,next,cachedCalls),next,rows,undefined,{...settings,retainedCards:first})).flatMap(result=>result.cards);
 assert.deepEqual(cachedCalls,[]);assert.deepEqual(new Map(cached.map(card=>[card.id,card])),new Map(first.map(card=>[card.id,card])));
 const calls=[],results=await discoverNews(fetcher(rows,next,calls),next,rows,undefined,
  {...settings,retainedCards:first,revalidateRetained:true});
 const renewed=results.flatMap(result=>result.cards);
 assert.equal(calls.length,1);assert.equal(renewed.length,first.length);
 for(const prior of first){
  const current=renewed.find(card=>card.sourceUrl===prior.sourceUrl);assert.ok(current);
  if(prior.sourceUrl===calls[0]){
   assert.equal(current.observedAt,new Date(next).toISOString());
   assert.equal(current.date,prior.date);assert.equal(current.contentHash,prior.contentHash);
   assert.equal(current.title,prior.title);
  }else assert.deepEqual(current,prior);
 }
 assert.equal(results.find(result=>result.health.id==='news-technology').health.verifiedAt,new Date(next).toISOString());
 const later=next+NEWS_ACQUISITION_ROTATION_MS,laterCalls=[];
 await discoverNews(fetcher(rows,later,laterCalls),later,rows,undefined,{...settings,retainedCards:renewed,revalidateRetained:true});
 assert.equal(laterCalls.length,1);assert.notEqual(laterCalls[0],calls[0],'a newly checked original does not monopolize renewal');
});

test('final verification slots renew same-day originals before younger reusable evidence in a crowded queue',async()=>{
 const priorRows=Array.from({length:4},(_,i)=>candidate(27900+i));
 const first=await discoverNews(fetcher(priorRows,now),now,[],undefined,options);
 const prior=first.flatMap(result=>result.cards),next=now+58*60_000;
 const young={...prior.find(value=>value.sourceUrl===priorRows[3].sourceUrl),observedAt:new Date(next-60_000).toISOString()};
 const due=prior.filter(value=>value.sourceUrl!==young.sourceUrl),retained=[...due,young];
 const incoming=Array.from({length:60},(_,i)=>candidate(27100+i)),rows=[...incoming,...priorRows],calls=[];
 const failed=due[0].sourceUrl;
 const checked=await discoverNews(fetcher(rows,next,calls,new Set([failed])),next,rows,undefined,
  {...options,retainedCards:retained,revalidateRetained:true,maxArticleRequests:8,verificationCache:new NewsVerificationCache()});
 assert.equal(calls.length,8);
 assert.ok(due.every(value=>calls.includes(value.sourceUrl)));
 assert.ok(!calls.includes(young.sourceUrl));
 assert.ok(calls.filter(url=>incoming.some(value=>value.sourceUrl===url)).length>=4);
 const admitted=checked.flatMap(result=>result.cards);
 assert.ok(!admitted.some(value=>value.sourceUrl===failed),'a failed real recheck removes the old evidence');
 for(const previous of due.filter(value=>value.sourceUrl!==failed)){
  const renewed=admitted.find(value=>value.sourceUrl===previous.sourceUrl);
  assert.equal(renewed.observedAt,new Date(next).toISOString());
  assert.equal(renewed.date,previous.date);
 }
 assert.deepEqual(admitted.find(value=>value.sourceUrl===young.sourceUrl),young);
});

test('two production-sized rotations can renew sixty simultaneous expirations without displacing discovery',async()=>{
 const originals=Array.from({length:60},(_,i)=>candidate(28500+i));
 const newcomers=Array.from({length:180},(_,i)=>candidate(28000+i));
 const rows=[...newcomers,...originals],urls=new Set(originals.map(row=>row.sourceUrl));
 const settings={...options,maxArticleRequests:60,revalidateRetained:true,verificationCache:new NewsVerificationCache()};
 let retained=(await discoverNews(fetcher(originals,now),now,[],undefined,settings)).flatMap(source=>source.cards);
 assert.equal(retained.length,60);
 const renewed=new Set();
 for(const minutes of [56,58]){
  const at=now+minutes*60_000,calls=[];
  retained=(await discoverNews(fetcher(rows,at,calls),at,rows,undefined,{...settings,retainedCards:retained})).flatMap(source=>source.cards);
  assert.equal(calls.length,60);
  assert.ok(calls.some(url=>!urls.has(url)),'new originals remain reachable in each rotation');
  for(const url of calls)if(urls.has(url))renewed.add(url);
 }
 assert.deepEqual(renewed,urls);
 const afterExpiry=retained.filter(card=>urls.has(card.sourceUrl)&&Date.parse(card.observedAt)>now);
 assert.equal(afterExpiry.length,60);
 assert.ok(afterExpiry.every(card=>card.date===date),'renewal preserves the original publication time');
});

test('failed reserved renewal and active origin backoff never relabel retained evidence as fresh',async()=>{
 const rows=[candidate(22000),candidate(22001),candidate(22002)],verificationCache=new NewsVerificationCache();
 const settings={...options,verificationCache,maxArticleRequests:60};
 const first=(await discoverNews(fetcher(rows,now),now,[],undefined,settings)).flatMap(result=>result.cards);
 const next=now+NEWS_ACQUISITION_ROTATION_MS,failedUrl=rows[0].sourceUrl,calls=[];
 const result=await discoverNews(fetcher(rows,next,calls,new Set([failedUrl])),next,rows,undefined,
  {...settings,retainedCards:first,revalidateRetained:true});
 assert.deepEqual(calls,[failedUrl]);
 const remaining=result.flatMap(result=>result.cards);
 assert.equal(remaining.length,2);assert.ok(remaining.every(card=>card.sourceUrl!==failedUrl));
 for(const current of remaining)assert.deepEqual(current,first.find(prior=>prior.sourceUrl===current.sourceUrl));
 assert.equal(result.find(result=>result.health.id==='news-technology').health.verifiedAt,new Date(now).toISOString());
 const blockedCalls=[];
 const blocked=await discoverNews(fetcher(rows,next,blockedCalls),next,rows,undefined,
  {...settings,retainedCards:first,revalidateRetained:true,
   originBackoff:new Map([['https://www.reuters.com',new Date(next+60_000).toISOString()]])});
 assert.deepEqual(blockedCalls,[]);assert.deepEqual(new Map(blocked.flatMap(result=>result.cards).map(card=>[card.id,card])),new Map(first.map(card=>[card.id,card])));
 assert.equal(blocked.find(result=>result.health.id==='news-technology').health.verifiedAt,new Date(now).toISOString());
});

test('reserved renewal cannot bypass expired news rights reviews',async()=>{
 const expires=NEWS_SOURCES.map(source=>source.rightsReviewBy).sort()[0];
 const expired=Date.parse(expires+'T00:00:00.000Z')+86_400_000;let requests=0;
 const result=await discoverNews(async()=>{requests++;throw Error('must not fetch');},expired,[],undefined,
  {...options,revalidateRetained:true,retainedCards:[card(23000)]});
 assert.equal(requests,0);assert.ok(result.every(result=>result.health.error==='RIGHTS_REVIEW_EXPIRED'));
 assert.ok(result.every(result=>result.health.verifiedAt===null&&result.cards.length===0));
});


test('reviewed-feed originals renew during their last two eligible publisher rotations within the existing request budget',async()=>{
 const settings={publisherIndexBatch:7,maxArticleRequests:60,frontpageHighlights:false,revalidateRetained:true,verificationCache:new NewsVerificationCache()};
 const indexes=NEWS_DISCOVERY_INDEXES.filter(index=>index.requireCurrentFeed&&['spotmedia','descopera'].includes(index.publisherId));
 assert.equal(indexes.length,2);
 const restricted=indexes.flatMap(index=>Array.from({length:30},(_,i)=>{
  const base=candidate(24700+i),spot=index.publisherId==='spotmedia';
  return {...base,publisher:spot?'Spotmedia.ro':'Descopera',sourceUrl:spot?
   'https://spotmedia.ro/stiri/tehnologie/controlled-renewal-'+i:'https://www.descopera.ro/stiinta/controlled-renewal-'+i};
 }));
 const urls=new Set(restricted.map(row=>row.sourceUrl)),newcomers=Array.from({length:180},(_,i)=>candidate(29000+i));
 const indexUrls=new Set(NEWS_DISCOVERY_INDEXES.map(index=>index.url));
 let retained=[];
 for(const [minute,jitter] of [[0,20_000],[40,500],[50,900],[56,200],[58,300],[60,21_000]]){
  const at=now+minute*60_000+jitter,rows=minute===0?restricted:[...restricted,...newcomers];
  const scheduled=[],byUrl=new Map(rows.map(row=>[row.sourceUrl,row]));
  const checked=await discoverNews(async input=>{
   const url=String(input);
   if(url===NEWS_INDEX_URL)return new Response(gal(rows,at),{headers:{'content-type':'application/rss+xml'}});
   if(indexUrls.has(url)){
    const index=indexes.find(value=>value.url===url);
    if(!index)return new Response('<urlset/>',{headers:{'content-type':'application/xml'}});
    const feedRows=restricted.filter(row=>new URL(row.sourceUrl).origin===new URL(index.feedHome).origin);
    const body=feedRows.map(row=>'<item><title>'+escape(row.title)+'</title><link>'+row.sourceUrl+'</link><pubDate>'+new Date(date).toUTCString()+'</pubDate></item>').join('');
    return new Response('<rss><channel><title>'+index.feedTitle+'</title><link>'+index.feedHome+'</link><language>ro</language>'+body+'</channel></rss>',{headers:{'content-type':'application/rss+xml'}});
   }
   const row=byUrl.get(url);assert.ok(row);scheduled.push(url);
   return new Response(html(row),{headers:{'content-type':'text/html'}});
  },at,rows,undefined,{...settings,retainedCards:retained});
  retained=checked.flatMap(source=>source.cards);
  const checkedRestricted=scheduled.filter(url=>urls.has(url));
  if(minute===0)assert.equal(checkedRestricted.length,60,'both reviewed feeds grant each original initially');
  if(minute===40||minute===50){
   assert.equal(checkedRestricted.length,30,'half the production budget before the next eligible feed rotation');
   assert.equal(scheduled.length,60,'the remaining slots admit new originals');
  }
  if(minute===56||minute===58)assert.deepEqual(checkedRestricted,[],'seeds never grant a skipped required feed');
  assert.equal(retained.filter(card=>urls.has(card.sourceUrl)).length,60);
  if(minute===50)assert.ok(restricted.every(row=>retained.some(card=>card.sourceUrl===row.sourceUrl&&Date.parse(card.observedAt)>=now+40*60_000)));
 }
});


test('reserved renewal cannot bypass a publishers required current feed',async()=>{
 assert.ok(NEWS_DISCOVERY_INDEXES.some(index=>index.publisherId==='spotmedia'&&index.requireCurrentFeed));
 const row={...candidate(24000),sourceUrl:'https://spotmedia.ro/stiri/tehnologie/controlled-renewal',publisher:'Spotmedia.ro'};
 const prior={...card(24000,{identity:row.sourceUrl,sourceUrl:row.sourceUrl,publisher:row.publisher}),
  attribution:'Source: Spotmedia.ro.'};
 const next=now+NEWS_ACQUISITION_ROTATION_MS,calls=[];
 const result=await discoverNews(fetcher([row],next,calls),next,[row],undefined,
  {...options,retainedCards:[prior],revalidateRetained:true,verificationCache:new NewsVerificationCache()});
 assert.deepEqual(calls,[],'an independent index cannot authorize renewal without the required publisher feed');
 assert.deepEqual(result.flatMap(result=>result.cards),[prior],'only the untouched prior observation survives');
 assert.equal(result.find(result=>result.health.id==='news-technology').health.verifiedAt,new Date(now).toISOString());
});


test('full candidate planning reads each headline a bounded linear number of times',()=>{
 const size=5000;let titleReads=0;
 const rows=Array.from({length:size},(_,position)=>{
  const value=candidate(position*1741%size),title=value.title;
  Object.defineProperty(value,'title',{enumerable:true,get(){titleReads++;return title;}});
  return Object.freeze(value);
 });
 const scheduled=newsAcquisitionOrder(rows,60,now);
 const readsDuringPlanning=titleReads;
 assert.equal(scheduled.length,60);
 assert.equal(new Set(scheduled.map(row=>row.sourceUrl)).size,60);
 assert.ok(readsDuringPlanning<=size*8+80,
  'semantic headline work must stay linear at the existing5000-candidate ceiling: '+readsDuringPlanning);
 assert.ok(scheduled.every(row=>rows.includes(row)),'planning preserves exact input identities');
});

test('planning facts are recomputed when inputs change between observations',()=>{
 const rows=Array.from({length:20},(_,index)=>candidate(index)),featured=new Set();
 const first=newsAcquisitionOrder(rows,10,now,featured);
 assert.equal(first.length,10);
 rows[19].title='Regulator opens investigation into artificial intelligence software';
 featured.add(rows[19].sourceUrl);
 const at=now+NEWS_ACQUISITION_ROTATION_MS,retained=[card(0)];
 const selected=newsAcquisitionOrder(rows,10,at,featured,retained);
 const independentInputs=rows.map(row=>({...row}));
 const recomputed=newsAcquisitionOrder(independentInputs,10,at,new Set(featured),retained.map(row=>({...row})));
 assert.deepEqual(selected.map(row=>row.sourceUrl),recomputed.map(row=>row.sourceUrl));
 assert.equal(selected[0].sourceUrl,rows[19].sourceUrl,'the newly changed strong development gets its leading opportunity');
 assert.ok(!selected.some(row=>row.sourceUrl===rows[0].sourceUrl),'fresh unchanged evidence remains reusable');
 assert.equal(new Set(selected.map(row=>row.sourceUrl)).size,10);
});

test('the full durable pool reaches original verification inside the unchanged acquisition deadline',async t=>{
 const rows=Array.from({length:5000},(_,position)=>candidate(position*1741%5000));
 const byUrl=new Map(rows.map(row=>[row.sourceUrl,row])),requests=[];
 const began=performance.now();let firstOriginalMs=null;
 const result=await discoverNewsWithDiagnostics(async input=>{
  const url=String(input);
  if(url===NEWS_INDEX_URL)return new Response(gal([],now),{headers:{'content-type':'application/rss+xml'}});
  if(firstOriginalMs===null)firstOriginalMs=performance.now()-began;
  requests.push(url);const row=byUrl.get(url);assert.ok(row,'only the unchanged reviewed publisher can be requested');
  return new Response(html(row),{headers:{'content-type':'text/html'}});
 },now,rows,undefined,{...options,deadlineMs:27000,maxArticleRequests:60,concurrency:10,verificationCache:new NewsVerificationCache(),revalidateRetained:true});
 assert.equal(result.diagnostics.totals.pool,5000);
 assert.equal(result.diagnostics.totals.scheduled,60);
 assert.equal(result.diagnostics.totals.attempted,60);
 assert.equal(result.diagnostics.totals.requestAttempts,60);
 assert.equal(result.diagnostics.totals.verifiedNow,60);
 assert.equal(result.diagnostics.totals.deferredBeforeAttempt,0);
 assert.equal(requests.length,60);
 assert.ok(firstOriginalMs!==null);
 t.diagnostic(JSON.stringify({kind:'controlled-full-pool-acquisition',pool:5000,requestBudget:60,deadlineMs:27000,firstOriginalMs:Math.round(firstOriginalMs),elapsedMs:Math.round(performance.now()-began),network:'mocked',productionRecovery:false}));
});

test('each publisher choice uses the category attempts already allocated in this cycle',()=>{
 const make=(host,publisher,category,district)=>({
  sourceUrl:'https://www.'+host+'/'+category+'/acquisition-'+district.toLowerCase(),
  title:category==='technology'?'New artificial intelligence software launches for laptops in district '+district:'Hospitals discuss routine care in district '+district,
  publisher,indexedAt:new Date(now).toISOString(),category,
 });
 const et=make('edweek.org','Education Week','technology','Alpha');
 const eh=make('edweek.org','Education Week','health','Alpha');
 const vt=make('theverge.com','The Verge','technology','Beta');
 const vh=make('theverge.com','The Verge','health','Beta');
 const rows=[et,eh,vt,vh];
 assert.equal(Math.floor(now/NEWS_ACQUISITION_ROTATION_MS)%2,0);
 for(const row of rows){
  assert.equal(sourceLanguage(row.sourceUrl),'en');
  assert.equal(classifyNewsSubject(row.title,row.sourceUrl)?.category,row.category==='technology'?'13000000':'07000000');
  assert.equal(headlineDiscoveryPriority(row.title,row.category),row.category==='technology'?1:0);
 }
 const selected=newsAcquisitionOrder(rows,4,now);
 assert.deepEqual(selected.map(row=>row.sourceUrl),[et.sourceUrl,vh.sourceUrl,eh.sourceUrl,vt.sourceUrl],
  'the second publisher fills health after the first technology attempt, before the next category gap is chosen');
});

test('a saturated durable backlog gives every distinct eligible URL a discovery turn',()=>{
 const offers=(prefix,n,title,section)=>Array.from({length:n},(_,i)=>({
  sourceUrl:'https://www.theguardian.com/'+section+'/'+prefix+'-'+i,title:title(i),publisher:'The Guardian',
  indexedAt:new Date(now).toISOString(),category:section==='technology'?'technology':'health',
 }));
 // Syndicated headlines are intentionally the same. Each distinct original URL still needs a chance to be verified.
 const title='Software updates for all supported devices';
 const checkedUrl='https://www.theguardian.com/technology/already-verified';
 const checked=card(999,{identity:checkedUrl,sourceUrl:checkedUrl,title,publisher:'The Guardian'});
 for(const [limit,sameTitleCount,distinctCount,rounds] of [[2,8,16,24],[8,8,16,24],[60,32,96,16]]){
  const identical=offers('software',sameTitleCount,()=>title,'technology');
  const distinct=offers('care',distinctCount,i=>'Hospital care standards in district '+i,'health');
  const rows=[...identical,...distinct],seen=new Set();
  for(let round=0;round<rounds;round++){
   const order=round%2?rows:[...rows].reverse();
   const selected=newsAcquisitionOrder(order,limit,now+round*NEWS_ACQUISITION_ROTATION_MS,new Set(),[checked],undefined,true);
   assert.equal(selected.length,limit);
   assert.equal(new Set(selected.map(row=>row.sourceUrl)).size,limit);
   for(const row of selected)seen.add(row.sourceUrl);
  }
  assert.deepEqual(seen,new Set(rows.map(row=>row.sourceUrl)),'every URL in a stable crowded queue is offered at budget '+limit);
 }
});

test('repeating RSS eligibility phases visit every original even when the queue length shares a factor with the index cycle',()=>{
 const period=5;
 const cases=[
  ['Spotmedia.ro','https://spotmedia.ro/stiri/tehnologie/controlled-',0],
  ['Descopera','https://www.descopera.ro/stiinta/controlled-',2],
 ];
 const make=(publisher,base,title,category,index)=>({
  publisher,title,category,sourceUrl:base+String(index).padStart(3,'0'),indexedAt:date,
 });
 const always=Array.from({length:10},(_,i)=>make('The Guardian','https://www.theguardian.com/society/controlled-','Hospital care standards in district '+i,'health',i));
 const gated=cases.map(([publisher,base,phase])=>({phase,rows:Array.from({length:5},(_,i)=>
  make(publisher,base,'Software updates for all supported devices','technology',i))}));
 const seen=new Set(),expected=new Set([...always,...gated.flatMap(group=>group.rows)].map(row=>row.sourceUrl));
 for(let round=0;round<period*15;round++){
  const at=now+round*NEWS_ACQUISITION_ROTATION_MS,slot=Math.floor(at/NEWS_ACQUISITION_ROTATION_MS);
  const allowed=[...always,...gated.filter(group=>group.phase===slot%period).flatMap(group=>group.rows)];
  const chosen=newsAcquisitionOrder(allowed,2,at,new Set(),[],undefined,true,period);
  assert.equal(chosen.length,2);
  for(const row of chosen){assert.ok(allowed.includes(row));seen.add(row.sourceUrl);}
 }
 assert.deepEqual(seen,expected);
});

test('publishers without their own fresh stock rotate distinct candidates even in a covered country or with unknown provenance',()=>{
 const make=(host,publisher,section,suffix,title)=>({
  sourceUrl:'https://www.'+host+'/'+section+'/acquisition-'+suffix,
  title,publisher,indexedAt:new Date(now).toISOString(),category:section,
 });
 const healthTitle='Hospitals discuss routine care in district Gamma';
 const healthyCard=(url,publisher)=>({
  ...card(900,{identity:url,sourceUrl:url,publisher,title:healthTitle}),
  topic:'health',sourceIds:['news-health'],
 });
 const other=healthyCard('https://www.theverge.com/health/covered-country','The Verge');
 assert.equal(sourcePublicationContext(other.sourceUrl)?.publisherCountryCode,'US');
 for(const [host,publisher,country] of [['edweek.org','Education Week','US'],['cbc.ca','CBC',null]]){
  const high=make(host,publisher,'technology','zzz','New artificial intelligence software launches for laptops in district Alpha');
  const lowA=make(host,publisher,'health','aaa','Hospitals discuss routine care in district Delta');
  const lowB=make(host,publisher,'health','bbb','Hospitals discuss routine care in district Epsilon');
  const rows=[high,lowA,lowB];
  assert.equal(sourcePublicationContext(high.sourceUrl)?.publisherCountryCode??null,country);
  assert.equal(headlineDiscoveryPriority(high.title,high.category),1);
  assert.equal(headlineDiscoveryPriority(lowA.title,lowA.category),0);
  assert.equal(classifyNewsSubject(high.title,high.sourceUrl)?.category,'13000000');
  const seen=new Set(),own=healthyCard('https://www.'+host+'/health/already-verified',publisher);
  for(let round=0;round<6;round++){
   const at=now+round*NEWS_ACQUISITION_ROTATION_MS,slot=Math.floor(at/NEWS_ACQUISITION_ROTATION_MS);
   const chosen=newsAcquisitionOrder(round%2?rows:[...rows].reverse(),2,at,new Set(),[other],undefined,true);
   assert.equal(chosen.length,2);
   assert.equal(new Set(chosen.map(row=>row.sourceUrl)).size,2);
   const byUrl=[...rows].sort((a,b)=>a.sourceUrl<b.sourceUrl?-1:a.sourceUrl>b.sourceUrl?1:0);
   const expected=slot%2===1?byUrl[Math.floor(slot/2)%byUrl.length]:high;
   assert.equal(chosen[0].sourceUrl,expected.sourceUrl,'the already-budgeted publisher opportunity rotates when the publisher has no fresh stock');
   seen.add(chosen[0].sourceUrl);
   const healthy=newsAcquisitionOrder(rows,2,at,new Set(),[other,own],undefined,true);
   assert.equal(healthy[0].sourceUrl,high.sourceUrl,'a healthy publisher keeps ranked selection');
  }
  assert.deepEqual(seen,new Set(rows.map(row=>row.sourceUrl)));
 }
});

test('stock in one reviewed publisher edition does not suppress acquisition opportunities for another edition',()=>{
 const make=(edition,suffix,category,title)=>({
  sourceUrl:'https://www.france24.com/'+edition+'/acquisition-'+suffix,
  title,publisher:'France 24',indexedAt:new Date(now).toISOString(),category,
 });
 const high=make('en','zzz','technology','New artificial intelligence software launches for laptops in district Alpha');
 const lowA=make('fr','aaa','health','Les hôpitaux discutent de soins dans le district Delta');
 const lowB=make('fr','bbb','health','Les hôpitaux discutent de soins dans le district Epsilon');
 const healthy=(url,publisher)=>({...card(900,{identity:url,sourceUrl:url,publisher,title:'Hospitals discuss routine care in district Gamma'}),topic:'health',sourceIds:['news-health']});
 const en=healthy('https://www.france24.com/en/already-verified','France 24');
 const fr=healthy('https://www.france24.com/fr/already-verified','France 24');
 const rows=[high,lowA,lowB];
 assert.equal(sourceLanguage(high.sourceUrl),'en');
 assert.equal(sourceLanguage(lowA.sourceUrl),'fr');
 assert.equal(headlineDiscoveryPriority(high.title,high.category),1);
 assert.equal(headlineDiscoveryPriority(lowA.title,lowA.category),0);
 const seen=new Set();
 for(let round=0;round<6;round++){
  const at=now+round*NEWS_ACQUISITION_ROTATION_MS,slot=Math.floor(at/NEWS_ACQUISITION_ROTATION_MS);
  const chosen=newsAcquisitionOrder(round%2?rows:[...rows].reverse(),2,at,new Set(),[en],undefined,true);
  assert.equal(chosen.length,2);
  assert.equal(new Set(chosen.map(row=>row.sourceUrl)).size,2);
  const expected=slot%2===1?[lowA,lowB][Math.floor(slot/2)%2]:high;
  assert.equal(chosen[0].sourceUrl,expected.sourceUrl,'the missing reviewed edition gets the existing rotating publisher opportunity');
  seen.add(chosen[0].sourceUrl);
  const stocked=newsAcquisitionOrder(rows,2,at,new Set(),[en,fr],undefined,true);
  assert.equal(stocked[0].sourceUrl,high.sourceUrl,'with stock in both editions the normal headline ranking remains');
 }
 assert.deepEqual(seen,new Set(rows.map(row=>row.sourceUrl)));
 // The multi-edition publisher also gets a bounded opportunity when its
 // healthy edition has more originals than the competing single edition.
 const enSecond=healthy('https://www.france24.com/en/second-verified','France 24');
 const verge=healthy('https://www.theverge.com/health/already-verified','The Verge');
 const other={...high,sourceUrl:'https://www.theverge.com/technology/another-candidate',publisher:'The Verge'};
 const result=newsAcquisitionOrder([...rows,other],2,now+NEWS_ACQUISITION_ROTATION_MS,new Set(),[en,enSecond,verge],undefined,true);
 assert.equal(result.length,2);
 assert.equal(sourceLanguage(result[0].sourceUrl),'fr','healthy stock in another edition cannot raise the missing edition above the competing publisher stock');
});
