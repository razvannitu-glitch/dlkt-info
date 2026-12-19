import {NEWS_GEOGRAPHIC_SCOPES,type NewsCountryCoverage,type NewsGeographicPackages} from './news-page-contracts.js';
import type {NewsCategoryId} from './news-taxonomy.js';

type Area=typeof NEWS_GEOGRAPHIC_SCOPES[number];
export interface GeographicEditionEvent<T> {
 readonly key:string;
 readonly scope:Area;
 readonly category:NewsCategoryId|'other';
 readonly citationKeys:readonly string[];
 readonly item:T;
}
export interface GeographicEditionPlan<T> {
 readonly items:readonly T[];
 readonly coverage:NewsCountryCoverage;
 readonly geographicPackages:NewsGeographicPackages;
}
type Entry<T>={payload:T;conflicts:readonly string[]};
type Lane<T>={area:Area;entries:Entry<T>[];next:number;rounds:Map<bigint,T[]>};

function clean(value:unknown,limit:number):value is string {
 return typeof value==='string'&&value.length>0&&value.length<=limit&&value===value.trim()&&!/[\x00-\x1f\x7f]/u.test(value);
}

/** The planner accepts admitted event identities exactly once. Every cited
 * publication and topic participates, including the secondary originals. */
function partition<T>(events:readonly GeographicEditionEvent<T>[],district:boolean):Lane<T>[] {
 const lanes=new Map<Area,Lane<T>>();
 for(const area of NEWS_GEOGRAPHIC_SCOPES){
  if(area!=='neighborhood'||district)lanes.set(area,{area,entries:[],next:0,rounds:new Map()});
 }
 const seen=new Set<string>();
 let remainingReferences=10_000;
 for(const event of events){
  const lane=lanes.get(event?.scope);
  if(!lane||!clean(event.key,320)||seen.has(event.key)||!clean(event.category,8)||!/^(?:other|\d{8})$/u.test(event.category)
   ||!Array.isArray(event.citationKeys)||event.citationKeys.length<2||event.citationKeys.length>remainingReferences)throw Error('ICEO2_EDITION_EVENT');
  seen.add(event.key);
  remainingReferences-=event.citationKeys.length;
  const keys=new Set<string>();
  let kinds=0;
  for(const reference of event.citationKeys){
   if(!clean(reference,512)||keys.has(reference))throw Error('ICEO2_EDITION_CITATION');
   if(/^publisher:.+/u.test(reference))kinds|=1;
   else if(/^topic:.+/u.test(reference))kinds|=2;
   else throw Error('ICEO2_EDITION_CITATION');
   keys.add(reference);
  }
  if(kinds!==3)throw Error('ICEO2_EDITION_CITATION');
  lane.entries.push({payload:event.item,conflicts:['category:'+event.category,...keys]});
 }
 return [...lanes.values()];
}

/** A bit denotes a round, never a story position. All masks are request-local,
 * bounded by the 5,000-event product limit and never serialized. */
class RoundIndex {
 private readonly busy=new Map<string,bigint>();
 firstAvailable(keys:readonly string[]):bigint {
  let unavailable=0n;
  for(const key of keys)unavailable|=this.busy.get(key)??0n;
  // Isolate the least significant zero bit, even after thousands of rounds.
  return (unavailable+1n)&~unavailable;
 }
 take(keys:readonly string[],slot:bigint):void {
  for(const key of keys)this.busy.set(key,(this.busy.get(key)??0n)|slot);
 }
}

/** Reserve provisional rounds nearest first. This exposes compatible stories
 * that would otherwise be blocked by the first deferred story in a queue.
 * Drop the reservations afterwards so the actual turns remain fair. */
export function prepareAreaQueues<T>(events:readonly GeographicEditionEvent<T>[]):readonly GeographicEditionEvent<T>[] {
 if(!Array.isArray(events)||events.length>5_000)throw Error('ICEO2_EDITION_INPUT');
 const lanes=partition<GeographicEditionEvent<T>>(events.map(event=>({...event,item:event})),true);
 const index=new RoundIndex(),result:GeographicEditionEvent<T>[]=[];
 for(const lane of lanes){
  let last=0n;
  for(const entry of lane.entries){
   const slot=index.firstAvailable(entry.conflicts);
   index.take(entry.conflicts,slot);
   if(slot>last)last=slot;
   const batch=lane.rounds.get(slot)??[];
   batch.push(entry.payload);
   lane.rounds.set(slot,batch);
  }
  for(let bit=1n;bit<=last;bit<<=1n){
   const batch=lane.rounds.get(bit);
   if(batch)result.push(...batch);
  }
 }
 return result;
}

export function planGeographicEdition<T>(events:readonly GeographicEditionEvent<T>[],includeNeighborhood:boolean):GeographicEditionPlan<T>{
 if(!Array.isArray(events)||events.length>5_000||typeof includeNeighborhood!=='boolean')throw Error('ICEO2_EDITION_INPUT');
 const lanes=partition<T>(events,includeNeighborhood),index=new RoundIndex();
 let last=0n,placed=0;
 // Each area fills one compatible package per pass. A blocked headline
 // defers to the next pass so a busy city cannot starve the country.
 while(placed<events.length){
  for(const lane of lanes){
   let entry=lane.entries[lane.next];
   if(!entry)continue;
   const slot=index.firstAvailable(entry.conflicts);
   if(slot>last)last=slot;
   const batch=lane.rounds.get(slot)??[];
   do{
    index.take(entry.conflicts,slot);
    batch.push(entry.payload);
    placed++;
    entry=lane.entries[++lane.next];
   }while(entry&&index.firstAvailable(entry.conflicts)===slot);
   lane.rounds.set(slot,batch);
  }
 }
 const counts={local:0,national:0,international:0,...(includeNeighborhood?{neighborhood:0}:{})};
 const sizes:Record<Area,number[]>={neighborhood:[],local:[],national:[],international:[]};
 const items:T[]=[];
 let round=0;
 for(let bit=1n;bit<=last;bit<<=1n,round++){
  for(const {area,rounds} of lanes){
   const batch=rounds.get(bit);
   if(!batch)continue;
   const visits=sizes[area];
   while(visits.length<round)visits.push(0);
   visits.push(batch.length);
   counts[area]=(counts[area]??0)+batch.length;
   items.push(...batch);
  }
 }
 if(items.length!==events.length||lanes.some(lane=>counts[lane.area]!==lane.entries.length))throw Error('ICEO2_EDITION_INTEGRITY');
 const geographicPackages=Object.freeze({
  local:Object.freeze(sizes.local),national:Object.freeze(sizes.national),international:Object.freeze(sizes.international),
  ...(includeNeighborhood?{neighborhood:Object.freeze(sizes.neighborhood)}:{}),
 });
 return Object.freeze({items:Object.freeze(items),coverage:Object.freeze(counts),geographicPackages});
}
