export interface NewsEditionOrdering<T> {
 readonly category:(item:T)=>string;
 readonly publisher:(item:T)=>string;
 /** Supported editorial evidence only. A negative result means the left item is stronger. */
 readonly comparePriority:(left:T,right:T)=>number;
 /** Publication time, then a stable identity; never input position or request time. */
 readonly compareStable:(left:T,right:T)=>number;
}
interface Candidate<T> {readonly item:T;readonly category:string;readonly publisher:string}
interface CategoryQueue<T> {readonly items:Candidate<T>[];offset:number}
/**
 * DLKT NF v1: one grouped story per active category in a global round.
 * Geography never starts another round. Each category keeps its strongest head;
 * publisher diversity only breaks equal editorial evidence between heads.
 * The next round avoids the preceding category while another is available:
 * diversity constrains eligibility, then the strongest eligible head wins.
 */
export function balanceNewsEdition<T>(items:readonly T[],ordering:NewsEditionOrdering<T>):readonly T[] {
 if(!Array.isArray(items)||items.length>5000)throw Error('NEWS_EDITION_ORDER_INPUT_INVALID');
 if(!ordering||typeof ordering.category!=='function'||typeof ordering.publisher!=='function'
  ||typeof ordering.comparePriority!=='function'||typeof ordering.compareStable!=='function')throw Error('NEWS_EDITION_ORDER_CONTEXT_INVALID');
 const queues=new Map<string,CategoryQueue<T>>();
 for(const item of items){
  const category=ordering.category(item),publisher=ordering.publisher(item);
  if(typeof category!=='string'||!category.trim()||typeof publisher!=='string'||!publisher.trim())throw Error('NEWS_EDITION_ORDER_IDENTITY_INVALID');
  const queue=queues.get(category)??{items:[],offset:0};
  queue.items.push({item,category,publisher:publisher.normalize('NFKC').trim().toLowerCase()});queues.set(category,queue);
 }
 const compare=(callback:(left:T,right:T)=>number,left:Candidate<T>,right:Candidate<T>):number=>{
  const result=callback(left.item,right.item);
  if(!Number.isFinite(result))throw Error('NEWS_EDITION_ORDER_COMPARISON_INVALID');
  return result;
 };
 for(const queue of queues.values())queue.items.sort((a,b)=>compare(ordering.comparePriority,a,b)||compare(ordering.compareStable,a,b));
 const result:T[]=[],pending=new Set(queues.keys()),exposure=new Map<string,number>();
 let previousCategory:string|null=null,previousPublisher:string|null=null;
 while(result.length<items.length){
  if(pending.size===0)for(const [category,queue]of queues)if(queue.offset<queue.items.length)pending.add(category);
  let candidates=[...pending].flatMap(category=>{
   const queue=queues.get(category)!,head=queue.items[queue.offset];return head===undefined?[]:[head];
  });
  const alternatives=candidates.filter(entry=>entry.category!==previousCategory);
  if(alternatives.length)candidates=alternatives;
  candidates.sort((a,b)=>compare(ordering.comparePriority,a,b)
   ||Number(a.publisher===previousPublisher)-Number(b.publisher===previousPublisher)
   ||(exposure.get(a.publisher)??0)-(exposure.get(b.publisher)??0)
   ||compare(ordering.compareStable,a,b));
  const selected=candidates[0];if(selected===undefined)throw Error('NEWS_EDITION_ORDER_EXHAUSTED');
  queues.get(selected.category)!.offset++;pending.delete(selected.category);
  exposure.set(selected.publisher,(exposure.get(selected.publisher)??0)+1);
  previousCategory=selected.category;previousPublisher=selected.publisher;result.push(selected.item);
 }
 return Object.freeze(result);
}


/** Stable identities from checked originals. A missing identity is ineligible, never synthesized. */
export interface NewsEditionIdentity {
 readonly category:string;readonly topic:string;readonly publisher:string;readonly story:string;
 readonly citationKeys?:readonly string[];
}
export function finiteEditionKeys(identity:NewsEditionIdentity):readonly string[] {
 return ['category:'+identity.category,'topic:'+identity.topic,'publisher:'+identity.publisher,'story:'+identity.story,...(identity.citationKeys??[])];
}
export interface FiniteNewsEditionOrdering<T> {
 readonly identity:(item:T)=>NewsEditionIdentity|null;
 readonly comparePriority:(left:T,right:T)=>number;
 readonly compareStable:(left:T,right:T)=>number;
}
const finiteIdentity=(value:NewsEditionIdentity|null):NewsEditionIdentity|null=>{
 if(value===null)return null;
 if(!value||[value.category,value.topic,value.publisher,value.story].some(key=>typeof key!=='string'||!key.trim()))throw Error('NEWS_EDITION_ORDER_IDENTITY_INVALID');
 return {...value,publisher:value.publisher.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ')};
};
/**
 * One finite NF selection from the entire checked corpus, strongest supported evidence first.
 * The displayed category, story and every cited publisher and topic are reserved for the reading.
 * Existing displayed originals reserve their identities across refreshes. Conflicts are omitted;
 * this is a priority-first selection, not a claim that every category can be covered.
 */
export function selectFiniteNewsEdition<T>(
 items:readonly T[],ordering:FiniteNewsEditionOrdering<T>,previous:readonly T[]=[],
):readonly T[] {
 if(!Array.isArray(items)||!Array.isArray(previous)||items.length>5000||previous.length>5000)throw Error('NEWS_EDITION_ORDER_INPUT_INVALID');
 if(!ordering||typeof ordering.identity!=='function'||typeof ordering.comparePriority!=='function'||typeof ordering.compareStable!=='function')throw Error('NEWS_EDITION_ORDER_CONTEXT_INVALID');
 const used=new Set<string>();
 const reserve=(keys:readonly string[]):void=>{for(const key of keys)used.add(key);};
 for(const item of previous){
  const identity=finiteIdentity(ordering.identity(item));
  const keys=identity&&finiteEditionKeys(identity);
  if(!keys||keys.some(key=>used.has(key)))throw Error('NEWS_EDITION_ORDER_PREFIX_INVALID');
  reserve(keys);
 }
 const compare=(callback:(a:T,b:T)=>number,a:T,b:T):number=>{
  const result=callback(a,b);if(!Number.isFinite(result))throw Error('NEWS_EDITION_ORDER_COMPARISON_INVALID');return result;
 };
 const candidates=items.flatMap(item=>{const identity=finiteIdentity(ordering.identity(item));return identity===null?[]:[{item,identity}];});
 candidates.sort((a,b)=>compare(ordering.comparePriority,a.item,b.item)||compare(ordering.compareStable,a.item,b.item)
  ||(a.identity.story<b.identity.story?-1:a.identity.story>b.identity.story?1:0));
 const selected:T[]=[];
 for(const candidate of candidates){
  const keys=finiteEditionKeys(candidate.identity);
  if(keys.some(key=>used.has(key)))continue;
  reserve(keys);selected.push(candidate.item);
 }
 return Object.freeze(selected);
}

/** Count shared dimensions once, even if an event cites several of the same publications. */
export function newsIdentityOverlap(keys:readonly string[],previous:ReadonlySet<string>):number {
 let category=false,topic=false,publisher=false;
 for(const key of keys){
  if(!previous.has(key))continue;
  if(key.startsWith('category:'))category=true;
  else if(key.startsWith('topic:'))topic=true;
  else if(key.startsWith('publisher:'))publisher=true;
 }
 return Number(category)+Number(topic)+Number(publisher);
}
