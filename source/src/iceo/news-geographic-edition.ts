import {NEWS_GEOGRAPHIC_SCOPES,type NewsCountryCoverage,type NewsGeographicPackages} from './news-page-contracts.js';
import type {NewsCategoryId} from './news-taxonomy.js';

type Scope=typeof NEWS_GEOGRAPHIC_SCOPES[number];
export interface GeographicEditionEvent<T> {
 readonly key:string;readonly scope:Scope;readonly category:NewsCategoryId|'other';
 readonly citationKeys:readonly string[];readonly item:T;
}
export interface GeographicEditionPlan<T> {
 readonly items:readonly T[];readonly coverage:NewsCountryCoverage;readonly geographicPackages:NewsGeographicPackages;
}
const MAX_EVENTS=5000,MAX_CITATIONS=MAX_EVENTS*2;
const validIdentity=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length>0&&value.length<=max&&value.trim()===value&&!/[\u0000-\u001f\u007f]/u.test(value);
type Reservation<T>={readonly event:GeographicEditionEvent<T>;readonly keys:readonly string[]};
type Round<T>={readonly used:Set<string>;readonly packages:Map<Scope,T[]>};

/** ICEO 2: one immutable geographic edition plan over ranked, admitted events.
 * Rank is supplied by the existing editorial evidence owner. Locale, publisher
 * nationality, network, clock and source acquisition are deliberately absent.
 * Empty scopes remain empty. Every event is placed once, in the earliest round
 * compatible with its category and ALL cited publishers/topics. Closer
 * geographic packages get the first compatible slots, with a turn for every tier. */
export function planGeographicEdition<T>(events:readonly GeographicEditionEvent<T>[],includeNeighborhood:boolean):GeographicEditionPlan<T> {
 if(!Array.isArray(events)||events.length>MAX_EVENTS||typeof includeNeighborhood!=='boolean')throw Error('ICEO2_EDITION_INPUT');
 const scopes=NEWS_GEOGRAPHIC_SCOPES.filter(scope=>includeNeighborhood||scope!=='neighborhood');
 const queues=new Map<Scope,Reservation<T>[]>(scopes.map(scope=>[scope,[]]));
 const identities=new Set<string>();let citationCount=0;
 for(const event of events){
  if(!event||!validIdentity(event.key,320)||identities.has(event.key)||!queues.has(event.scope)
   ||!validIdentity(event.category,8)||!(/^(?:other|\d{8})$/u.test(event.category))
   ||!Array.isArray(event.citationKeys)||event.citationKeys.length<2||event.citationKeys.length>MAX_CITATIONS-citationCount)throw Error('ICEO2_EDITION_EVENT');
  identities.add(event.key);
  const citations=new Set<string>();let publisher=false,topic=false;
  for(const key of event.citationKeys){
   if(!validIdentity(key,512)||citations.has(key))throw Error('ICEO2_EDITION_CITATION');
   if(key.startsWith('publisher:')&&key.length>10)publisher=true;
   else if(key.startsWith('topic:')&&key.length>6)topic=true;
   else throw Error('ICEO2_EDITION_CITATION');
   citations.add(key);
  }
  if(!publisher||!topic)throw Error('ICEO2_EDITION_CITATION');
  citationCount+=citations.size;
  queues.get(event.scope)!.push({event,keys:['category:'+event.category,...citations]});
 }
 const rounds:Round<T>[]=[];
 // A key's occupied initial prefix can never contain a compatible round.
 // Index it once rather than repeatedly scanning a single-publisher tail.
 const firstFree=new Map<string,number>();
 // Give every tier a turn in each sweep. Fill the current compatible package
 // before moving outward; do not reserve later rounds exclusively for one tier.
 const offsets=new Map<Scope,number>(scopes.map(scope=>[scope,0]));
 let remaining=events.length;
 const earliest=(entry:Reservation<T>):number=>{
  let index=0;
  for(const key of entry.keys)index=Math.max(index,firstFree.get(key)??0);
  while(index<rounds.length&&entry.keys.some(key=>rounds[index]!.used.has(key)))index++;
  return index;
 };
 const reserve=(scope:Scope,entry:Reservation<T>,index:number):void=>{
  const round=rounds[index]??{used:new Set<string>(),packages:new Map<Scope,T[]>()};
  if(index===rounds.length)rounds.push(round);
  const items=round.packages.get(scope)??[];items.push(entry.event.item);round.packages.set(scope,items);
  for(const key of entry.keys){
   round.used.add(key);
   if(index!==(firstFree.get(key)??0))continue;
   let next=index+1;while(rounds[next]?.used.has(key))next++;
   firstFree.set(key,next);
  }
 };
 while(remaining>0)for(const scope of scopes){
  const queue=queues.get(scope)!;let offset=offsets.get(scope)!;
  const head=queue[offset];if(!head)continue;
  const index=earliest(head);
  do{
   reserve(scope,queue[offset]!,index);offset++;remaining--;
  }while(offset<queue.length&&earliest(queue[offset]!)===index);
  offsets.set(scope,offset);
 }
 const items:T[]=[],packages={local:[] as number[],national:[] as number[],international:[] as number[],...(includeNeighborhood?{neighborhood:[] as number[]}: {})};
 const totals={local:0,national:0,international:0,...(includeNeighborhood?{neighborhood:0}: {})};
 for(const [index,round] of rounds.entries())for(const scope of scopes){
  const members=round.packages.get(scope);if(!members?.length)continue;
  const visits=packages[scope]!;
  while(visits.length<index)visits.push(0);
  visits.push(members.length);totals[scope]=totals[scope]!+members.length;
  for(const item of members)items.push(item);
 }
 if(items.length!==events.length||scopes.some(scope=>totals[scope]!==queues.get(scope)!.length))throw Error('ICEO2_EDITION_INTEGRITY');
 for(const scope of scopes)Object.freeze(packages[scope]);
 return Object.freeze({items:Object.freeze(items),coverage:Object.freeze(totals),geographicPackages:Object.freeze(packages)});
}
