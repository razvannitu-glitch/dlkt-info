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
 async function observe(id,lang,value,status=200,suffix=''){
  const batch=traffic.next();
  bodies.set(id,value);
  const requestUrl='https://www.dlkt.info/api/news-page?view=readings&lang='+lang+suffix;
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
  for(const [id,suffix] of [['invalid-prepared','&prepared=0'],['duplicated-prepared','&prepared=1&prepared=1'],['unknown-field','&other=1']]){
   const rejected=await observe(id,'ro',envelope,200,suffix);
   assert.equal(rejected.error,'LIVE_NEWSROOM_REQUEST_INVALID');assert.equal(rejected.catalog,undefined);
  }
  assert.deepEqual((await observe('prepared','ro',envelope,200,'&prepared=1')).catalog,envelope);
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

test('the modern audit binds attached fields to the original and locale without substituting a legacy row',async()=>{
 const id='b'.repeat(24),url='https://www.dw.com/en/controlled-article/a-12345679',date=new Date().toISOString();
 const item={key:'article:'+id,kind:'global',card:{id,identity:url,sourceUrl:url,sourceIds:['news-unclassified'],publisher:'DW',
  title:'An English language title',summary:'An English language excerpt.',date,observedAt:date,contentHash:'b'.repeat(64)}};
 const row={key:item.key,url,title:'Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.',
  summary:'Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.',
  evidenceSha256:await reviewedEvidenceDigest([item]),evidence:[{url,note:'Controlled synthetic evidence for language acceptance.'}]};
 const resign=value=>({...value,revision:'ro-'+createHash('sha256').update(newsroomRevisionPayload(value)).digest('hex').slice(0,24)});
 const valid=resign(row),receipt={locale:'ro',row:valid},catalogue={version:1,locale:'ro',rows:[valid]};
 const page={items:[{...item,editorialReading:receipt}],language:'ro',countryCode:'RO'};
 const [expected]=await expectedReadings(page,null);
 assert.equal(expected.brief?.revision,valid.revision);
 const visible={key:item.key,title:{text:valid.title,lang:'ro'},titleLang:'ro',summary:{text:valid.summary,lang:'ro'},
  credit:expected.brief.credit,reviewed:valid.revision,sources:[url]};
 assert.equal(assessReading('ro',[expected],{locale:'ro',cards:[visible]}).pass,true);
 for(const variant of [
  {...item,editorialReading:null},
  {...item,editorialReading:{...receipt,row:{...valid,revision:'ro-'+'0'.repeat(24)}}},
  {...item,card:{...item.card,title:'A subsequent source correction'},editorialReading:receipt},
  {...item,editorialReading:{...receipt,row:resign({...row,summary:'Local residents will receive additional public transport services under the new investment programme.'})}},
  {...item,editorialReading:{...receipt,locale:'fr'}},
 ]){
  const [unavailable]=await expectedReadings({...page,items:[variant]},catalogue);
  assert.equal(unavailable.brief,null);
  assert.equal(assessReading('ro',[unavailable],{locale:'ro',cards:[visible]}).pass,false);
 }
});

test('a retained page uses only the explicitly selected language catalog without relabeling its transport evidence',async()=>{
 const date=new Date().toISOString(),url='https://www.dw.com/en/controlled-language/a-12345680',id='e'.repeat(24);
 const item={key:'article:'+id,kind:'global',card:{id,identity:url,sourceUrl:url,sourceIds:['news-unclassified'],publisher:'DW',date,observedAt:date,
  contentHash:'e'.repeat(64),title:'The city council published its next meeting agenda',summary:'The council invited local representatives to discuss public transport at the next meeting.'},editorialReading:null};
 const raw={key:item.key,url,title:'The local council approved a new public transport plan after a lengthy public debate.',
  summary:'Residents will receive additional public transport services under the new investment programme, which the council published on Monday.',
  evidenceSha256:await reviewedEvidenceDigest([item]),evidence:[{url,note:'Controlled synthetic evidence for a selected-language reading.'}]};
 const row={...raw,revision:'en-'+createHash('sha256').update(newsroomRevisionPayload(raw)).digest('hex').slice(0,24)};
 const catalog={version:1,locale:'en',rows:[row]},page={language:'ro',countryCode:'RO',items:[item]};
 const before=JSON.stringify(page),[expected]=await expectedReadings(page,catalog,Date.now(),'en');
 assert.equal(expected.brief?.revision,row.revision);assert.equal(expected.prepared,null);
 for(const unavailable of [undefined,null,{...catalog,locale:'ro'},{...catalog,rows:[]}])assert.equal((await expectedReadings(page,unavailable,Date.now(),'en'))[0].brief,null);
 assert.equal((await expectedReadings(page,catalog,Date.now(),'ro'))[0].brief,null,'an attached null remains authoritative for its own transport language');
 const corrected={...page,items:[{...item,card:{...item.card,contentHash:'f'.repeat(64)}}]};
 assert.equal((await expectedReadings(corrected,catalog,Date.now(),'en'))[0].brief,null);
 const queue=await newsroomQueue(page,{rows:[{key:item.key,title:'missing',summary:'missing'}]},undefined,'en');
 assert.equal(queue.locale,'en');assert.equal(page.language,'ro');assert.equal(JSON.stringify(page),before);
 await assert.rejects(expectedReadings(page,catalog,Date.now(),'made-up'),/READING_LOCALE_INVALID/);
});

test('reviewed Swahili pairs require independent language, exact visible copy and source evidence on load and language change',async()=>{
 const id='c'.repeat(24),url='https://www.dw.com/en/controlled-language/a-12345681',date=new Date().toISOString();
 const item={key:'article:'+id,kind:'global',card:{id,identity:url,sourceUrl:url,sourceIds:['news-unclassified'],publisher:'DW',
  title:'All matches will be shown live in the United States',date,observedAt:date,contentHash:'c'.repeat(64)}};
 const raw={key:item.key,url,evidenceSha256:await reviewedEvidenceDigest([item]),evidence:[{url,note:'Controlled test of language evidence.'}],
  title:'Wateja wa Netflix nchini Marekani wataweza kufuatilia mechi zote za kombe la dunia la soka mwaka 2030 na 2034',
  summary:'Mechi zote 104 za kila toleo zitaonyeshwa moja kwa moja kwa wateja wote. Kwa mujibu wa shirikisho la soka duniani, haki za matangazo kwa Kiingereza na Kihispania nchini Marekani ni za Netflix pekee.'};
 const sign=value=>({...value,revision:'sw-'+createHash('sha256').update(newsroomRevisionPayload(value)).digest('hex').slice(0,24)});
 const row=sign(raw);
 for(const language of ['sw','ro']){
  const observe=async(copy,base=item)=>{
   const receipt=language==='sw'?{locale:'sw',row:copy}:null;
   const page={items:[{...base,editorialReading:receipt}],language,countryCode:'RO'};
   const catalog=receipt?null:{version:1,locale:'sw',rows:[copy]};
   return (await expectedReadings(page,catalog,Date.now(),'sw'))[0];
  };
  const expected=await observe(row);
  assert.equal(expected.brief?.revision,row.revision,language);
  const card={key:item.key,title:{text:row.title,lang:'sw'},titleLang:'sw',summary:{text:row.summary,lang:'sw'},
   credit:expected.brief.credit,reviewed:row.revision,sources:[url]};
  const check=value=>assessReading('sw',[expected],{cards:[value],locale:'sw'},1).pass;
  assert.equal(check(card),true);
  assert.equal(check({...card,summary:{text:'A different summary.',lang:'sw'}}),false);
  for(const field of ['title','summary']){
   assert.equal((await observe(sign({...raw,[field]:'This is an English report about the football championship.'}))).brief,null);
  }
  assert.equal((await observe(row,{...item,card:{...item.card,contentHash:'d'.repeat(64)}})).brief,null);
 }
});
