import test from 'node:test';
import assert from 'node:assert/strict';
import {KNOWLEDGE_CARDS} from '../.build/src/iceo/knowledge-catalog.js';
import {validKnowledgeCard} from '../.build/src/iceo/knowledge.js';
import {INLINE_KNOWLEDGE_INTERVAL,selectInlineKnowledge,selectIndependentKnowledge,appendEligibleKnowledge,interleaveKnowledge,KnowledgeReadingOrder,orderGeneralKnowledge,interleaveGeneralKnowledge,GeneralKnowledgeReadingOrder} from '../.build/src/iceo/knowledge-stream.js';

const now=Date.parse('2026-11-23T12:00:00.000Z');
const context={cityId:'683506',countryCode:'RO'};
const categories=['01000000','06000000','13000000'];
function freeze(value){
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freeze(child);Object.freeze(value);}
 return value;
}
function fact(id,category='13000000',geography){
 const card={...structuredClone(KNOWLEDGE_CARDS[0]),id,category};delete card.geography;
 if(geography!==undefined)card.geography=geography;
 assert.equal(validKnowledgeCard(card),true,id);return freeze(card);
}
function area(countryCode,cityIds,label){
 return {countryCode,cityIds,label:{en:label,ro:label,it:label}};
}
function originals(count){
 return freeze(Array.from({length:count},(_,index)=>({
  key:'news-'+index,
  card:{id:index.toString(16).padStart(24,'0'),title:'Original report '+index,
   sourceUrl:'https://www.theguardian.com/world/2026/nov/23/inline-fixture-'+index,
   date:new Date(now-index*1000).toISOString(),dateLabel:'Published',publisher:'The Guardian',
   contentHash:index.toString(16).padStart(64,'0'),observedAt:new Date(now).toISOString(),
   facts:['Publisher fact '+index],attribution:'The Guardian'},
 })));
}
function facts(count){
 return freeze(Array.from({length:count},(_,index)=>fact('fact-'+index,categories[index%categories.length])));
}
function knowledgePositions(items){
 return items.flatMap((item,index)=>item.kind==='knowledge'?[index+1]:[]);
}
function assertRounds(items){
 const remaining=new Map();for(const item of items)remaining.set(item.card.category,(remaining.get(item.card.category)??0)+1);
 let start=0,previous=null;
 while(remaining.size){
  const expected=[...remaining.keys()].sort(),round=items.slice(start,start+remaining.size);
  assert.deepEqual([...new Set(round.map(item=>item.card.category))].sort(),expected);
  if(previous!==null&&remaining.size>1)assert.notEqual(round[0].card.category,previous);
  for(const item of round){const left=remaining.get(item.card.category)-1;if(left)remaining.set(item.card.category,left);else remaining.delete(item.card.category);}
  previous=round.at(-1).card.category;start+=round.length;
 }
 assert.equal(start,items.length);
}

test('inline knowledge ranks explicit city, country and global facts without deriving geography from publishers',()=>{
 const local=fact('bucharest-fact','01000000',area('RO',['683506'],'Bucharest'));
 const national=fact('romania-fact','06000000',area('RO',[],'Romania'));
 const otherCity=fact('timisoara-fact','13000000',area('RO',['665087'],'Timisoara'));
 const italian=fact('torino-fact','01000000',area('IT',['3165524'],'Torino'));
 const global=fact('global-fact');
 const cards=freeze([global,italian,otherCity,national,local]),before=JSON.stringify(cards);
 const selected=selectInlineKnowledge(cards,context,now,'edition');
 assert.deepEqual(selected.map(item=>item.scope),['city','country','country','global']);
 assert.strictEqual(selected[0].card,local);assert.strictEqual(selected.at(-1).card,global);
 assert.deepEqual(new Set(selected.filter(item=>item.scope==='country').map(item=>item.card.id)),new Set([national.id,otherCity.id]));
 assert.equal(selected.some(item=>item.card.id===italian.id),false);
 assert.strictEqual(selected.find(item=>item.card===otherCity).card.geography,otherCity.geography,'the actual other-city label is retained, not rewritten as the reader city');
 const it=selectInlineKnowledge(cards,{cityId:'3165524',countryCode:'IT'},now,'edition');
 assert.deepEqual(it.map(item=>[item.card.id,item.scope]),[[italian.id,'city'],[global.id,'global']]);
 for(const countryOnly of [{cityId:null,countryCode:'RO'},{cityId:'999999',countryCode:'RO'}]){
  const result=selectInlineKnowledge(cards,countryOnly,now,'edition');
  assert.equal(result.filter(item=>item.scope==='country').length,3);assert.equal(result.some(item=>item.scope==='city'),false);
 }
 for(const unknown of [{cityId:null,countryCode:null},{cityId:'683506',countryCode:null},{cityId:null,countryCode:'XX'}]){
  assert.deepEqual(selectInlineKnowledge(cards,unknown,now,'edition').map(item=>item.card.id),[global.id]);
 }
 for(const item of selected)assert.strictEqual(item.card,cards.find(card=>card.id===item.card.id));
 assert.equal(JSON.stringify(cards),before);
});

test('every priority tier retains category rounds, all eligible facts and deterministic ordering',()=>{
 const cards=[];
 for(const [scope,counts] of [['city',[7,4,2]],['country',[8,5,3]],['global',[9,6,4]]]){
  for(const [categoryIndex,count] of counts.entries())for(let index=0;index<count;index++){
   const geography=scope==='city'?area('RO',['683506'],'Bucharest'):scope==='country'?area('RO',[],'Romania'):undefined;
   cards.push(fact(scope+'-'+categoryIndex+'-'+index,categories[categoryIndex],geography));
  }
 }
 freeze(cards);const selected=selectInlineKnowledge(cards,context,now,'fixed-edition');
 assert.equal(selected.length,cards.length);assert.equal(new Set(selected.map(item=>item.card.id)).size,cards.length);
 const ranks={city:0,country:1,global:2};
 for(let index=1;index<selected.length;index++)assert.ok(ranks[selected[index-1].scope]<=ranks[selected[index].scope]);
 for(const scope of ['city','country','global'])assertRounds(selected.filter(item=>item.scope===scope));
 assert.deepEqual(selectInlineKnowledge(cards,context,now,'fixed-edition'),selected);
 assert.deepEqual(selectInlineKnowledge([...cards].reverse(),context,now,'fixed-edition'),selected);
});

test('inline selection applies the original model review window and rejects duplicate catalogue identities',()=>{
 const original=fact('review-current');
 const active=freeze({...original,reviewedAt:new Date(now-1000).toISOString(),reviewBy:new Date(now+1).toISOString()});
 const future=freeze({...original,id:'review-future',reviewedAt:new Date(now+1).toISOString(),reviewBy:new Date(now+10000).toISOString()});
 const expired=freeze({...original,id:'review-expired',reviewedAt:new Date(now-1000).toISOString(),reviewBy:new Date(now).toISOString()});
 for(const card of [active,future,expired])assert.equal(validKnowledgeCard(card),true);
 assert.deepEqual(selectInlineKnowledge([active,future,expired],context,now,'review').map(item=>item.card.id),[active.id]);
 assert.equal(selectInlineKnowledge([active],context,now+1,'review').length,0);
 assert.equal(selectInlineKnowledge([future],context,now,'review').length,0);
 const duplicate={...original,geography:area('RO',['683506'],'Bucharest')};
 assert.throws(()=>selectInlineKnowledge([original,duplicate],context,now,'review'),/KNOWLEDGE_CARD_INVALID/);
 assert.throws(()=>selectInlineKnowledge([original],{cityId:'',countryCode:'RO'},now,'review'),/INLINE_KNOWLEDGE_CONTEXT_INVALID/);
 assert.throws(()=>selectInlineKnowledge([original],context,NaN,'review'),/KNOWLEDGE_CONTEXT_INVALID/);
});

test('270 original news include distinct knowledge after each eleven stories',()=>{
 assert.equal(INLINE_KNOWLEDGE_INTERVAL,12);
 const news=originals(270),selected=selectInlineKnowledge(facts(15),context,now,'270'),before=JSON.stringify(news);
 const result=interleaveKnowledge(news,selected),inserted=result.filter(item=>item.kind==='knowledge'),retained=result.filter(item=>item.kind==='news');
 assert.equal(result.length,285);assert.equal(retained.length,270);assert.equal(inserted.length,15);
 assert.deepEqual(knowledgePositions(result),Array.from({length:15},(_,i)=>(i+1)*12));
 assert.deepEqual(inserted.map(item=>item.afterNews),Array.from({length:15},(_,i)=>(i+1)*11));
 for(const [index,item] of retained.entries())assert.strictEqual(item.item,news[index]);
 for(const [index,item] of inserted.entries())assert.strictEqual(item.item,selected[index]);
 assert.equal(new Set(retained.map(item=>item.item.key)).size,270);
 assert.equal(new Set(inserted.map(item=>item.item.card.id)).size,15);
 assert.equal(JSON.stringify(news),before);
});

test('knowledge requires11 news, repeats after another11 and never pads an exhausted catalogue',()=>{
 const news=originals(100),selected=selectInlineKnowledge(facts(3),context,now,'thresholds');
 for(const [count,positions] of [[0,[]],[1,[]],[10,[]],[11,[12]],[12,[12]],[21,[12]],[22,[12,24]],[23,[12,24]]]){
  const result=interleaveKnowledge(news.slice(0,count),selected);
  assert.deepEqual(knowledgePositions(result),positions);assert.equal(result.filter(item=>item.kind==='news').length,count);
  if(result.length)assert.equal(result[0].kind,'news');
 }
 const limited=interleaveKnowledge(news,selected.slice(0,2));
 assert.deepEqual(knowledgePositions(limited),[12,24]);assert.equal(limited.length,102);
 assert.strictEqual(limited.at(-1).item,news.at(-1));
 assert.deepEqual(interleaveKnowledge(news,[]).map(item=>item.item),news);
 assert.deepEqual(interleaveKnowledge([],selected),[]);
 assert.throws(()=>interleaveKnowledge(news,[selected[0],selected[0]]),/INLINE_KNOWLEDGE_DUPLICATE/);
 assert.throws(()=>interleaveKnowledge([news[0],news[0]],selected),/INLINE_NEWS_IDENTITY_INVALID/);
});

test('successive20-news page appends preserve the entire previously displayed prefix',()=>{
 const news=originals(270),selected=selectInlineKnowledge(facts(11),context,now,'one-edition');
 let previous=[];
 for(const count of [20,40,60,80,100,120,140,160,180,200,220,240,260,270]){
  const next=interleaveKnowledge(news.slice(0,count),selected);
  assert.deepEqual(next.slice(0,previous.length),previous,'prefix at '+count+' original news');
  assert.equal(next.filter(item=>item.kind==='news').length,count);
  for(const [index,entry] of next.filter(item=>item.kind==='news').entries())assert.strictEqual(entry.item,news[index]);
  previous=next;
 }
 assert.equal(previous.filter(item=>item.kind==='knowledge').length,11);
 assert.equal(new Set(previous.filter(item=>item.kind==='knowledge').map(item=>item.item.card.id)).size,11);
});

test('the Romanian general feed alternates available formats while preserving geographic ranking within each format',()=>{
 const dec7=Date.parse('2026-12-07T08:00:00Z');
 const eligible=selectInlineKnowledge(KNOWLEDGE_CARDS,{...context,timeZone:'Europe/Bucharest'},dec7,'mixed-home');
 const ordered=orderGeneralKnowledge(eligible),format=item=>item.card.format??'did-you-know';
 assert.deepEqual(ordered.slice(0,3).map(format),['did-you-know','recipe','useful']);
 const formats=new Set(eligible.map(format));
 assert.equal(new Set(ordered.slice(0,formats.size).map(format)).size,formats.size);
 for(const label of formats){
  assert.deepEqual(ordered.filter(item=>format(item)===label),eligible.filter(item=>format(item)===label));
 }
 assert.equal(ordered.some(item=>item.card.id==='computer-industry-1992-nov-23'),false);
 assert.equal(ordered[0].scope,'city');
 assert.equal(ordered[1].card.source.url,'https://foodhero.org/recipes/apple-spice-oatmeal');
});

test('general feed slots measure seven, nine and eleven more news stories across pages, ending with the distinct available catalogue',()=>{
 const news=originals(100),selected=selectInlineKnowledge(facts(5),context,now,'gaps');
 let prefix=[];
 for(const count of [0,6,7,15,16,20,26,27,34,40,43,100]){
  const rows=interleaveGeneralKnowledge(news.slice(0,count),selected);
  assert.deepEqual(rows.slice(0,prefix.length),prefix);
  assert.deepEqual(rows.filter(row=>row.kind==='knowledge').map(row=>row.afterNews),[7,16,27,34,43].filter(at=>at<=count));
  assert.deepEqual(rows.filter(row=>row.kind==='news').map(row=>row.item),news.slice(0,count));
  prefix=rows;
 }
 const hidden=interleaveGeneralKnowledge(news,selected,new Set([selected[0].card.id]));
 assert.deepEqual(hidden.filter(row=>row.kind==='knowledge').map(row=>row.afterNews),[16,27,34,43]);
 assert.deepEqual(interleaveGeneralKnowledge(news,[]).map(row=>row.item),news);
 assert.throws(()=>interleaveGeneralKnowledge(news,[selected[0],selected[0]]),/INLINE_KNOWLEDGE_DUPLICATE/);
 assert.throws(()=>interleaveGeneralKnowledge([news[0],news[0]],selected),/INLINE_NEWS_IDENTITY_INVALID/);
});

test('newly eligible cards wait for the next unread slot and previously seen originals never fill a new slot',()=>{
 const news=originals(50),order=new GeneralKnowledgeReadingOrder();
 const [first,second,third]=selectInlineKnowledge(facts(3),context,now,'delayed');
 const entries=(count,eligible,seen=new Set(),reading='today')=>
  order.present(reading,news.slice(0,count),eligible,seen).filter(row=>row.kind==='knowledge').map(row=>[row.afterNews,row.item.card.id]);
 assert.deepEqual(entries(16,[first]),[[7,first.card.id]]);
 const seen=new Set([first.card.id,third.card.id]);
 assert.deepEqual(entries(20,[third,second,first],seen),[[7,first.card.id]]);
 assert.deepEqual(entries(27,[third,second,first],seen),[[7,first.card.id],[27,second.card.id]]);
 // Losing eligibility withdraws the former card and preserves its slot.
 assert.deepEqual(entries(43,[second,third],seen),[[27,second.card.id]]);
 assert.deepEqual(entries(16,[first,second,third],seen,'another-city'),[[7,second.card.id]]);
});

test('independent discoveries do not require news, select one per available format and retain provenance',()=>{
 const formats=['did-you-know','recipe','care','useful','elsewhere','on-this-day'];
 const cards=formats.flatMap((format,i)=>[0,1].map(n=>freeze({...fact('separate-'+i+'-'+n),format,...(format==='on-this-day'?{calendarDay:'11-23'}:{})})));
 const result=selectIndependentKnowledge(cards,context,now,'independent');
 assert.equal(result.length,6);assert.deepEqual(new Set(result.map(item=>item.card.format)),new Set(formats));
 assert.ok(result.every(item=>cards.includes(item.card)));
 assert.deepEqual(interleaveKnowledge([],result),[],'independent discoveries are not inserted into empty Today');
 const seen=new Set(result.map(item=>item.card.id));
 assert.deepEqual(selectIndependentKnowledge(cards,context,now,'independent',seen,result),result,'refresh preserves exposed cards in the same context');
 const next=selectIndependentKnowledge(cards,context,now,'independent',seen);
 assert.equal(next.length,6);assert.ok(next.every(item=>!seen.has(item.card.id)));
 assert.equal(selectIndependentKnowledge(cards,context,now,'independent',new Set(cards.map(card=>card.id))).length,0);
 assert.equal(selectIndependentKnowledge(cards,context,now+86400000,'independent').some(item=>item.card.format==='on-this-day'),false);
});
test('independent discovery removes expired or excluded records and never revives a reviewed identity',()=>{
 const current=fact('separate-current'),expired=freeze({...fact('separate-expired'),reviewBy:new Date(now+1).toISOString()});
 const previous=selectIndependentKnowledge([expired],context,now,'independent');
 assert.equal(previous.length,1);
 const result=selectIndependentKnowledge([current,expired],context,now+1,'independent',new Set([expired.id]),previous);
 assert.deepEqual(result.map(item=>item.card.id),[current.id]);
 assert.deepEqual(selectIndependentKnowledge([],context,now,'independent',new Set(),result),[]);
 assert.throws(()=>selectIndependentKnowledge([current],context,now,'independent',new Set(['../bad'])),/HISTORY_INVALID/);
});

test('a replacement independent card cannot duplicate a previously reserved inline identity',()=>{
 const expiring=freeze({...fact('independent-expiring'),reviewBy:new Date(now+1).toISOString()});
 const replacement=fact('independent-replacement'),later=fact('later-inline');
 const independent=selectIndependentKnowledge([expiring],context,now,'before');
 const reserved=freeze([{card:replacement,scope:'global'},{card:later,scope:'global'}]);
 const news=originals(22);
 const before=interleaveKnowledge(news,reserved,new Set(independent.map(item=>item.card.id)));
 assert.deepEqual(before.filter(item=>item.kind==='knowledge').map(item=>[item.item.card.id,item.afterNews]),[[replacement.id,11],[later.id,22]]);
 const changed=selectIndependentKnowledge([expiring,replacement],context,now+1,'after',new Set(),independent);
 assert.deepEqual(changed.map(item=>item.card.id),[replacement.id]);
 const nextReserved=appendEligibleKnowledge(reserved,[later],context,now+1,'same-edition');
 assert.strictEqual(nextReserved,reserved,'reserved reading positions survive independent reselection');
 const projected=interleaveKnowledge(news,nextReserved,new Set(changed.map(item=>item.card.id)));
 assert.deepEqual(projected.filter(item=>item.kind==='knowledge').map(item=>[item.item.card.id,item.afterNews]),[[later.id,22]],
  'excluded identity leaves its old slot unused; the following knowledge card never advances');
 assert.deepEqual(projected.filter(item=>item.kind==='news').map(item=>item.item),news);
 for(const [index,item] of projected.filter(item=>item.kind==='news').entries())assert.strictEqual(item.item,news[index]);
 const visibleIds=[...changed.map(item=>item.card.id),...projected.filter(item=>item.kind==='knowledge').map(item=>item.item.card.id)];
 assert.equal(new Set(visibleIds).size,visibleIds.length,'separate surfaces have disjoint identities after the lifecycle boundary');
});

const NF_A='04000000',NF_B='13000000',NF_C='05000000',NF_D='06000000';
const nfNews=(key,category)=>Object.freeze({key,category});
const nfFact=(id,category)=>Object.freeze({card:fact(id,category),scope:'global'});
const nfKeys=entries=>entries.map(entry=>entry.kind==='news'?entry.item.key:entry.item.card.id);

test('the mixed NF reading fills only categories absent from each complete news round',()=>{
 const news=[nfNews('a1',NF_A),nfNews('b1',NF_B),nfNews('c1',NF_C),nfNews('a2',NF_A),nfNews('b2',NF_B),nfNews('a3',NF_A)];
 const rounds=[{start:0,end:3,categories:[NF_A,NF_B,NF_C],complete:true},{start:3,end:5,categories:[NF_A,NF_B],complete:true},{start:5,end:6,categories:[NF_A],complete:true}];
 const knowledge=[nfFact('nf-a-one',NF_A),nfFact('nf-b-one',NF_B),nfFact('nf-c-one',NF_C),nfFact('nf-d-one',NF_D),nfFact('nf-c-two',NF_C),nfFact('nf-d-two',NF_D)];
 const order=new KnowledgeReadingOrder(),before=JSON.stringify({news,knowledge});
 const result=order.present('reading-1',news,rounds,knowledge,true);
 assert.deepEqual(nfKeys(result),['a1','b1','c1','nf-d-one','a2','b2','nf-c-one','nf-d-two','a3','nf-b-one','nf-c-two','nf-a-one']);
 assert.deepEqual(result.filter(entry=>entry.kind==='news').map(entry=>entry.item),news);
 assert.equal(JSON.stringify({news,knowledge}),before,'composition never changes originals, categories, geography or provenance');
 assert.equal(new Set(nfKeys(result)).size,result.length);
});

test('a page ending inside a round admits no knowledge until the remaining categories arrive',()=>{
 const a=nfNews('a',NF_A),b=nfNews('b',NF_B),c=nfNews('c',NF_C),next=nfNews('a-next',NF_A);
 const knowledge=[nfFact('nf-partial-c',NF_C),nfFact('nf-partial-d',NF_D)],order=new KnowledgeReadingOrder();
 const first=order.present('partial',[a,b],[{start:0,end:2,categories:[NF_A,NF_B],complete:false}],knowledge,false);
 assert.deepEqual(nfKeys(first),['a','b']);
 const second=order.present('partial',[a,b,c,next],[{start:0,end:3,categories:[NF_A,NF_B,NF_C],complete:true},{start:3,end:4,categories:[NF_A],complete:false}],knowledge,false);
 assert.deepEqual(nfKeys(second),['a','b','c','nf-partial-d','a-next']);
 assert.deepEqual(second.slice(0,first.length),first);
 const final=order.present('partial',[a,b,c,next],[{start:0,end:3,categories:[NF_A,NF_B,NF_C],complete:true},{start:3,end:4,categories:[NF_A],complete:true}],knowledge,true);
 assert.deepEqual(nfKeys(final),['a','b','c','nf-partial-d','a-next','nf-partial-c']);
 assert.deepEqual(final.slice(0,second.length),second);
});

test('newly admitted knowledge cannot insert into any already displayed completed round',()=>{
 const firstNews=nfNews('first-a',NF_A),secondNews=nfNews('second-a',NF_A),order=new KnowledgeReadingOrder();
 const firstFact=nfFact('nf-late-b-one',NF_B),late=[nfFact('nf-late-b-two',NF_B),nfFact('nf-late-c',NF_C)];
 const firstRound={start:0,end:1,categories:[NF_A],complete:true};
 const before=order.present('late',[firstNews],[firstRound],[firstFact],false);
 const unchanged=order.present('late',[firstNews],[firstRound],[firstFact,...late],false);
 assert.deepEqual(unchanged,before,'new facts wait for a future round rather than refilling the prefix');
 const after=order.present('late',[firstNews,secondNews],[firstRound,{start:1,end:2,categories:[NF_A],complete:true}],[firstFact,...late],true);
 assert.deepEqual(nfKeys(after),['first-a','nf-late-b-one','second-a','nf-late-b-two','nf-late-c']);
 assert.deepEqual(after.slice(0,before.length),before);
});

test('finite knowledge-only tails retain category rounds and avoid an immediate repeat when another category remains',()=>{
 const knowledge=[nfFact('nf-only-a-one',NF_A),nfFact('nf-only-b-one',NF_B),nfFact('nf-only-b-two',NF_B),nfFact('nf-only-a-two',NF_A)];
 const order=new KnowledgeReadingOrder(),shown=order.present('empty-news',[],[],knowledge,true);
 assert.deepEqual(nfKeys(shown),['nf-only-a-one','nf-only-b-one','nf-only-a-two','nf-only-b-two']);
 assert.deepEqual(order.present('empty-news',[],[],knowledge,true),shown,'an exhausted catalogue is never recycled');
 assert.deepEqual(order.present('pending-news',[],[],knowledge,false),[],'a pending news corpus is not falsely treated as exhausted');
});

test('mixed reading validates boundaries and keeps existing slots when an independent identity is excluded',()=>{
 const news=[nfNews('one',NF_A)],rounds=[{start:0,end:1,categories:[NF_A],complete:true}],knowledge=[nfFact('nf-reserved-b',NF_B),nfFact('nf-reserved-c',NF_C)];
 const order=new KnowledgeReadingOrder(),first=order.present('reserved',news,rounds,knowledge,false);
 assert.throws(()=>order.present('reserved',news,[{...rounds[0],categories:[NF_B]}],knowledge,false),/ROUND_INVALID/);
 assert.throws(()=>order.present('reserved',[nfNews('replacement',NF_A)],rounds,knowledge,false),/PREFIX_INVALID/);
 assert.deepEqual(order.present('reserved',news,rounds,knowledge,false),first,'invalid projections leave accepted slots intact');
 const excluded=order.present('reserved',news,rounds,knowledge,false,new Set(['nf-reserved-b']));
 assert.deepEqual(nfKeys(excluded),['one','nf-reserved-c']);
 assert.deepEqual(order.present('reserved',news,rounds,knowledge,false),excluded,'a fact moved to the independent surface cannot reappear inline in the same reading');
});
