import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {observeBrowseTraffic} from '../scripts/qa-live-reader.mjs';
import {assessReading,availableReadingField,expectedReadings,newsroomQueue} from '../scripts/qa-reading-language.mjs';
import {newsroomRevisionPayload} from '../source/public/newsroom-readings.js';
import {reviewedEvidenceDigest} from '../source/public/reviewed-event-briefs.js';

test('the audit admits only observed locale-matched revisions and compares their two painted fields',async()=>{
 const id='a'.repeat(24),url='https://www.dw.com/en/controlled-article/a-12345678',date=new Date().toISOString();
 const item={key:'article:'+id,kind:'global',card:{id,identity:url,sourceUrl:url,sourceIds:['news-unclassified'],publisher:'DW',
  title:'An English language title',summary:'An English language excerpt.',date,observedAt:date,contentHash:'a'.repeat(64)}};
 const page={items:[item],language:'ro',countryCode:'RO',epoch:'1',revision:1,generatedAt:date};
 const row={key:item.key,url,title:'Titlul articolului verificat în limba română',summary:'Rezumatul descrie publicatia verificata pentru acest test.',
  evidenceSha256:await reviewedEvidenceDigest([item]),evidence:[{url,note:'Synthetic test evidence.'}]};
 row.revision='ro-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24);
 const envelope={version:1,locale:'ro',rows:[row]},bodies=new Map();
 const socket=new EventTarget();
 const emit=(method,params)=>socket.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({method,params})}));
 const traffic=observeBrowseTraffic(socket,async(method,{requestId})=>{
  assert.equal(method,'Network.getResponseBody');return {body:JSON.stringify(bodies.get(requestId)),base64Encoded:false};
 },{NEWS_MAX_RESPONSE_BYTES:1_572_864},()=>false,true);
 async function observe(id,lang,value,status=200){
  const batch=traffic.next();
  bodies.set(id,value);
  const requestUrl='https://www.dlkt.info/api/news-page?view=readings&lang='+lang;
  emit('Network.requestWillBeSent',{requestId:id,request:{url:requestUrl,method:'GET'}});
  emit('Network.responseReceived',{requestId:id,response:{status,mimeType:'application/json'}});
  emit('Network.loadingFinished',{requestId:id,encodedDataLength:200});
  await traffic.settle();
  assert.deepEqual(traffic.entries(batch),[],'catalog traffic cannot displace the actual news page');
  return traffic.readings(batch,lang);
 }
 try{
  assert.equal((await observe('bad-locale','fr',envelope)).catalog,undefined);
  assert.equal((await observe('bad-digest','ro',{...envelope,rows:[{...row,summary:'Un alt rezumat redactat ulterior.'}]})).catalog,undefined);
  assert.equal((await observe('offline','ro',null,503)).catalog,undefined);
  assert.deepEqual((await observe('empty','ro',{...envelope,rows:[]})).catalog.rows,[]);
  const {catalog}=await observe('correct','ro',envelope);
  const expected=await expectedReadings(page,catalog);
  const brief=expected[0].brief;
  assert.ok(brief);
  const shown={key:item.key,title:{text:brief.title,lang:'ro'},titleLang:'ro',summary:{text:brief.summary,lang:'ro'},
   credit:brief.credit,reviewed:brief.revision,sources:[url]};
  const measure=card=>assessReading('ro',expected,{cards:[card],locale:'ro'},1);
  assert.equal(measure(shown).pass,true);
  const beforeRepaint=measure({...shown,title:{text:item.card.title,lang:'en'},titleLang:'en',summary:null,reviewed:null});
  assert.equal(beforeRepaint.pass,false);
  const queue=await newsroomQueue(page,beforeRepaint);
  assert.deepEqual(queue.missing,[{key:item.key,url,sourceUrls:[url],evidenceSha256:row.evidenceSha256,titleStatus:'foreign-original',summaryStatus:'missing'}]);
  assert.deepEqual((await newsroomQueue(page,measure(shown))).missing,[]);
  assert.equal((await expectedReadings({...page,items:[{...item,card:{...item.card,title:'A subsequent source correction'}}]},catalog))[0].brief,null);
 }finally{traffic.close();}
});

test('each reviewed Chinese field carries independent language and script evidence on the catalog and reader paths', async () => {
  // DLKT newsroom copy at 6b286194e61b6b074ac6312883b4d491ceb9a737, for the Finnish summit.
  const readings = {
    'zh-Hans': {title:'芬兰与乌克兰召集峰会，讨论平民避难设施', summary:'芬兰政府表示，12月8日的会议旨在筹集资金，并为支持乌克兰修建避难所的联盟争取更多成员。'},
    'zh-Hant': {title:'芬蘭與烏克蘭召開峰會，討論平民避難設施', summary:'芬蘭政府表示，12月8日的會議旨在籌措資金，並為支持烏克蘭興建避難所的聯盟招募新成員。'},
  };
  const url = 'https://www.euronews.com/2026/12/08/zelenskyy-to-host-defence-summit-in-finland-on-tuesday-finnish-pms-office-says';
  const id = '45d036857e7df45fb24b51f1';
  const date = '2026-12-08T10:00:00.000Z';
  const item = {key:`article:${id}`, kind:'global', card:{id, date, observedAt:date, title:'Finnish government announces civil defence summit',
    summary:'The hosts will discuss support for shelters.', sourceUrl:url, publisher:'Euronews', contentHash:'1'.repeat(64)}};
  for (const [locale, copy] of Object.entries(readings)) {
    const other = readings[locale === 'zh-Hans' ? 'zh-Hant' : 'zh-Hans'];
    const foreign = 'The government has released a report on the meeting.';
    for (const [title, summary, titleStatus, summaryStatus] of [
      [copy.title, copy.summary, 'reviewed','reviewed'],
      [other.title, other.summary, 'unverified-language','unverified-language'],
      [copy.title, other.summary, 'reviewed','unverified-language'],
      ['市政府今天公布交通方案', copy.summary, 'unverified-language','reviewed'],
      [copy.title, copy.summary + foreign, 'reviewed','unverified-language'],
      [copy.title, copy.summary + 'のことです', 'reviewed','unverified-language'],
      [copy.title, copy.summary + (locale === 'zh-Hans' ? '議' : '议'), 'reviewed','unverified-language'],
      [copy.title, '', 'reviewed','missing'],
      [copy.title, copy.title, 'reviewed','repeated-title'],
    ]) {
      const page = {items:[item], language:locale, countryCode:'FI'};
      const row = {key:item.key, url, title, summary, evidenceSha256:await reviewedEvidenceDigest([item]), evidence:[{url,note:'Test replay of the newsroom and original pairing.'}]};
      row.revision = locale + '-' + createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24);
      const catalog = {version:1, locale, rows:[row]};
      const [expected] = await expectedReadings(page, catalog, Date.parse(date));
      const shown = {key:item.key, title:{text:title, lang:locale}, titleLang:locale, summary:{text:summary,lang:locale},
        credit:expected.brief.credit, reviewed:row.revision, sources:[url]};
      assert.deepEqual(['title','summary'].map(field => availableReadingField(expected,field,locale)), [titleStatus,summaryStatus]);
      const assess = (record, card) => assessReading(locale,[record],{locale,cards:[card]});
      const result = assess(expected,shown);
      assert.deepEqual([result.rows[0].title,result.rows[0].summary], [titleStatus,summaryStatus]);
      assert.equal(result.pass,titleStatus === 'reviewed' && summaryStatus === 'reviewed');
      assert.equal(assess(expected,{...shown,reviewed:'stale-revision'}).pass,false);
      assert.equal(assess(expected,{...shown,sources:['https://example.org/other']}).pass,false);
      const [expired] = await expectedReadings(page,catalog,Date.parse(date)+3_600_000);
      assert.equal(expired.brief,null);
      assert.equal(assess(expired,shown).pass,false);
      const revised = {...item, card:{...item.card, contentHash:'2'.repeat(64)}};
      assert.equal((await expectedReadings({...page,items:[revised]},catalog,Date.parse(date)))[0].brief,null);
    }
  }
});
