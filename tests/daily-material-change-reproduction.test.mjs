import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {selectDaily,nextDailyFeedback,feedbackMatches,topicSignature} from '../source/public/daily-selection.js';
import {localDay,validTopicSnapshot,parseDaily,DAILY_VERSION} from '../source/public/daily-contracts.js';
import {cardContent,validCard} from '../source/public/card-validation.js';
import {storyThreadKey} from '../source/public/story-grouping.js';
import {EDITORIAL_CATEGORY_TOPICS} from '../source/public/editorial-categories.js';

// Entire selection runs against exact checked-in public modules. No network.
// Controlled fictional listing metadata; no claim that publishers ran these articles.
const now=Date.parse('2026-11-22T10:00:00.000Z'),stamp=new Date(now).toISOString();
const profile={cityId:null,topics:[EDITORIAL_CATEGORY_TOPICS.environment],query:'',budget:6,timezone:'Europe/Bucharest'};
function article(number,title,publisher,patch={}){
 const sourceUrl=publisher==='BBC News'? `https://www.bbc.com/news/articles/controlled-story-${number}`:`https://www.theguardian.com/environment/2026/nov/22/controlled-story-${number}`;
 const value={id:number.toString(16).padStart(24,'0'),identity:sourceUrl,title,topic:profile.topics[0],kind:'publication',sourceUrl,publisher,sourceIds:['news-environment'],date:'2026-11-22T09:00:00.000Z',dateLabel:'Published',observedAt:stamp,boundary:'Synthetic controlled listing.',deadline:null,version:null,attribution:publisher,sourceState:'verified',...patch};
 value.contentHash=createHash('sha256').update(JSON.stringify(cardContent(value))).digest('hex');
 assert.ok(validCard(value));
 return value;
}
const pair=()=>[article(1,'COP31 new draft climate deal published as talks enter their final day','BBC News',{summary:'The draft has an original controlled scope.'}),article(2,'World leaders at COP31 unveil a new draft climate deal after overnight negotiations','The Guardian',{date:'2026-11-22T09:30:00.000Z'})];
function snapshot(cards){
 const source={id:'news-environment',label:'Controlled environment discovery source',publisher:'Reviewed publisher listings',topic:profile.topics[0],state:'verified',checkedAt:stamp,verifiedAt:stamp,count:cards.length,rejected:0,error:null,retryAt:null,scope:'Controlled checked publisher listings',termsUrl:'https://www.theguardian.com/help/terms-of-service',windowed:true};
 const value={version:'iceo-primary-mesh-1',product:'dlkt-info',productVersion:'0.9.46',mode:'current-source-records',generatedAt:stamp,state:'ready',cards,sources:[source],conflictCount:0,duplicateCount:0,deltaAvailable:false,scheduledDelivery:false,accountPersistence:false,coverage:profile.topics};
 assert.ok(validTopicSnapshot(value,now),'fixture must pass real snapshot validation');
 return value;
}
const select=(cards,prior=null,feedback=[])=>selectDaily(profile,snapshot(cards),null,prior,feedback,now);
function scenario(){
 const [first,second]=pair(),initial=select([first,second]);
 assert.equal(initial.topicCount,1,'known stable shared event');
 assert.ok(initial.edition.complete);
 assert.equal(initial.items[0].topic.related.length,1);
 assert.ok(storyThreadKey(first));
 assert.equal(storyThreadKey(first),storyThreadKey(second));
 const item=initial.items[0],feedback=nextDailyFeedback(item,[],'not-today',now,profile.timezone);
 assert.ok(feedback);
 assert.equal(feedback.length,1);
 const changed=article(1,first.title,first.publisher,{summary:'The draft has a corrected controlled scope.'});
 assert.equal(storyThreadKey(changed),storyThreadKey(first),'correction retains exact thread');
 return {first,second,initial,feedback,changed};
}
test('baseline control: grouped dismissal retains the comparison corpus and hides unchanged and additional coverage',()=>{
 const {first,second,initial,feedback}=scenario();
 const unchanged=select([first,second],initial.edition,feedback);
 assert.equal(unchanged.topicCount,0);
 assert.equal(unchanged.edition.comparison.length,2);
 const extra=article(3,'COP31 new draft climate deal published as talks enter their final day','BBC News');
 assert.equal(storyThreadKey(extra),storyThreadKey(first));
 assert.equal(select([first,second,extra],initial.edition,feedback).topicCount,0);
});
test('F05: a verified known-member correction should surface despite same-day thread dismissal',()=>{
 const {changed,second,initial,feedback}=scenario();
 const noFeedback=select([changed,second],initial.edition);
 assert.equal(noFeedback.topicCount,1);
 assert.equal(noFeedback.items[0].change,'different');
 assert.equal(noFeedback.items[0].topic.card.id,changed.id);
 assert.deepEqual(noFeedback.items[0].changes.map(change=>change.field),['summary']);
 const actual=select([changed,second],initial.edition,feedback);
 assert.equal(actual.topicCount,1,'F05: changed original must not be hidden by old thread dismissal');
});

test('F05 remains visible after an advanced comparison, reload, and explicit re-dismissal',()=>{
 const {changed,second,initial,feedback}=scenario();
 const current=select([changed,second],initial.edition,feedback);
 assert.equal(current.topicCount,1);
 const restored=parseDaily(JSON.parse(JSON.stringify({version:DAILY_VERSION,revision:'11111111-1111-4111-8111-111111111111',profile,edition:current.edition,feedback})));
 assert.ok(restored);
 const again=select([changed,second],restored.edition,restored.feedback);
 assert.equal(again.topicCount,1);
 const dismissed=nextDailyFeedback(again.items[0],restored.feedback,'not-today',now,profile.timezone);
 assert.ok(dismissed);assert.equal(dismissed.length,1);
 assert.equal(select([changed,second],initial.edition,dismissed).topicCount,0,'re-dismissal works even with an older source-check baseline');
 assert.equal(select([changed,second],again.edition,dismissed).topicCount,0);
 const next=article(1,changed.title,changed.publisher,{summary:'A further controlled correction.'});
 assert.equal(select([next,second],again.edition,dismissed).topicCount,1);
});
test('transport changes, removal of an original, and new coverage alone do not reopen a dismissed event',()=>{
 const {first,second,initial,feedback}=scenario();
 assert.equal(select([{...first,contentHash:'f'.repeat(64)},second],initial.edition,feedback).topicCount,0);
 assert.equal(select([second],initial.edition,feedback).topicCount,0);
 const extra=article(3,first.title,first.publisher);
 assert.equal(select([extra],initial.edition,feedback).topicCount,0);
});
test('legacy same-day feedback, useful feedback and local date boundaries retain their original meaning',()=>{
 const {first,second,changed,initial,feedback}=scenario(),item=initial.items[0];
 const legacy=[{id:item.id,signature:item.signature,action:'not-today',day:localDay(now,profile.timezone),timezone:profile.timezone}];
 assert.equal(select([changed,second],initial.edition,legacy).topicCount,0);
 const useful=nextDailyFeedback(item,[],'useful',now,profile.timezone);
 assert.ok(useful);
 assert.ok(feedbackMatches(select([changed,second],initial.edition).items[0],useful[0]));
 assert.equal(select([first,second],initial.edition,[{...feedback[0],day:'2026-11-21'}]).topicCount,1);
 assert.equal(select([first,second],initial.edition,[{...feedback[0],timezone:'UTC'}]).topicCount,1);
 const malformed=[{...feedback[0],signature:'["dlkt-daily-story-dismissal-2","bad",[]]'}];
 assert.equal(select([first,second],initial.edition,malformed).topicCount,1);
});
test('oversized grouped dismissal is declined without mutation or unconditional hiding',()=>{
 const {first,initial,feedback}=scenario(),item=initial.items[0];
 const long=Array.from({length:40},(_,i)=>article(i+3,first.title,first.publisher,{summary:'x'.repeat(900)}));
 const tooLarge={...item,topic:{...item.topic,related:long}};
 const before=JSON.stringify(feedback);
 assert.equal(nextDailyFeedback(tooLarge,feedback,'not-today',now,profile.timezone),null);
 assert.equal(JSON.stringify(feedback),before);
});
