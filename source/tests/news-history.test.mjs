import test from 'node:test';
import assert from 'node:assert/strict';
import {HISTORY_DAYS,HISTORY_RETENTION_MS,HISTORY_RIGHTS_GRANTS,activeHistoryRights,historicalNewsDays,historicalNewsDay,captureNewsHistory,selectHistoricalEdition} from '../.build/src/iceo/news-history.js';
import {publicSnapshotDigest} from '../.build/src/iceo/refresh-ledger.js';
import {article,epoch,local,NOW,iso} from './fixtures/news-corpus.mjs';
import {ICEO_SOURCES} from '../.build/src/iceo/registry.js';
import {extract} from '../.build/src/iceo/extract.js';

const H=3600000,D=24*H;
const grant=(patch={})=>({...{id:'controlled-dw-history',revision:1,kind:'global',publisher:'DW',origin:'https://www.dw.com',pathPrefix:'/en/',sourceIds:['news-unclassified'],evidenceUrl:'https://example.com/controlled-history-rights',reviewedAt:iso(NOW-2*D),expiresAt:iso(NOW+20*D),retentionApproved:true,commercialHistoricalDisplayApproved:true,fields:'original-title-link-metadata'},...patch});
const select=(records,date,now=NOW+D,city=null,rights=[grant()])=>selectHistoricalEdition(records,date,now,city,rights);
const globalCard=(id,patch={})=>article(id,{now:NOW,published:NOW-H,...patch});
const rehash=(record,patch)=>{const {digest,...rest}=record;const payload={...rest,...patch};return {...payload,digest:publicSnapshotDigest(payload)};};

test('seven completed days exclude Today and future dates; use real DST and selected timezone boundaries',()=>{
 assert.equal(HISTORY_DAYS,7);
 const march=Date.parse('2026-03-30T12:00:00.000Z'),autumn=Date.parse('2026-10-26T12:00:00.000Z');
 for(const [now,hours,date] of [[march,23,'2026-03-29'],[autumn,25,'2026-10-25']]){
  const days=historicalNewsDays(now,'Europe/Rome');
  assert.equal(days.length,7);assert.equal(days[0].date,date);
  assert.equal((Date.parse(days[0].end)-Date.parse(days[0].start))/H,hours);
  for(let i=1;i<days.length;i++)assert.equal(days[i].end,days[i-1].start);
  assert.equal(historicalNewsDay(days[6].date,now,'Europe/Rome').date,days[6].date);
  assert.equal(historicalNewsDay(new Date(now).toISOString().slice(0,10),now,'Europe/Rome'),null);
 }
 const late=Date.parse('2026-11-22T23:15:00.000Z');
 assert.equal(historicalNewsDays(late,'Europe/Bucharest')[0].date,'2026-11-22');
 assert.equal(historicalNewsDays(late,'UTC')[0].date,'2026-11-21');
 assert.equal(historicalNewsDay('2026-11-14',late,'UTC'),null);
 for(const date of ['2026-02-31','2026-11-23','yesterday',null])assert.equal(historicalNewsDay(date,late,'UTC'),null);
 assert.throws(()=>historicalNewsDays(NaN),/NEWS_HISTORY_CLOCK_INVALID/);
});

test('default deny; only a committed current epoch with explicit scoped archive rights can be projected',()=>{
 const original=globalCard(10),input=epoch([original]),before=JSON.stringify(input);
 assert.equal(HISTORY_RIGHTS_GRANTS.length,1);
 assert.equal(activeHistoryRights(NOW).length,0,'a future review cannot authorize past fixture capture');
 const denied=captureNewsHistory(input,NOW);
 assert.deepEqual([denied.considered,denied.admitted,denied.omitted],[1,0,1]);
 assert.equal(captureNewsHistory(input,NOW,[grant({origin:'https://dw.com'})]).admitted,0);
 assert.equal(captureNewsHistory(input,NOW,[grant({publisher:'Other'})]).admitted,0);
 assert.equal(captureNewsHistory(input,NOW,[grant({pathPrefix:'/de/'})]).admitted,0);
 assert.equal(captureNewsHistory(input,NOW,[grant({sourceIds:['other']})]).admitted,0);
 assert.equal(captureNewsHistory(input,NOW,[grant({expiresAt:iso(NOW)})]).admitted,0);
 assert.equal(captureNewsHistory(input,NOW,[grant({reviewedAt:iso(NOW+1)})]).admitted,0);
 assert.equal(captureNewsHistory(input,NOW,[grant(),grant({id:'overlapping-grant'})]).admitted,0);
 for(const invalid of [grant({commercialHistoricalDisplayApproved:false}),grant({retentionApproved:false}),grant({origin:'https://*.dw.com'}),grant({pathPrefix:'/en/../'}),grant({fields:'full-article'})]){
  assert.throws(()=>captureNewsHistory(input,NOW,[invalid]),/NEWS_HISTORY_RIGHTS_INVALID/);
 }
 for(const invalid of [{...input,publishedAt:null},{...input,digest:'a'.repeat(64)},{...input,publishedAt:iso(NOW+1)}]){
  assert.throws(()=>captureNewsHistory(invalid,NOW,[grant()]),/NEWS_HISTORY_EPOCH_INVALID/);
 }
 assert.throws(()=>captureNewsHistory(input,NOW+H,[grant()]),/NEWS_HISTORY_EPOCH_INVALID/);
 const capture=captureNewsHistory(input,NOW,[grant()]),record=capture.records[0];
 assert.deepEqual([capture.considered,capture.admitted,capture.omitted],[1,1,0]);
 assert.equal(JSON.stringify(input),before);
 assert.equal(record.original.publishedAt,original.date);assert.equal(record.original.sourceCheckedAt,original.observedAt);
 assert.equal(record.original.originalRevision,original.contentHash);
 assert.equal(record.epochDigest,input.digest);
 assert.equal(Date.parse(record.expiresAt),Date.parse(original.date)+HISTORY_RETENTION_MS);
 assert.ok(Object.isFrozen(record.original));assert.ok(Object.isFrozen(record.original.sourceIds));
 assert.equal(Object.hasOwn(record.original,'summary'),false);
 assert.equal(Object.hasOwn(record.original,'sourceState'),false);
});

test('local history needs independent scoped permission and is isolated to the selected city',()=>{
 const localEntry=local(2,{now:NOW,published:NOW-H}),input=epoch([globalCard(11)],[localEntry]);
 const localGrant=grant({id:'controlled-local-history',kind:'local',publisher:'B365',origin:'https://b365.ro',pathPrefix:'/',sourceIds:['bucharest-b365']});
 const rights=[grant(),localGrant],capture=captureNewsHistory(input,NOW,rights);
 assert.deepEqual([capture.considered,capture.admitted,capture.omitted],[3,3,0]);
 assert.equal(captureNewsHistory(input,NOW,[grant()]).admitted,1);
 const records=capture.records,city=select(records,'2026-11-22',NOW+D,'683506',rights);
 assert.equal(city.records.length,3);assert.equal(city.records.filter(record=>record.kind==='local').length,2);
 assert.ok(city.records.filter(record=>record.kind==='local').every(record=>record.cityId==='683506'&&record.sourceEditionLanguage==='ro'));
 assert.equal(select(records,'2026-11-22',NOW+D,null,rights).records.length,1);
 assert.throws(()=>select(records,'2026-11-22',NOW+D,'not-a-city',rights),/NEWS_HISTORY_CITY_INVALID/);
});

test('historical results are always partial or unavailable; preserve dates and enforce current rights and retention',()=>{
 const original=globalCard(12),record=captureNewsHistory(epoch([original]),NOW,[grant()]).records[0];
 const result=select([record],'2026-11-22');
 assert.equal(result.status,'partial');assert.equal(result.records.length,1);
 assert.equal(result.records[0].publishedAt,original.date);assert.equal(result.records[0].sourceCheckedAt,original.observedAt);
 assert.equal(select([],'2026-11-22').status,'unavailable');
 for(const rights of [[],[grant({revision:2})],[grant({expiresAt:iso(NOW+D)})],[grant({pathPrefix:'/de/'})]])assert.equal(select([record],'2026-11-22',NOW+D,null,rights).status,'unavailable');
 assert.equal(select([{...record,original:{...record.original,title:'Forged title'}}],'2026-11-22').records.length,0);
 assert.equal(select([rehash(record,{expiresAt:iso(NOW+30*D)})],'2026-11-22').records.length,0);
 assert.equal(select([rehash(record,{original:{...record.original,summary:'Unauthorized body'}})],'2026-11-22').records.length,0);
 assert.throws(()=>select([record],'2026-11-23'),/NEWS_HISTORY_DATE_INVALID/,'Today must not use the historical projection');
 assert.throws(()=>select([record],'2026-11-14'),/NEWS_HISTORY_DATE_INVALID/);
});

test('resolve latest committed revision before calendar filtering; reject conflicting latest revisions',()=>{
 const priorNow=NOW-13*H,old=globalCard(13,{now:priorNow,published:priorNow-H});
 const prior=captureNewsHistory(epoch([old],[],{now:priorNow,id:'3',revision:3}),priorNow,[grant()]).records[0];
 const newer=globalCard(13),latest=captureNewsHistory(epoch([newer],[],{now:NOW,id:'4',revision:4}),NOW,[grant()]).records[0];
 assert.notEqual(prior.original.publishedAt,latest.original.publishedAt);
 assert.equal(select([prior,latest],'2026-11-21').records.length,0);
 assert.equal(select([prior,latest,latest],'2026-11-22').records.length,1);
 const conflict=rehash(latest,{original:{...latest.original,title:'Conflicting stored title'}});
 assert.equal(select([latest,conflict],'2026-11-22').records.length,0);
 assert.equal(select([latest,prior],'2026-11-22').records.length,1);
});


test('reviewed SAnews pilot admits only its credited original news headlines within the decision window',()=>{
 const approved=HISTORY_RIGHTS_GRANTS[0],now=Date.parse(approved.reviewedAt)+60_000;
 const source=ICEO_SOURCES.find(s=>s.id==='sanews');assert.ok(source);
 assert.equal(approved.evidenceUrl,source.termsUrl);
 assert.equal(approved.publisher,source.publisher);
 assert.deepEqual(approved.sourceIds,['sanews']);
 assert.equal(approved.pathPrefix,'/south-africa/');
 assert.equal(activeHistoryRights(now).length,1);
 assert.equal(activeHistoryRights(Date.parse(approved.expiresAt)).length,0);
 const make=path=>extract('<rss><channel><title>'+source.feed.title+'</title><link>'+source.feed.homeOrigin+'/</link><item><title>Controlled public funding announcement '+path+'</title><link>'+source.feed.homeOrigin+path+'controlled-archive-fixture</link><pubDate>'+new Date(now-H).toUTCString()+'</pubDate><description><![CDATA[<p>Controlled original publisher paragraph.</p>]]></description></item></channel></rss>',source,now).cards;
 const eligible=make('/south-africa/'),feature=make('/features/');
 assert.equal(eligible.length,1);assert.equal(feature.length,1);
 const unrelated=article(913,{now,published:now-H});
 const committed=epoch([...eligible,...feature,unrelated],[],{now});
 const capture=captureNewsHistory(committed,now);
 assert.deepEqual([capture.considered,capture.admitted,capture.omitted],[3,1,2]);
 assert.equal(capture.records[0].original.sourceUrl,eligible[0].sourceUrl);
 assert.equal(capture.records[0].original.title,eligible[0].title);
 assert.equal(capture.records[0].original.attribution,eligible[0].attribution);
 assert.equal(Object.hasOwn(capture.records[0].original,'summary'),false);
 assert.equal(capture.records[0].grantDigest,publicSnapshotDigest(approved));
 const day=historicalNewsDays(now+D,'UTC')[0].date;
 assert.equal(selectHistoricalEdition(capture.records,day,now+D,null).records.length,1);
 assert.equal(selectHistoricalEdition(capture.records,day,now+D,null,[]).records.length,0);
});
