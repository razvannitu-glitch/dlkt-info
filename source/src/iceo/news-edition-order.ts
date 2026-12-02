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
