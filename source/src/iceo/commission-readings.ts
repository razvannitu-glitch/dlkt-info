import type {Locale} from '../i18n/locale.js';
import type {EvidenceCard,SourceDefinition} from './contracts.js';
import {DAILY_FEEDS} from './daily-feeds.js';
import {extract} from './extract.js';
import {confirmsPublisherFieldLanguage} from './field-language.js';
import {COMMISSION_READING_LICENSE,commissionDocumentId,commissionReadingLocale,type NewsPage,type NewsPageItem,type PublisherReading} from './news-page-contracts.js';
import {readBounded} from './transport.js';

const source = DAILY_FEEDS.find(feed=>feed.id==='ec-press')!;
const cacheLifetime = 5 * 60_000;
const failureLifetime = 60_000;
const requestDeadline = 2_000;
type Feed = ReadonlyMap<string,EvidenceCard>;
type Entry = {expires:number; pending:Promise<Feed|null>};
const caches = new WeakMap<typeof fetch,Map<Locale,Entry>>();

function publisherSource(locale:Locale): SourceDefinition {
  const endpoint = 'https://ec.europa.eu/commission/presscorner/api/rss?language=' + locale + '&pagesize=50&pagenumber=0';
  return {...source,endpoint,feed:{...source.feed!,homeUrl:endpoint,articlePaths:['/commission/presscorner/detail/'+locale+'/']}};
}

/** Ignore English fallback items in localized channels and ambiguous document identifiers. */
export function commissionFeed(xml:string,locale:Locale,now:number):Feed {
  const cards = extract(xml,publisherSource(locale),now).cards;
  const rows = new Map<string,EvidenceCard>();
  const seen = new Set<string>();
  for(const card of cards) {
    const id = commissionDocumentId(card.sourceUrl,locale);
    if(!id) continue;
    if(seen.has(id)) {rows.delete(id);continue;}
    seen.add(id);rows.set(id,card);
  }
  return rows;
}

async function feed(locale:Locale,fetcher:typeof fetch,clock:()=>number):Promise<Feed|null> {
  let cache = caches.get(fetcher);
  if(!cache) {cache=new Map();caches.set(fetcher,cache);}
  const now = clock(), cached = cache.get(locale);
  if(cached && now<cached.expires) return cached.pending;
  const entry:Entry={expires:now+cacheLifetime,pending:Promise.resolve(null)};
  cache.set(locale,entry);
  entry.pending=(async()=>{
    try {
      const endpoint=publisherSource(locale).endpoint;
      const result=await fetcher(endpoint,{method:'GET',headers:{Accept:'application/rss+xml, application/xml, text/xml'},
        credentials:'omit',redirect:'error',signal:AbortSignal.timeout(requestDeadline)});
      const mime=result.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
      if(!result.ok||result.redirected||!['application/rss+xml','application/xml','text/xml'].includes(mime??'')) {
        await result.body?.cancel();throw Error('Publisher feed unavailable');
      }
      return commissionFeed(await readBounded(result,128*1024),locale,now);
    } catch {
      entry.expires=clock()+failureLifetime;
      return null;
    }
  })();
  return entry.pending;
}

function eligible(item:NewsPageItem):item is NewsPageItem & {kind:'global'} {
  return item.kind==='global' && !item.story && item.card.sourceState==='verified' &&
    item.card.publisher===source.publisher && item.card.licenseUrl===COMMISSION_READING_LICENSE &&
    item.card.sourceIds.length===1 && item.card.sourceIds[0]===source.id && commissionDocumentId(item.card.sourceUrl,'en')!==null;
}

// Press Corner prepends an English publisher dateline to localized excerpts. Strip that metadata only.
function publisherSummary(value:string):string|null {
  const summary=value.replace(/^European Commission [^.!?…]{1,100}?, \d{2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}(?:\s+|$)/u,'');
  if(/(?:\.\.\.|…)$/.test(summary)||(summary.match(/\p{L}+/gu)?.length??0)<6)return null;
  return summary;
}
const comparison=(value:string):string=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();

function reading(original:EvidenceCard,locale:Locale,english:Feed,target:Feed):PublisherReading|undefined {
  const id=commissionDocumentId(original.sourceUrl,'en');
  if(!id)return;
  const current=english.get(id),version=target.get(id);
  const summary=version?.summary && publisherSummary(version.summary);
  if(!current||!version||!summary||version.title.length>300||summary.length>1000||
     comparison(summary)===comparison(version.title)||comparison(version.title)===comparison(current.title)||
     (current.summary && comparison(summary)===comparison(publisherSummary(current.summary)??current.summary))||
     current.contentHash!==original.contentHash||current.sourceUrl!==original.sourceUrl||
     current.date!==original.date||version.date!==original.date||version.licenseUrl!==original.licenseUrl||
     !confirmsPublisherFieldLanguage(version.title,locale)||!confirmsPublisherFieldLanguage(summary,locale))return;
  return {locale,title:version.title,summary,url:version.sourceUrl,
    originalId:original.id,originalRevision:original.contentHash,credit:source.publisher,licenseUrl:COMMISSION_READING_LICENSE};
}

/** Only eligible single-source items can cause a public publisher read. Edition and originals remain immutable. */
export async function withCommissionReadings(page:NewsPage,fetcher:typeof fetch=fetch,clock:()=>number=Date.now):Promise<NewsPage> {
  const now=clock();
  if(Date.parse(page.expiresAt)-now<=requestDeadline||!commissionReadingLocale(page.language)||!page.items.some(eligible)||
     now>Date.parse(source.rightsReviewBy+'T23:59:59.999Z')||now<Date.parse(source.rightsCheckedAt+'T00:00:00.000Z'))return page;
  const [english,target]=await Promise.all([feed('en',fetcher,clock),feed(page.language,fetcher,clock)]);
  if(!english||!target)return page;
  let changed=false;
  const items=page.items.map(item=>{
    if(!eligible(item))return item;
    const projection=reading(item.card,page.language,english,target);
    if(!projection)return item;
    changed=true;
    return {...item,publisherReading:projection};
  });
  return changed?{...page,items}:page;
}
