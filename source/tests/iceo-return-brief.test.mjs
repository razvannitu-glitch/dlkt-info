import test from 'node:test';import assert from 'node:assert/strict';
import {selectReturnBrief,nextReturnDelay} from '../.build/src/iceo/return-brief.js';
import {captureCheckpoint} from '../.build/src/iceo/comparison.js';
const now=Date.parse('2026-11-17T14:00:00Z'),stamp=new Date(now).toISOString(),rev='11111111-1111-4111-8111-111111111111';
const card={id:'a'.repeat(24),identity:'one',title:'World listing',topic:'world',kind:'publication',sourceUrl:'https://www.gov.uk/government/news/example',publisher:'Publisher',sourceIds:['world'],date:'2026-11-16',dateLabel:'Published',observedAt:stamp,contentHash:'b'.repeat(64),boundary:'Source listing only.',deadline:null,version:null,attribution:'Publisher',sourceState:'verified'};
const source={id:'world',label:'World source',publisher:'Publisher',topic:'world',state:'verified',checkedAt:stamp,verifiedAt:stamp,count:1,rejected:0,error:null,retryAt:null,scope:'Recent listings',termsUrl:'https://www.gov.uk/help/terms-conditions',windowed:true};
const snap=(cards=[card],sources=[{...source,count:cards.length}])=>({version:'iceo-primary-mesh-1',product:'dlkt-info',productVersion:'0.9.33',mode:'current-official-records',generatedAt:stamp,state:'ready',sources,cards,conflictCount:0,duplicateCount:0,deltaAvailable:false,scheduledDelivery:false,accountPersistence:false,coverage:['world']});
const baseline=()=>captureCheckpoint(snap(),now,rev);
test('return setup needs an explicit checkpoint and never invents counts',()=>{assert.equal(selectReturnBrief(null,snap(),now,true).state,'setup');assert.equal(selectReturnBrief(null,snap(),now,true).comparison,null);});
test('return unchanged is scoped, bounded, immutable and metadata only',()=>{const b=baseline(),before=JSON.stringify(b),r=selectReturnBrief(b,snap([{...card,contentHash:'c'.repeat(64)}]),now,true);assert.equal(r.state,'complete');assert.equal(r.newCount,0);assert.equal(r.updatedCount,0);assert.deepEqual(r.topics,['world']);assert.equal(JSON.stringify(b),before);});
test('return separates older new-to-check publications from updated metadata',()=>{const r=selectReturnBrief(baseline(),snap([{...card,title:'Corrected'},{...card,id:'c'.repeat(24),identity:'two',date:'2024-01-01'}]),now,true);assert.equal(r.newCount,1);assert.equal(r.updatedCount,1);assert.equal(r.highlights[1].card.date,'2024-01-01');assert.deepEqual(r.highlights[0].changes,[{field:'title',before:card.title,after:'Corrected'}]);});
test('return highlights are finite and deterministic',()=>{const cards=Array.from({length:8},(_,i)=>({...card,id:i.toString(16).repeat(24),identity:'extra'+i}));const r=selectReturnBrief(baseline(),snap(cards),now,true);assert.equal(r.newCount,8);assert.equal(r.highlights.length,3);assert.deepEqual(r.highlights.map(c=>c.card.id),[0,1,2].map(i=>i.toString().repeat(24)));});
test('return failed refresh never claims no changes despite retained snapshot',()=>{const r=selectReturnBrief(baseline(),snap(),now,false);assert.equal(r.state,'unavailable');assert.equal(r.comparison,null);});
test('return expired, future, incoherent and changed-coverage sources fail closed',()=>{for(const patch of [{verifiedAt:new Date(now-3600001).toISOString()},{verifiedAt:new Date(now+300001).toISOString()},{scope:'Other scope'},{count:7},{state:'unavailable',error:'OFFLINE',verifiedAt:null}])assert.equal(selectReturnBrief(baseline(),snap([card],[{...source,...patch}]),now,true).state,'unavailable');});
test('return clock reversal and malformed checkpoints are explicit',()=>{assert.equal(selectReturnBrief(baseline(),snap(),now-300001,true).state,'unavailable');assert.equal(selectReturnBrief({...baseline(),revision:'bad'},snap(),now,true).state,'invalid');});
test('return missing feed entries are not removal cards',()=>{const r=selectReturnBrief(baseline(),snap([]),now,true);assert.equal(r.state,'complete');assert.equal(r.newCount+r.updatedCount,0);});
test('return excluded records keep partial status',()=>{const r=selectReturnBrief(baseline(),{...snap([card],[{...source,state:'partial',rejected:2}]),state:'partial'},now,true);assert.equal(r.state,'partial');assert.equal(r.comparison.comparableSources,1);});
test('return uses saved public topics and excludes a newly added interest',()=>{const extra={...card,id:'d'.repeat(24),identity:'science',topic:'science',kind:'publication',sourceIds:['science']};const r=selectReturnBrief(baseline(),snap([card,extra],[source,{...source,id:'science',topic:'science'}]),now,true);assert.deepEqual(r.topics,['world']);assert.equal(r.newCount,0);});
const notice=(deadline,title='Contract notice: example',id='e')=>({...card,id:id.repeat(24),identity:id,topic:'opportunities',kind:'procurement-notice',title,deadline,sourceIds:['tenders']});
const notices=(cards)=>snap(cards,[{...source,id:'tenders',topic:'opportunities',count:cards.length}]);
test('return deadlines exclude expired, award, cancelled and unconfirmed and cap at three',()=>{const items=[notice('2026-11-16','Contract notice: expired','1'),notice('2026-11-17',undefined,'2'),notice('2026-11-24',undefined,'3'),notice('2026-11-25',undefined,'4'),notice('2026-11-18','Contract award notice: award','5'),notice('2026-11-18','Contract cancellation: cancelled','6'),notice(null,undefined,'7'),notice('2026-11-18',undefined,'8'),notice('2026-11-19',undefined,'9')];const s=notices(items),b=captureCheckpoint(s,now,rev),r=selectReturnBrief(b,s,now,true);assert.deepEqual(r.deadlines.map(c=>c.deadline),['2026-11-17','2026-11-18','2026-11-19']);});
test('return deadline boundary uses the publisher-region day around midnight',()=>{const time=Date.parse('2026-11-17T23:30:00Z'),s=notices([notice('2026-11-17',undefined,'1'),notice('2026-11-18',undefined,'2'),notice('2026-11-25',undefined,'3'),notice('2026-11-26',undefined,'4')]);s.sources=s.sources.map(x=>({...x,verifiedAt:new Date(time).toISOString()}));const b=captureCheckpoint(s,time,rev),r=selectReturnBrief(b,s,time,true);assert.deepEqual(r.deadlines.map(c=>c.deadline),['2026-11-18','2026-11-25']);});
test('return deadline list is suppressed if any selected source cannot be freshly checked',()=>{const c=notice('2026-11-18'),s=notices([c]),b=captureCheckpoint({...s,sources:[...s.sources,{...s.sources[0],id:'other',count:0}]},now,rev),r=selectReturnBrief(b,{...s,state:'partial',sources:[...s.sources,{...s.sources[0],id:'other',state:'unavailable',error:'OFFLINE',verifiedAt:null,count:0}]},now,true);assert.equal(r.state,'partial');assert.deepEqual(r.deadlines,[]);});

test('return legacy software remains stored but mixed public scope is explicitly partial',()=>{const extra={...card,id:'f'.repeat(24),identity:'software',topic:'technology',kind:'software-release',sourceIds:['software']};const s=snap([card,extra],[source,{...source,id:'software',topic:'technology'}]),b=captureCheckpoint(s,now,rev),r=selectReturnBrief(b,s,now,true);assert.equal(r.state,'partial');assert.equal(r.omittedLegacy,true);assert.deepEqual(r.topics,['world']);assert.equal(b.records.length,2);});
test('return unsupported legacy-only saved scope needs new interests without deleting baseline',()=>{const c={...card,topic:'technology',kind:'software-release'},s=snap([c],[{...source,topic:'technology'}]),b=captureCheckpoint(s,now,rev);assert.equal(selectReturnBrief(b,s,now,true).state,'invalid');assert.equal(b.records.length,1);});
test('return expiry includes sources outside the discovery selection and exact inclusive boundary',()=>{const s=snap([card],[{...source,verifiedAt:new Date(now-3590000).toISOString()}]);assert.equal(nextReturnDelay(s,['world'],now),10001);assert.equal(nextReturnDelay(s,['world'],now+10000),1);assert.equal(nextReturnDelay(null,['world'],now),null);});
test('return deadline day changes at Berlin midnight including DST date',()=>{for(const [time,delay]of [['2026-11-17T22:59:59.000Z',1000],['2026-03-29T21:59:59.000Z',1000]]){const t=Date.parse(time);assert.equal(nextReturnDelay(snap([card],[{...source,verifiedAt:new Date(t).toISOString()}]),['world'],t),delay);}});

test('return highlights put a newer verified closing-date change ahead of metadata and new listings',()=>{
 const original={...notice('2026-11-18'),date:'2026-11-10'};
 const later=new Date(now+60_000).toISOString();
 const renamed=notice('2026-11-25','Contract notice: station works','3');
 const b=captureCheckpoint(notices([original,renamed]),now,rev);
 const current=[
  {...original,deadline:'2026-11-22',observedAt:later},
  {...renamed,title:'Contract notice: revised wording',observedAt:later},
  ...['4','5','6'].map(id=>({...notice('2026-11-26','Contract notice: new listing',id),date:'2026-11-17',observedAt:later})),
 ];
 const snapshot=notices(current);
 snapshot.sources=snapshot.sources.map(s=>({...s,checkedAt:later,verifiedAt:later}));
 const result=selectReturnBrief(b,snapshot,now+60_000,true);
 assert.equal(result.highlights.length,3);
 assert.equal(result.highlights[0].card.identity,original.identity);
 assert.deepEqual(result.highlights[0].facts?.map(({field,before,after})=>[field,before,after]),[['deadline','2026-11-18','2026-11-22']]);
 assert.equal(result.newCount,3);
 assert.equal(result.updatedCount,2);
 for(const patch of [{observedAt:stamp},{sourceUrl:'https://www.gov.uk/government/news/other'},{deadline:null},{deadline:'2026-11-18',title:'Contract notice: corrected wording'}]){
  const observations={...snapshot,cards:[{...current[0],...patch},...current.slice(1)]};
  assert.ok(selectReturnBrief(b,observations,now+60_000,true).highlights.every(item=>!item.facts?.length));
 }
 // A later transport fetch cannot introduce a change predating the saved publisher check.
 const olderOld={...original,observedAt:new Date(now-120_000).toISOString()};
 const prior=captureCheckpoint(notices([olderOld,renamed]),now,rev);
 const olderNew={...current[0],observedAt:new Date(now-60_000).toISOString()};
 assert.ok(selectReturnBrief(prior,{...snapshot,cards:[olderNew,...current.slice(1)]},now+60_000,true).highlights.every(item=>!item.facts?.length));
 const awarded={...snapshot,cards:[{...current[0],title:'Contract award notice: station works'},...current.slice(1)]};
 const resultAward=selectReturnBrief(b,awarded,now+60_000,true);
 assert.deepEqual(resultAward.highlights[0].facts?.map(({field,before,after})=>[field,before,after]),[['notice-type','Contract notice','Contract award notice']]);
});

test('a verified change survives an unrelated failed check but never borrows a different source scope',()=>{
 const old=notice('2026-11-18');
 const later=new Date(now+60_000).toISOString();
 const secondary={...source,id:'other',topic:'opportunities',count:0};
 const b=captureCheckpoint(snap([old],[{...secondary,id:'tenders',count:1},secondary]),now,rev);
 const current={...old,deadline:'2026-11-20',observedAt:later};
 const healthy={...secondary,id:'tenders',count:1,checkedAt:later,verifiedAt:later};
 const failed={...secondary,state:'unavailable',error:'OFFLINE',verifiedAt:null};
 const partial=selectReturnBrief(b,snap([current],[healthy,failed]),now+60_000,true);
 assert.equal(partial.state,'partial');
 assert.equal(partial.highlights[0].facts[0].field,'deadline');
 const differentSource={...current,sourceIds:['tenders','other']};
 const changedScope={...healthy,scope:'Different region'};
 const report=selectReturnBrief(b,snap([differentSource],[changedScope,{...healthy,id:'other'}]),now+60_000,true);
 assert.equal(report.highlights[0].facts.length,0);
});
