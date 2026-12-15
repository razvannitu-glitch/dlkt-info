import type {NewsPage,NewsResolutionEntry} from './news-page-contracts.js';

/** A position is accounted for once. An unavailable original is never a read story. */
export interface NewsReadingResolutionLedger {
 readonly entries:readonly NewsResolutionEntry[];
 readonly unavailable:readonly NewsResolutionEntry[];
 readonly sourceCount:number;
 readonly counts:Readonly<Record<string,number>>;
 readonly primaryCounts:Readonly<Record<string,number>>;
 readonly coverage:Readonly<Record<string,number>>;
}

const EMPTY_COUNTS:Readonly<Record<string,number>>=Object.freeze({});
export const EMPTY_NEWS_RESOLUTION:NewsReadingResolutionLedger=Object.freeze({
 entries:Object.freeze([]),unavailable:Object.freeze([]),sourceCount:0,
 counts:EMPTY_COUNTS,primaryCounts:EMPTY_COUNTS,coverage:EMPTY_COUNTS,
});

const invalid=():never=>{throw Error('NEWS_PAGE_INVALID');};
const add=(counts:Record<string,number>,key:string):void=>{counts[key]=(counts[key]??0)+1;};

/** Called only after the complete page contract has been validated. Cross-page
 * reconciliation additionally rejects repeated positions, events and originals.
 * Categories are facets; primary categories and geographic positions are disjoint. */
export function appendNewsReadingResolution(previous:NewsReadingResolutionLedger,page:NewsPage):NewsReadingResolutionLedger {
 const range=page.resolution;
 if(!range||range.from!==previous.entries.length||range.to!==range.from+range.entries.length)return invalid();
 const entries=Object.freeze([...previous.entries,...range.entries]);
 if(entries.length>page.filteredTotal||entries.length>5000)return invalid();
 const keys=new Set<string>(),stories=new Set<string>(),sources=new Set<string>();
 const counts:Record<string,number>={},primaryCounts:Record<string,number>={},coverage:Record<string,number>={};
 const unavailable:NewsResolutionEntry[]=[];
 let sourceCount=0,editionPosition=-1;
 for(const [index,entry]of entries.entries()){
  if(entry.position!==index||entry.editionPosition<=editionPosition||keys.has(entry.key)||stories.has(entry.storyKey))return invalid();
  editionPosition=entry.editionPosition;keys.add(entry.key);stories.add(entry.storyKey);
  if(page.filter!=='all'&&!entry.categories.includes(page.filter))return invalid();
  add(primaryCounts,entry.primaryCategory);add(coverage,entry.scope);
  for(const category of entry.categories)add(counts,category);
  for(const source of entry.sources){
   const identity=source.kind+':'+source.id;
   if(sources.has(identity))return invalid();
   sources.add(identity);sourceCount++;
  }
  if(entry.outcome==='unavailable')unavailable.push(entry);
 }
 if(sourceCount>page.articleTotal||Object.entries(counts).some(([key,value])=>value>(page.counts[key]??-1))
  ||Object.entries(primaryCounts).some(([key,value])=>value>((page.primaryCounts??page.counts)[key]??-1))
  ||Object.entries(coverage).some(([key,value])=>value>(page.coverage[key as keyof typeof page.coverage]??-1)))return invalid();
 if(page.nextCursor===null){
  if(entries.length!==page.filteredTotal)return invalid();
  if(page.filter==='all'&&(sourceCount!==page.articleTotal
   ||Object.entries(page.counts).some(([key,value])=>(counts[key]??0)!==value)
   ||Object.entries(page.primaryCounts??page.counts).some(([key,value])=>(primaryCounts[key]??0)!==value)
   ||Object.entries(page.coverage).some(([key,value])=>(coverage[key]??0)!==value)))return invalid();
 }
 return Object.freeze({entries,unavailable:Object.freeze(unavailable),sourceCount,
  counts:Object.freeze(counts),primaryCounts:Object.freeze(primaryCounts),coverage:Object.freeze(coverage)});
}

/** Accounted unavailable positions reduce the displayed inventory, without
 * changing the signed plan's totals or counting these positions as news. */
export function unavailableNewsCounts(ledger:NewsReadingResolutionLedger):Readonly<Record<string,number>> {
 const counts:Record<string,number>={};
 for(const entry of ledger.unavailable)for(const category of entry.categories)add(counts,category);
 return Object.freeze(counts);
}
