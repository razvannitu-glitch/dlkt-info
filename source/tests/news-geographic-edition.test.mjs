import test from 'node:test';
import assert from 'node:assert/strict';
import {planGeographicEdition} from '../.build/src/iceo/news-geographic-edition.js';
const scopes=['neighborhood','local','national','international'];
const event=(key,scope,category,publishers,topics)=>Object.freeze({key,scope,category,citationKeys:Object.freeze([...publishers.map(p=>'publisher:'+p),...topics.map(t=>'topic:'+t)].sort()),item:key});
function slowReference(input,neighborhood){
 const active=scopes.filter(scope=>neighborhood||scope!=='neighborhood');
 const queues=active.map(scope=>input.filter(event=>event.scope===scope));
 const rounds=[];
 const offsets=queues.map(()=>0);
 const indexFor=entry=>{
  const keys=['category:'+entry.category,...entry.citationKeys];
  const found=rounds.findIndex(r=>keys.every(key=>!r.used.has(key)));
  return found<0?rounds.length:found;
 };
 while(offsets.some((offset,i)=>offset<queues[i].length))for(const [i,queue] of queues.entries()){
  let offset=offsets[i];if(offset>=queue.length)continue;
  const index=indexFor(queue[offset]);
  do{
   const entry=queue[offset++],keys=['category:'+entry.category,...entry.citationKeys];
   if(index===rounds.length)rounds.push({used:new Set(),events:[]});
   const round=rounds[index];keys.forEach(key=>round.used.add(key));round.events.push(entry);
  }while(offset<queue.length&&indexFor(queue[offset])===index);
  offsets[i]=offset;
 }
 return rounds.flatMap(round=>active.flatMap(scope=>round.events.filter(e=>e.scope===scope).map(e=>e.item)));
}
function verify(input,neighborhood){
 const before=JSON.stringify(input),plan=planGeographicEdition(input,neighborhood),byKey=new Map(input.map(e=>[e.item,e]));
 assert.equal(JSON.stringify(input),before);
 assert.equal(plan.items.length,input.length);assert.equal(new Set(plan.items).size,input.length);
 assert.deepEqual(new Set(plan.items),new Set(input.map(e=>e.item)));
 assert.deepEqual(plan.items,slowReference(input,neighborhood));
 assert.ok(Object.isFrozen(plan)&&Object.isFrozen(plan.items)&&Object.isFrozen(plan.coverage)&&Object.isFrozen(plan.geographicPackages));
 const active=scopes.filter(scope=>neighborhood||scope!=='neighborhood');
 assert.deepEqual(Object.keys(plan.coverage).sort(),[...active].sort());
 let offset=0;
 for(let round=0;round<Math.max(0,...active.map(scope=>plan.geographicPackages[scope].length));round++){
  const used=new Set();let count=0;
  for(const scope of active){
   assert.ok(Object.isFrozen(plan.geographicPackages[scope]));
   const n=plan.geographicPackages[scope][round]??0;count+=n;
   for(let index=0;index<n;index++){
    const e=byKey.get(plan.items[offset++]);assert.equal(e.scope,scope);
    for(const key of ['category:'+e.category,...e.citationKeys]){assert.ok(!used.has(key),key);used.add(key);}
   }
  }
  assert.ok(count>0&&count<=18);
 }
 assert.equal(offset,input.length);
 for(const scope of active){
  assert.equal(plan.coverage[scope],input.filter(e=>e.scope===scope).length);
  assert.equal(plan.geographicPackages[scope].reduce((sum,n)=>sum+n,0),plan.coverage[scope]);
 }
 return plan;
}
test('all four tiers are in geographic order; a secondary citation reserves the round across scopes',()=>{
 const input=[event('world','international','13000000',['world','shared'],['science','health']),
  event('country','national','07000000',['shared'],['care']),event('city','local','03000000',['city'],['safety']),
  event('district','neighborhood','01000000',['district'],['culture'])];
 const plan=verify(input,true);
 assert.deepEqual(plan.items,['district','city','country','world']);
 assert.deepEqual(plan.geographicPackages.international,[0,1]);
});
test('missing tiers remain explicit empty inventories without synthetic events',()=>{
 assert.deepEqual(verify([],false).coverage,{local:0,national:0,international:0});
 assert.deepEqual(verify([event('world','international','other',['a'],['b'])],true).geographicPackages,{local:[],national:[],international:[1],neighborhood:[]});
});
test('independent reference matches 40 deterministic adversarial rank/scope/citation distributions',()=>{
 for(let seed=1;seed<=40;seed++){
  let n=seed;const next=max=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n%max;};
  const input=Array.from({length:100+seed},(_,i)=>event('e'+i,scopes[next(4)],String(1+next(17)).padStart(2,'0')+'000000',[...new Set(['p'+next(23),'p'+next(23)])],[...new Set(['t'+next(21),'t'+next(21)])]));
  verify(Object.freeze(input),true);
 }
});
test('capacity, immutable prefix and package bounds across a 5000-event same-publisher tail',()=>{
 const input=Array.from({length:5000},(_,i)=>event('event-'+i,'international','13000000',['only'],['science']));
 const plan=planGeographicEdition(input,false);
 assert.deepEqual(plan.items,input.map(e=>e.item));assert.equal(plan.coverage.international,5000);
 assert.equal(plan.geographicPackages.international.length,5000);assert.ok(plan.geographicPackages.international.every(n=>n===1));
 assert.throws(()=>planGeographicEdition([...input,event('extra','international','other',['a'],['b'])],false),/ICEO2_EDITION_INPUT/);
});
test('reject duplicate event identity, disabled neighborhood and invalid citation sets before scheduling',()=>{
 const valid=event('a','local','03000000',['p'],['t']);
 for(const bad of [{...valid,scope:'wrong'},{...valid,scope:'neighborhood'},{...valid,category:'bad'},{...valid,key:'a\n'},
  {...valid,citationKeys:['topic:t','topic:u']},{...valid,citationKeys:['publisher:p','topic:t','topic:t']},{...valid,citationKeys:['publisher:','topic:t']}]){
  assert.throws(()=>planGeographicEdition([bad],false),/ICEO2_EDITION_(EVENT|CITATION)/);
 }
 assert.throws(()=>planGeographicEdition([valid,valid],false),/ICEO2_EDITION_EVENT/);
});

test('a farther rank-one story cannot displace a compatible second city story from the opening round',()=>{
 const input=[event('city-a','local','01000000',['city-a'],['city-a']),event('city-b','local','02000000',['city-b'],['city-b']),event('country','national','03000000',['country'],['country']),event('world','international','02000000',['world'],['world'])];
 const plan=verify(input,false);
 assert.deepEqual(plan.items,['city-a','city-b','country','world']);
 assert.deepEqual(plan.geographicPackages,{local:[2],national:[1],international:[0,1]});
});

test('closer packages do not monopolize future rounds when wider tiers compete on the same topic',()=>{
 const national=Array.from({length:24},(_,i)=>event('country-'+i,'national','01000000',['country'],['same']));
 const international=Array.from({length:21},(_,i)=>event('world-'+i,'international','02000000',['world'],['same']));
 const plan=verify([...national,...international],false);
 assert.deepEqual(plan.items,[...international.flatMap((e,i)=>[national[i].item,e.item]),...national.slice(21).map(e=>e.item)]);
});

test('a conflict inside a city must not strand compatible city categories behind a national story',async()=>{
 const {prepareAreaQueues}=await import('../.build/src/iceo/news-geographic-edition.js');
 const input=[
  event('local1','local','01000000',['a'],['a']),
  event('local2','local','01000000',['b'],['b']),
  event('local3','local','02000000',['c'],['c']),
  event('country','national','02000000',['d'],['d']),
 ];
 for(const conflict of ['category','publisher','topic']){
  const rows=structuredClone(input);
  if(conflict!=='category'){
   rows[1].category='03000000';
   const index=rows[1].citationKeys.findIndex(key=>key.startsWith(conflict+':'));
   rows[1].citationKeys[index]=rows[0].citationKeys[index];
  }
  const plan=planGeographicEdition(prepareAreaQueues(rows),false);
  assert.deepEqual(plan.items,['local1','local3','local2','country']);
  assert.deepEqual(plan.geographicPackages.local,[2,1]);
 }
});

test('a nearer reservation cannot block the next eligible city or national item',async()=>{
 const {prepareAreaQueues}=await import('../.build/src/iceo/news-geographic-edition.js');
 for(const [a,b,c] of [['neighborhood','local','national'],['local','national','international']]){
  const input=[event('first',a,'01000000',['a'],['a']),event('blocked',b,'01000000',['b'],['b']),
   event('near',b,'02000000',['c'],['c']),event('far',c,'02000000',['d'],['d'])];
  const plan=planGeographicEdition(prepareAreaQueues(input),a==='neighborhood');
  assert.deepEqual(plan.items,['first','near','blocked','far']);
 }
});
