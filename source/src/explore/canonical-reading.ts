import {NEWS_MAX_RESPONSE_BYTES,NEWS_SERVER_PAGE_SIZE,newsEditionExpiry,validNewsPage,type NewsPage,type NewsPageItem} from '../iceo/news-page-contracts.js';
import type {NewsStreamFilter} from '../iceo/news-stream.js';
import type {Locale} from '../i18n/locale.js';
import type {City} from '../local/contracts.js';
import {verifyPreparedEditorialReading,type EventBrief} from '../iceo/reviewed-event-briefs.js';

export interface ExploreReadingContext {
 readonly locale:Locale;readonly city:City|null;readonly countryCode:string|null;readonly category:NewsStreamFilter;
}
export interface ExploreReviewedReading {readonly brief:EventBrief;readonly expiry:number}
export interface ExploreReadingRow {readonly item:NewsPageItem;readonly page:NewsPage;readonly reviewed?:ExploreReviewedReading}
export interface ExploreReadingView {
 readonly rows:readonly ExploreReadingRow[];readonly page:NewsPage|null;readonly loading:boolean;readonly failed:boolean;
}
const INITIAL:ExploreReadingView=Object.freeze({rows:Object.freeze([]),page:null,loading:false,failed:false});
export function exploreReadingKey(context:ExploreReadingContext):string {
 return JSON.stringify([context.locale,context.city?.id??null,context.countryCode,context.category]);
}
function samePlaceSelection(a:ExploreReadingContext,b:ExploreReadingContext):boolean {
 return a.city?.id===b.city?.id&&a.countryCode===b.countryCode&&a.category===b.category;
}
function explorePageUrl(context:ExploreReadingContext,cursor:string|null):string{
 const query=new URLSearchParams({explore:'1',lang:context.locale,sourceScope:'all',selection:'browse',period:'recent',category:context.category,readingFields:'3'});
 if(context.city)query.set('city',context.city.id);
 if(context.countryCode)query.set('country',context.countryCode);
 if(cursor!==null)query.set('cursor',cursor);
 return '/api/news-page?'+query.toString();
}
function boundedResponse(fetcher:typeof fetch,url:string,signal:AbortSignal):Promise<Response>{
 return new Promise((resolve,reject)=>{
  const abort=():void=>{reject(Error('EXPLORE_READING_ABORTED'));};
  if(signal.aborted){abort();return;}signal.addEventListener('abort',abort,{once:true});
  void fetcher(url,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-DLKT-Edition-Pairs':'1'},signal}).then(response=>{
   signal.removeEventListener('abort',abort);if(signal.aborted){void response.body?.cancel().catch(()=>undefined);abort();return;}resolve(response);
  },(error:unknown)=>{signal.removeEventListener('abort',abort);reject(error);});
 });
}
async function boundedJson(response:Response,signal:AbortSignal):Promise<unknown>{
 const length=response.headers.get('content-length');
 if(!response.ok||!(response.headers.get('content-type')??'').toLowerCase().includes('application/json')||length!==null&&(!/^\d+$/u.test(length)||Number(length)>NEWS_MAX_RESPONSE_BYTES)){
  void response.body?.cancel().catch(()=>undefined);throw Error('EXPLORE_READING_UNAVAILABLE');
 }
 const reader=response.body?.getReader();if(!reader)throw Error('EXPLORE_READING_INVALID');
 const cancel=():void=>{void reader.cancel().catch(()=>undefined);};signal.addEventListener('abort',cancel,{once:true});
 const chunks:Uint8Array[]=[];let total=0;
 try{
  for(;;){signal.throwIfAborted();const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(total>NEWS_MAX_RESPONSE_BYTES){await reader.cancel();throw Error('EXPLORE_READING_INVALID');}chunks.push(part.value);}
  signal.throwIfAborted();const bytes=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)) as unknown;
 }finally{signal.removeEventListener('abort',cancel);reader.releaseLock();}
}
function matchingPage(value:unknown,context:ExploreReadingContext,now:number):value is NewsPage{
 return validNewsPage(value,now,context.city??undefined)&&value.explore===true&&value.language===context.locale
  &&value.cityId===(context.city?.id??null)&&value.countryCode===context.countryCode&&value.filter===context.category
  &&value.sourceScope==='all'&&(value.selection??'browse')==='browse'&&value.period==='recent'&&value.day===null&&value.positionLease===undefined;
}
const sortedCounts=(counts:Readonly<Record<string,number>>|undefined):readonly (readonly [string,number])[]|undefined=>counts&&Object.entries(counts).sort(([a],[b])=>a.localeCompare(b));
function editionSignature(page:NewsPage):string{
 return JSON.stringify([page.epoch,page.revision,page.generatedAt,page.startedAt,newsEditionExpiry(page),page.total,page.articleTotal,page.filteredTotal,
  sortedCounts(page.counts),sortedCounts(page.primaryCounts),sortedCounts({...page.coverage}),page.geographicPackages?.local,page.geographicPackages?.national,page.geographicPackages?.international]);
}
function originalKeys(item:NewsPageItem):readonly string[]{
 return ['item:'+item.key,...(item.story?['story:'+item.story.key]:[]),...[item,...(item.story?.related??[])].flatMap(source=>[
  'id:'+source.card.id,'url:'+source.card.sourceUrl,...(source.kind==='global'?['identity:'+source.card.identity]:[])])];
}
/** An independent public reading: all pagination remains bound to one exact, signed edition. */
export class ExploreReading {
 // The signed transport retains the locale of the committed edition. Presentation
 // chooses its current language separately; a new head uses that selected language.
 private context:ExploreReadingContext|null=null;
 private presentationContext:ExploreReadingContext|null=null;
 private key='';
 private request:AbortController|null=null;
 private seenCursors=new Set<string>();
 private current:ExploreReadingView=INITIAL;
 constructor(private readonly notify:()=>void,private readonly fetcher:typeof fetch=fetch,private readonly clock:()=>number=Date.now){}
 view():ExploreReadingView{return this.current;}
 clear():void{
  this.request?.abort();this.request=null;this.context=null;this.presentationContext=null;this.key='';this.seenCursors.clear();this.current=INITIAL;
 }
 select(context:ExploreReadingContext):void{
  const key=exploreReadingKey(context);
  if(this.context&&this.current.page&&samePlaceSelection(this.context,context)){
   this.presentationContext=context;return;
  }
  if(this.key===key)return;
  this.clear();this.key=key;this.context=context;this.presentationContext=context;void this.read(null);
 }
 refresh():void{const context=this.presentationContext;if(context){this.clear();this.select(context);}}
 next():void{
  const cursor=this.current.page?.nextCursor;if(this.current.loading||!cursor)return;
  if(Date.parse(newsEditionExpiry(this.current.page!))<=this.clock()){this.refresh();return;}
  void this.read(cursor);
 }
 private async read(cursor:string|null):Promise<void>{
  const context=this.context;if(context===null)return;
  const controller=new AbortController();this.request=controller;
  this.current={...this.current,loading:true,failed:false};this.notify();
  const prior=this.current;
  try{
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(12_000)]);
   const response=await boundedResponse(this.fetcher,explorePageUrl(context,cursor),signal);
   const page=await boundedJson(response,signal);
   if(this.request!==controller||controller.signal.aborted)return;
   if(!matchingPage(page,context,this.clock())||cursor===null&&prior.page!==null||cursor!==null&&(!prior.page||prior.page.nextCursor!==cursor||editionSignature(page)!==editionSignature(prior.page)))throw Error('EXPLORE_READING_INVALID');
   const keys=new Set(prior.rows.flatMap(row=>originalKeys(row.item)));const rows=[...prior.rows];
   let previousOrdinal=prior.page?.geographicPositions?.at(-1)??-1;
   for(const [index,item] of page.items.entries()){
    if(originalKeys(item).some(key=>keys.has(key)))throw Error('EXPLORE_READING_DUPLICATE');
    for(const key of originalKeys(item))keys.add(key);
    const ordinal=page.geographicPositions?.[index];if(ordinal!==undefined){if(ordinal<=previousOrdinal)throw Error('EXPLORE_READING_INVALID');previousOrdinal=ordinal;}
    rows.push({item,page});
   }
   if(rows.length>page.filteredTotal||page.nextCursor===null&&rows.length!==page.filteredTotal||page.nextCursor!==null&&(rows.length>=page.filteredTotal||this.seenCursors.has(page.nextCursor)||page.nextCursor===cursor))throw Error('EXPLORE_READING_INVALID');
   const sourceTotal=rows.reduce((sum,row)=>sum+(row.item.story?.sourceTotal??1),0);
   if(sourceTotal>page.articleTotal||page.filter==='all'&&page.nextCursor===null&&sourceTotal!==page.articleTotal)throw Error('EXPLORE_READING_INVALID');
   // Verify only already attached, complete, rights-reviewed copy. This is local WebCrypto,
   // not a catalogue or translation-provider request. An invalid receipt leaves the original.
   const checkedRows=await Promise.all(rows.slice(prior.rows.length).map(async row=>{
    const verified=row.item.editorialReading?await verifyPreparedEditorialReading(row.item,context.locale,row.item.editorialReading):undefined;
    return verified&&verified.expiry>this.clock()?{...row,reviewed:{brief:verified.brief,expiry:verified.expiry}}:row;
   }));
   signal.throwIfAborted();if(this.request!==controller||controller.signal.aborted)return;
   if(Date.parse(page.expiresAt)<=this.clock())throw Error('EXPLORE_READING_EXPIRED');
   if(page.nextCursor)this.seenCursors.add(page.nextCursor);
   this.current={page,rows:Object.freeze([...prior.rows,...checkedRows]),loading:false,failed:false};
  }catch{
   if(this.request!==controller||controller.signal.aborted)return;
   this.current={...prior,loading:false,failed:true};
  }finally{if(this.request===controller){this.request=null;this.notify();}}
 }
}
export {NEWS_SERVER_PAGE_SIZE as EXPLORE_PAGE_SIZE};
