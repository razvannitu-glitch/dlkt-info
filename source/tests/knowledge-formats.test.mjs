import test from 'node:test';
import assert from 'node:assert/strict';
import {KNOWLEDGE_CARDS} from '../.build/src/iceo/knowledge-catalog.js';
import {selectKnowledgeCards,validKnowledgeCard} from '../.build/src/iceo/knowledge.js';
import {selectInlineKnowledge,interleaveKnowledge} from '../.build/src/iceo/knowledge-stream.js';

const history=KNOWLEDGE_CARDS.find(card=>card.format==='on-this-day');
const recipe=KNOWLEDGE_CARDS.find(card=>card.format==='recipe');
test('source-reviewed editorial formats carry clear identities and provenance',()=>{
 assert.ok(history&&recipe);
 assert.equal(history.calendarDay,'11-23');
 for(const card of [history,recipe]){
  assert.equal(validKnowledgeCard(card),true);
  assert.ok(card.source.url.startsWith('https://'));
  for(const language of ['en','ro','it'])assert.ok(card.copy[language].title.length>15);
 }
});
test('historical anniversaries only qualify on the selected calendar day',()=>{
 const utc=Date.parse('2026-11-23T22:30:00.000Z');
 const catalog=[history,recipe];
 const inBucharest=selectKnowledgeCards(catalog,'all',utc,'calendar-test','Europe/Bucharest');
 const inNewYork=selectKnowledgeCards(catalog,'all',utc,'calendar-test','America/New_York');
 assert.equal(inBucharest.some(card=>card.id===history.id),false);
 assert.equal(inNewYork.some(card=>card.id===history.id),true);
 assert.ok(inBucharest.some(card=>card.id===recipe.id));
 assert.ok(inNewYork.some(card=>card.id===recipe.id));
});
test('historical cards do not leak into unrelated dates and malformed days fail closed',()=>{
 const utc=Date.parse('2026-11-25T12:00:00.000Z');
 assert.equal(selectKnowledgeCards([history], 'all',utc,'test').length,0);
 assert.throws(()=>selectKnowledgeCards([history],'all',utc,'test','Not/A_TimeZone'),/KNOWLEDGE_TIMEZONE_INVALID/);
 assert.equal(validKnowledgeCard({...history,calendarDay:'02-30'}),false);
 assert.equal(validKnowledgeCard({...history,calendarDay:'13-01'}),false);
 assert.equal(validKnowledgeCard({...history,format:'invented'}),false);
});
test('knowledge and new formats retain news order and never fake infinite cards',()=>{
 const now=Date.parse('2026-11-23T12:00:00.000Z');
 const selected=selectInlineKnowledge(KNOWLEDGE_CARDS,{countryCode:'RO',cityId:null,timeZone:'Europe/Bucharest'},now,'insertion-test');
 assert.equal(selected.some(item=>item.card.id===history.id),true);
 const news=Array.from({length:50},(_,i)=>({key:'n-'+i}));
 const items=interleaveKnowledge(news,selected);
 assert.equal(items.filter(item=>item.kind==='news').length,50);
 assert.equal(new Set(items.filter(item=>item.kind==='knowledge').map(item=>item.item.card.id)).size,4);
 assert.deepEqual(items.filter(item=>item.kind==='knowledge').map(item=>item.afterNews),[11,22,33,44]);
});

test('the December 9 anniversary and a reviewed recipe enter the real mix in each selected language',async()=>{
 const {LOCALES}=await import('../.build/src/i18n/locale.js');
 const {knowledgeCatalogForReading,knowledgeReading}=await import('../.build/src/iceo/knowledge.js');
 const {interleaveGeneralKnowledge,orderGeneralKnowledge}=await import('../.build/src/iceo/knowledge-stream.js');
 const at=Date.parse('2026-12-08T22:30:00Z'),historyId='grace-hopper-born-december-9',recipeId='apple-cinnamon-oats';
 const stories=Array.from({length:270},(_,index)=>({key:'story-'+index}));
 for(const {code} of LOCALES){
  const cards=knowledgeCatalogForReading(KNOWLEDGE_CARDS,code);
  const inCity=(cityId,countryCode,timeZone)=>orderGeneralKnowledge(selectInlineKnowledge(cards,{cityId,countryCode,timeZone},at,'general-home'));
  const bucharest=inCity('683506','RO','Europe/Bucharest'),newYork=inCity('5128581','US','America/New_York');
  const matched=(selection,id)=>interleaveGeneralKnowledge(stories,selection).filter(item=>item.kind==='knowledge'&&item.item.card.id===id);
  const anniversary=matched(bucharest,historyId),recipe=matched(bucharest,recipeId);
  assert.equal(anniversary.length,1,code);
  assert.equal(matched(newYork,historyId).length,0,code);
  assert.equal(recipe.length,1,code);
  assert.equal(matched(newYork,recipeId).length,1,code);
  assert.equal(anniversary[0].item.card.source.url,'https://www.dvidshub.net/video/442304/rear-admiral-grace-hopper-honored-anc');
  assert.equal(recipe[0].item.card.format,'recipe');
  const reading=knowledgeReading(anniversary[0].item.card,code);
  assert.equal(reading.language,code);
  assert.match(reading.copy.explanation,/Harvard Mark I/u);
  assert.match(reading.copy.connection,/Cray XE6/u);
  assert.equal(knowledgeReading(recipe[0].item.card,code).language,code);
 }
});
