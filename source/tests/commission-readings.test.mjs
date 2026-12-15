import test from 'node:test';
import assert from 'node:assert/strict';
import {commissionFeed,withCommissionReadings} from '../.build/src/iceo/commission-readings.js';
import {validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {handleNewsPage} from '../.build/api/news-page.js';
import {NOW,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';

const id='ip_26_19';
const date=new Date(NOW-60_000).toUTCString();
const original={locale:'en',title:'The Commission adopted the funding decision for European schools',
  summary:'The funding programme will help teachers and students buy new learning materials for their schools.'};
const translated={locale:'ro',title:'Comisia Europeană a aprobat luni finanțarea pentru școlile din oraș',
  summary:'Profesorii și elevii pot folosi fondurile acordate pentru a cumpăra materiale didactice noi pentru școlile lor.'};
const root='https://ec.europa.eu/commission/presscorner/detail/';
const licence='https://creativecommons.org/licenses/by/4.0/';
function item({locale,title,summary,id:code=id,date:stamp=date,guid}){
  const link=root+locale+'/'+code;
  return '<item><title>'+title+'</title><link>'+link+'</link><guid>'+(guid??link)+'</guid><pubDate>'+stamp+'</pubDate><description>'+summary+'</description></item>';
}
function channel(locale,entries){
  return '<rss version="2.0"><channel><title>Press releases - RSS</title><link>https://ec.europa.eu/commission/presscorner/api/rss?language='+
    locale+'&amp;pagesize=50&amp;pagenumber=0</link><language>'+locale.toUpperCase()+'</language><copyright>Copyright European Commission DG COMM</copyright>'+
    entries.map(item).join('')+'</channel></rss>';
}
const clock=()=>NOW;
const listing=commissionFeed(channel('en',[original]),'en',NOW).get(id);
const page={language:'ro',expiresAt:new Date(NOW+3_600_000).toISOString(),items:[{kind:'global',card:listing,key:'article:'+listing.id}]};
function network(english,regional){
  const calls=[];
  const fetcher=async (input,options)=>{
    const url=new URL(input),locale=url.searchParams.get('language');
    assert.equal(url.href,'https://ec.europa.eu/commission/presscorner/api/rss?language='+locale+'&pagesize=50&pagenumber=0');
    assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
    assert.deepEqual(Object.keys(options.headers),['Accept']);
    calls.push(locale);
    return new Response(channel(locale,locale==='en'?english:regional),{headers:{'content-type':'application/rss+xml'}});
  };
  return {calls,fetcher};
}
test('normal public news API serves the publisher version, preserving article, revision, order and original URL',async()=>{
  const service=new NewsPageService(new CorpusMemoryStore([epoch([listing])]),'fixture-publisher-reader-'.repeat(4),clock);
  const {calls,fetcher}=network([original],[{...translated,summary:'European Commission Comunicat Brussels, 22 Nov 2026 '+translated.summary}]);
  const response={setHeader(){},end(value){this.body=value;}};
  const legacy={setHeader(){},end(value){this.body=value;}};
  await handleNewsPage({url:'/api/news-page?lang=ro&sourceScope=all',method:'GET',headers:{}},legacy,service,clock,fetcher);
  assert.equal(legacy.statusCode,200);assert.equal('publisherReading' in JSON.parse(legacy.body).items[0],false);
  assert.deepEqual(calls,[],'an older browser does not fetch data it cannot display');
  await handleNewsPage({url:'/api/news-page?lang=ro&sourceScope=all&readingFields=1',method:'GET',headers:{cookie:'fixture'}},response,service,clock,fetcher);
  assert.equal(response.statusCode,200,response.body);const result=JSON.parse(response.body);
  assert.equal(result.items.length,1);const row=result.items[0];
  assert.deepEqual(row.publisherReading,{locale:'ro',title:translated.title,summary:translated.summary,url:root+'ro/'+id,
    credit:'European Commission',licenseUrl:licence,originalId:listing.id,originalRevision:listing.contentHash});
  assert.equal(row.card.sourceUrl,listing.sourceUrl);assert.equal(result.articleTotal,1);assert.equal(validNewsPage(result,NOW),true);
  for(const change of [{originalRevision:'f'.repeat(64)},{url:root+'ro/ip_26_999'},{credit:'Independent newsroom'},{locale:'de'},{licenseUrl:'https://example.org'}]){
    assert.equal(validNewsPage({...result,items:[{...row,publisherReading:{...row.publisherReading,...change}}]},NOW),false);
  }
  assert.deepEqual(calls.sort(),['en','ro']);
});

test('readingFields3 inherits the verified publisher pair and mode2 editorial delivery without provider work',async()=>{
  const service=new NewsPageService(new CorpusMemoryStore([epoch([listing])]),'fixture-publisher-reader-'.repeat(4),clock);
  const {calls,fetcher}=network([original],[translated]);let catalogues=0;
  const load=async(input,options)=>{
    if(String(input).startsWith('https://raw.githubusercontent.com/')){
      catalogues++;assert.equal(input,'https://raw.githubusercontent.com/razvannitu-glitch/dlkt-info/refs/heads/dlkt-newsroom/readings/ro.json');
      return new Response(JSON.stringify({version:1,locale:'ro',rows:[]}),{headers:{'content-type':'application/json'}});
    }
    return fetcher(input,options);
  };
  const response={setHeader(){},end(value){this.body=value;}};
  await handleNewsPage({url:'/api/news-page?lang=ro&sourceScope=all&readingFields=3',method:'GET',headers:{}},response,service,clock,load,null);
  assert.equal(response.statusCode,200,response.body);const result=JSON.parse(response.body);
  assert.ok(validNewsPage(result,NOW));assert.equal(result.items[0].editorialReading,null);
  assert.equal(result.items[0].publisherReading.title,translated.title);assert.equal(result.items[0].publisherReading.summary,translated.summary);
  assert.deepEqual(result.items[0].card,listing);assert.deepEqual(calls.sort(),['en','ro']);assert.equal(catalogues,1);
});

test('wrong edition, same-time other document, unconfirmed fields, changed revision and incomplete readings keep the original',async()=>{
  const targetCases=[[{...translated,locale:'en'}],[{...translated,id:'ip_26_20'}],[{...translated,date:new Date(NOW-120_000).toUTCString()}],
    [{...translated,guid:root+'ro/ip_26_20'}],[{...translated,title:original.title}],[{...translated,summary:original.summary}],
    [{...translated,summary:translated.title+'.'}],[{...translated,summary:'European Commission Comunicat Brussels, 22 Nov 2026 '+translated.title}],
    [{...translated,summary:'Informații suplimentare.'}],[{...translated,summary:translated.summary.slice(0,-1)+'...'}],
    [{...translated,title:'The council released a new report about investment plans for schools and teachers'}],
    [{...translated,summary:'Ministers were asked about fiscal policy before the meeting in the national parliament.'}],
    [translated,translated],[]];
  for(const candidates of targetCases){
    const {fetcher}=network([original],candidates);
    assert.equal(await withCommissionReadings(page,fetcher,clock),page,JSON.stringify(candidates));
  }
  for(const english of [[{...original,title:original.title+' today'}],[original,original],[]]){
    assert.equal(await withCommissionReadings(page,network(english,[translated]).fetcher,clock),page);
  }
});

test('one public fetch per locale is shared until its lease ends; a later correction is read; outages preserve the edition',async()=>{
  let now=NOW;const targets=[translated];const {calls,fetcher}=network([original],targets);
  const read=()=>withCommissionReadings(page,fetcher,()=>now);
  const pair=await Promise.all([read(),read()]);assert.deepEqual(calls.sort(),['en','ro']);assert.deepEqual(pair[0],pair[1]);
  const corrected={...translated,summary:'Autoritățile au publicat astăzi condițiile actualizate pentru școlile care solicită finanțare în această perioadă.'};
  targets[0]=corrected;now+=301_000;assert.equal((await read()).items[0].publisherReading.summary,corrected.summary);assert.equal(calls.length,4);
  for(const action of [async()=>new Response('[]',{headers:{'content-type':'application/json'}}),
    async()=>new Response('x',{headers:{'content-type':'text/xml','content-length':'9999999'}}),
    async()=>{throw Error('publisher unavailable');}]){
    assert.equal(await withCommissionReadings(page,action,clock),page);
  }
});

test('irrelevant editions, grouped or expired material, and near-expiry pages never fetch external content',async()=>{
  const unavailable=()=>assert.fail('unexpected outbound call');
  for(const change of [{language:'ja'},{language:'en'},{expiresAt:new Date(NOW+100).toISOString()},
    {items:[{...page.items[0],story:{}}]},{items:[{...page.items[0],card:{...listing,licenseUrl:'https://example.org'}}]}]){
    const edition={...page,...change};assert.equal(await withCommissionReadings(edition,unavailable,clock),edition);
  }
  assert.equal(await withCommissionReadings(page,unavailable,()=>Date.parse('2027-02-22T00:00:00Z')),page);
});
