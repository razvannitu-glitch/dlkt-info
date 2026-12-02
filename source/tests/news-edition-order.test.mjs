import test from 'node:test';
import assert from 'node:assert/strict';
import {balanceNewsEdition} from '../.build/src/iceo/news-edition-order.js';

const lexical=(a,b)=>a<b?-1:a>b?1:0;
const criteria={category:item=>item.category,publisher:item=>item.publisher,
 comparePriority:(a,b)=>b.priority-a.priority,compareStable:(a,b)=>b.published-a.published||lexical(a.id,b.id)};
const row=(id,category,publisher,priority=1,band='international',published=1)=>({id,category,publisher,priority,band,published,title:'Original '+id});
const order=items=>balanceNewsEdition(items,criteria);
function cycles(items){
 const remaining=new Map();for(const item of items)remaining.set(item.category,(remaining.get(item.category)??0)+1);
 let offset=0;
 while(offset<items.length){
  const active=[...remaining].filter(([,n])=>n>0).map(([id])=>id),round=items.slice(offset,offset+active.length);
  assert.deepEqual(new Set(round.map(item=>item.category)),new Set(active));
  if(offset&&active.length>1)assert.notEqual(items[offset-1].category,round[0].category);
  for(const item of round)remaining.set(item.category,remaining.get(item.category)-1);offset+=active.length;
 }
}
function queues(input,output){
 for(const category of new Set(input.map(item=>item.category))){
  assert.deepEqual(output.filter(item=>item.category===category),input.filter(item=>item.category===category).sort((a,b)=>criteria.comparePriority(a,b)||criteria.compareStable(a,b)));
 }
}
test('global rounds include national-only and international-only categories before any local category repeats',()=>{
 const input=Object.freeze([
  ...Array.from({length:72},(_,i)=>row('local-'+i,'economy',i%2?'A':'B',1,'local')),
  row('national-school','education','A',1,'national'),row('world-science','science','B',1,'international'),
 ].map(item=>Object.freeze(item))),before=JSON.stringify(input),items=order(input);
 assert.equal(items.length,74);assert.deepEqual(new Set(items.slice(0,3).map(item=>item.category)),new Set(['economy','education','science']));
 assert.ok(items.slice(0,3).some(item=>item.band==='international'));cycles(items);queues(input,items);
 assert.deepEqual(new Set(items),new Set(input));assert.equal(JSON.stringify(input),before);assert.ok(Object.isFrozen(items));
});
test('strongest eligible heads determine every round again after the preceding heads are consumed',()=>{
 const input=[row('a-major','A','Publisher A',3),row('a-neutral','A','Publisher A',1),
  row('b-development-1','B','Publisher B',2),row('b-development-2','B','Publisher B',2),
  row('c-neutral','C','Publisher C',1),row('c-feature','C','Publisher C',0)],items=order(input);
 assert.deepEqual(items.map(item=>item.id),['a-major','b-development-1','c-neutral','b-development-2','a-neutral','c-feature']);
 cycles(items);queues(input,items);
});
test('publisher diversity cannot promote weaker evidence ahead of a stronger eligible head',()=>{
 assert.deepEqual(order([row('a-major','A','Same',3),row('b-development','B','Same',2),row('c-neutral','C','Other',1)]).map(item=>item.id),['a-major','b-development','c-neutral']);
 const equal=[row('a-first','A','Same'),row('b-repeat','B','Same'),row('z-alternative','C','Different')];
 assert.deepEqual(order(equal).map(item=>item.id),['a-first','z-alternative','b-repeat']);
});
test('all 18 categories share complete rounds across geographic origins and the 20-item page boundary',()=>{
 const input=Array.from({length:18},(_,category)=>Array.from({length:4},(_,i)=>
  row('record-'+String(category*4+i).padStart(3,'0'),'category-'+category,['A','B','C'][i%3],1,['local','national','international'][category%3]))).flat();
 const items=order(input);assert.equal(items.length,72);cycles(items);queues(input,items);
 assert.equal(new Set(items.slice(0,18).map(item=>item.category)).size,18);assert.equal(new Set(items.slice(18,36).map(item=>item.category)).size,18);
 const pages=[];for(let offset=0;offset<items.length;offset+=20)pages.push(items.slice(offset,offset+20));
 assert.deepEqual(pages.flat(),items);assert.equal(new Set(items.map(item=>item.id)).size,input.length);
 let prefix=[];for(const page of pages){const visible=[...prefix,...page];assert.deepEqual(visible.slice(0,prefix.length),prefix);prefix=visible;}
 assert.deepEqual(prefix,items);
});
test('round eligibility prevents an immediate category repeat at position20 to21 even when that head is stronger',()=>{
 const input=[...Array.from({length:11},(_,i)=>row('a-'+String(i).padStart(2,'0'),'A','Publisher A',i<10?3:1)),
  ...Array.from({length:11},(_,i)=>row('b-'+String(i).padStart(2,'0'),'B','Publisher B',2))],items=order(input);
 cycles(items);queues(input,items);
 assert.equal(items[19].category,'B');assert.equal(items[20].category,'A');assert.equal(items[21].category,'B');
 assert.ok(items[21].priority>items[20].priority,'diversity constrains eligibility; strongest applies among eligible heads');
});
test('publication time and stable identity give permutation-stable ties without randomization',()=>{
 const input=Array.from({length:54},(_,i)=>row('stable-'+String(i).padStart(2,'0'),'category-'+i%6,['A','B','C'][i%3],i%4,['local','international'][i%2],i%5)),expected=order(input).map(item=>item.id);
 for(const variant of [[...input].reverse(),[...input.slice(17),...input.slice(0,17)],input.filter((_,i)=>i%2).concat(input.filter((_,i)=>i%2===0))])assert.deepEqual(order(variant).map(item=>item.id),expected);
 cycles(order(input));queues(input,order(input));
});
test('exhausted categories retain every story and an unavoidable single-category tail',()=>{
 const input=[...Array.from({length:145},(_,i)=>row('science-'+i,'science','A')),
  ...Array.from({length:4},(_,i)=>row('sport-'+i,'sport','B')),...Array.from({length:2},(_,i)=>row('weather-'+i,'weather','C'))],items=order(input);
 assert.equal(items.length,151);cycles(items);queues(input,items);assert.ok(items.slice(-120).every(item=>item.category==='science'));
 assert.equal(new Set(items.map(item=>item.id)).size,input.length);assert.deepEqual(order([]),[]);assert.ok(Object.isFrozen(order([])));
});
test('publisher normalization is global and original attribution and source objects stay unchanged',()=>{
 const input=[row('a-first','A','Example News'),row('b-repeat','B',' example NEWS '),row('c-repeat','C','Ｅｘａｍｐｌｅ Ｎｅｗｓ'),row('z-independent','D','Independent')],
  before=JSON.stringify(input),items=order(input);
 assert.equal(items[0].publisher,'Example News');assert.equal(items[1].publisher,'Independent');
 assert.equal(JSON.stringify(input),before);assert.deepEqual(new Set(items),new Set(input));
});
test('5000 records remain supported and invalid identities, callbacks and nonfinite comparisons are rejected',()=>{
 for(const input of [null,undefined,{},'not-an-array'])assert.throws(()=>order(input),/NEWS_EDITION_ORDER_INPUT_INVALID/);
 const record=row('capacity','science','A'),accepted=order(Array(5000).fill(record));
 assert.equal(accepted.length,5000);assert.ok(accepted.every(item=>item===record));assert.ok(Object.isFrozen(accepted));
 assert.throws(()=>order(Array(5001).fill(record)),/NEWS_EDITION_ORDER_INPUT_INVALID/);
 for(const category of ['', '  ',null,12])assert.throws(()=>order([row('category',category,'A')]),/NEWS_EDITION_ORDER_IDENTITY_INVALID/);
 for(const publisher of ['', '  ',null,12])assert.throws(()=>order([row('publisher','science',publisher)]),/NEWS_EDITION_ORDER_IDENTITY_INVALID/);
 for(const invalid of [undefined,null,{},'order'])assert.throws(()=>balanceNewsEdition([record],invalid),/NEWS_EDITION_ORDER_CONTEXT_INVALID/);
 for(const invalid of [NaN,Infinity,-Infinity])for(const field of ['comparePriority','compareStable'])assert.throws(()=>balanceNewsEdition([record,row('second','science','B')],{...criteria,[field]:()=>invalid}),/NEWS_EDITION_ORDER_COMPARISON_INVALID/);
});
