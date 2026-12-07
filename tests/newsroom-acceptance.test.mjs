import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {observeBrowseTraffic} from '../scripts/qa-live-reader.mjs';
import {assessReading,expectedReadings,newsroomQueue} from '../scripts/qa-reading-language.mjs';
import {newsroomRevisionPayload} from '../source/public/newsroom-readings.js';
import {reviewedEvidenceDigest} from '../source/public/reviewed-event-briefs.js';

test('the audit admits only observed locale-matched revisions and compares their two painted fields',async()=>{
 const id='a'.repeat(24),url='https://www.dw.com/en/controlled-article/a-12345678',date=new Date().toISOString();
 const item={key:'article:'+id,kind:'global',card:{id,identity:url,sourceUrl:url,sourceIds:['news-unclassified'],publisher:'DW',
  title:'An English language title',summary:'An English language excerpt.',date,observedAt:date,contentHash:'a'.repeat(64)}};
 const page={items:[item],language:'ro',countryCode:'RO',epoch:'1',revision:1,generatedAt:date};
 const row={key:item.key,url,title:'Titlul articolului verificat in limba romana',summary:'Rezumatul descrie publicatia verificata pentru acest test.',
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
