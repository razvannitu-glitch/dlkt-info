import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {findCity} from '../.build/src/local/cities.js';
import {newsCard} from '../.build/src/local/service.js';
import {validLocalNewsArticle,NEWS_CHECK_MS} from '../.build/src/local/news-policy.js';
import {newsroomRevisionPayload} from '../.build/src/iceo/newsroom-readings.js';
import {NewsroomEditionReadings,reviewedEvidenceDigest} from '../.build/src/iceo/reviewed-event-briefs.js';
import {reviewedBriefForCurrentSources} from '../.build/src/iceo/news-story-browser.js';

const city=findCity('683506');
const evidence=JSON.parse(readFileSync(new URL('./evidence/buletin-civic-subject-20261218.json',import.meta.url),'utf8'));
const original=evidence.find(entry=>entry.card.title.startsWith('Biroul Cetățeanului'));
const firstExpiry=Date.parse(original.card.news.validUntil),iso=t=>new Date(t).toISOString();
const now=firstExpiry-15_000;
function rechecked(time=now){
 const news={...structuredClone(original.card.news),checkedAt:iso(time),validUntil:iso(time+NEWS_CHECK_MS)};
 return newsCard(news,city);
}
async function fixture(t,{approved=true,until=firstExpiry+3_600_000}={}){
 const card=structuredClone(original.card),item={kind:'local',key:'local:'+card.id,category:'11000000',card};
 const row={key:item.key,url:card.sourceUrl,evidenceSha256:await reviewedEvidenceDigest([item]),
  title:'Locuitorii Sectorului 1 pot plăti taxele la biroul mobil din zona Pieței Romane',
  summary:'Biroul mobil al primăriei ajunge în zona Pieței Romane pe 18 și 21 decembrie.',
  evidence:[{url:card.sourceUrl,note:'Relatarea publicată de Buletin de București.'}]};
 row.revision='ro-'+createHash('sha256').update(newsroomRevisionPayload(row)).digest('hex').slice(0,24);
 item.editorialReading=approved?{locale:'ro',row}:null;
 const page={epoch:original.epoch,revision:1,language:'ro',cityId:city.id,countryCode:'RO',sourceScope:'all',
  generatedAt:original.generatedAt,startedAt:original.generatedAt,expiresAt:iso(firstExpiry),editionExpiresAt:iso(until),
  positionLease:true,period:'recent',filter:'all',items:[item]};
 const reader=new NewsroomEditionReadings(async()=>({version:1,locale:'en',rows:[]}),()=>{});
 t.after(()=>reader.reset());
 for(let i=0;i<100&&reader.sync(page,page.items,'ro')==='pending';i++)await delay(2);
 assert.equal(reader.reading(item,'ro',now)?.revision,approved?row.revision:undefined);
 const displayed=time=>reviewedBriefForCurrentSources(item,page,{item,edition:page},'ro',time,reader.reading,row.revision);
 return {reader,item,row,page,displayed};
}
test('a later check of the identical Buletin article preserves the displayed approved title across pagination',async t=>{
 const {reader,item,row,page,displayed}=await fixture(t);
 const fresh=rechecked(),before=JSON.stringify([page,fresh]);
 assert.ok(validLocalNewsArticle(fresh.news,city,now));
 assert.equal(displayed(firstExpiry-1)?.title,row.title);
 assert.equal(reader.renewLocalEvidence(item,fresh,city,now),true);
 reader.sync(page,page.items,'ro');
 assert.equal(displayed(firstExpiry+15_000)?.title,row.title);
 assert.equal(displayed(firstExpiry+15_000)?.summary,row.summary);
 assert.equal(displayed(firstExpiry+15_000)?.revision,row.revision);
 assert.equal(reader.reading(item,'en',firstExpiry+15_000),null);
 assert.equal(displayed(Date.parse(fresh.validTo)),null);
 assert.equal(JSON.stringify([page,fresh]),before,'the signed page and the new local snapshot stay unmodified');
});
test('a displayed reading still expires without an authentic later matching observation',async t=>{
 const {reader,item,displayed}=await fixture(t);
 assert.ok(displayed(firstExpiry-1));
 assert.equal(displayed(firstExpiry),null);
 for(const change of [
  c=>{c.news.url+='other/';c.sourceUrl=c.news.url;},c=>{c.sourceUrl+='other/';},
  c=>{c.news.title+=' azi';c.title=c.news.title;},c=>{c.news.summary+=' Detalii.';c.text=c.news.summary;},
  c=>{c.news.byline='By Another Reporter';},c=>{c.news.attribution+='!';},
  c=>{c.news.publisher='Another publisher';c.publisher=c.news.publisher;},
  c=>{c.news.cityId='1850147';},c=>{c.news.publishedAt=iso(now-99_000);},
  c=>{c.news.id=c.news.id.slice(0,-1)+'a';c.id=c.news.id;},
  c=>{c.news.validUntil=iso(now+NEWS_CHECK_MS+5000);c.validTo=c.news.validUntil;},
  c=>{c.validTo=iso(now+NEWS_CHECK_MS+5000);},c=>{c.news.checkedAt=iso(now-1000);}
 ]){
  const fresh=rechecked();change(fresh);
  assert.equal(reader.renewLocalEvidence(item,fresh,city,now),false,String(change));
 }
 for(const time of [Date.parse(item.card.checkedAt),now-NEWS_CHECK_MS,now+60_000]){
  assert.equal(reader.renewLocalEvidence(item,rechecked(time),city,now),false);
 }
 assert.equal(reader.renewLocalEvidence(item,rechecked(),findCity('1850147'),now),false);
 assert.equal(reader.renewLocalEvidence(structuredClone(item),rechecked(),city,now),false);
 assert.equal(displayed(firstExpiry),null);
});
test('a fresh local snapshot cannot authorize absent copy, an expired edition or a superseded language',async t=>{
 const absent=await fixture(t,{approved:false});
 assert.equal(absent.reader.renewLocalEvidence(absent.item,rechecked(),city,now),false);
 const ended=await fixture(t,{until:firstExpiry});
 assert.equal(ended.reader.renewLocalEvidence(ended.item,rechecked(),city,firstExpiry),false);
 const other=await fixture(t);
 other.reader.sync(other.page,[other.item],'en');
 assert.equal(other.reader.renewLocalEvidence(other.item,rechecked(),city,now),false);
 assert.equal(other.reader.reading(other.item,'ro',firstExpiry),null);
});
