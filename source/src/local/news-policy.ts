import type {City} from './contracts.js';

export const NEWS_WINDOW_MS = 72 * 60 * 60 * 1000;
export const NEWS_CHECK_MS = 5 * 60 * 1000;
export type NewsTopic = 'transport' | 'education' | 'city' | 'utilities' | 'safety' | 'culture' | 'events' | 'economy' | 'environment';
type NewsGeographyPolicy =
  | {readonly kind:'folded-place-patterns';readonly patterns:readonly RegExp[];readonly excludeFirstWhen:RegExp}
  | {readonly kind:'literal-title-anchor';readonly anchor:string};
export interface NewsFeedDefinition {
  readonly id:string; readonly publisher:string; readonly language:string; readonly cityId:string; readonly countryCode:string; readonly timezone:string;
  readonly endpoint:string; readonly home:string; readonly title:string; readonly articlePattern:RegExp; readonly articlePaths?:readonly string[];
  readonly termsUrl:string; readonly rightsCheckedAt:string; readonly rightsReviewBy:string; readonly quoteLimit:number;
  readonly attribution:string; readonly creditAuthor?:true; readonly publisherCredit?:true; readonly licenseUrl?:string;
  readonly geography:NewsGeographyPolicy; readonly topicPolicy?:'city'; readonly titleOnly?:true;
  readonly excludedArticlePaths?:readonly string[];
}
// The existing local journalism policy is shared by the two reviewed sources.
// Its ordering and exact fallbacks are also used by the independent SQL guard.
const bucharestGeography:NewsGeographyPolicy=Object.freeze({kind:'folded-place-patterns',
  excludeFirstWhen:/\b(?:ganeasa|voluntari|tribunalul ilfov|judetul ilfov)\b|\b(?:langa|aproape de|in apropierea|din apropierea)\s+bucuresti\b/u,
  patterns:Object.freeze([/\b(?:bucuresti|bucharest)\b/gu,/\bsector(?:ul|ului)?\s*[1-6]\b/gu,
    /\b(?:metrorex|termoenergetica|pmb)\b/gu,
    /\b(?:drumul taberei|vatra noua|colosseum mall|pajura|parcul pantelimon|aleea privighetorilor|calea victoriei|piata universitatii)\b/gu])});
/** Operator-reviewed city capabilities. An article still needs its own place reference. */
export const CITY_NEWS_FEEDS:readonly NewsFeedDefinition[] = Object.freeze([
  Object.freeze({id:'bucharest-b365',publisher:'B365',language:'ro',cityId:'683506',countryCode:'RO',timezone:'Europe/Bucharest',
    endpoint:'https://b365.ro/feed/',home:'https://b365.ro/',title:'B365',articlePattern:/^\/[a-z0-9-]+-\d{4,}\/$/u,
    // Rechecked 2026-12-19: /despre-noi/ and /termeni-si-conditii/ retain the 250-character citation limit.
    // Exact RSS/robots checked. Older terms contain broader restrictions; retain only the current citation exception, no reproduction, adaptation or archive rights.
    termsUrl:'https://b365.ro/despre-noi/',rightsCheckedAt:'2026-12-19',rightsReviewBy:'2027-01-18',quoteLimit:250,
    geography:bucharestGeography,
    attribution:'Source: B365. Publisher headline and optional short excerpt. Read the original article for its full context.'}),
  Object.freeze({id:'bucharest-buletin',publisher:'Buletin de București',language:'ro',cityId:'683506',countryCode:'RO',timezone:'Europe/Bucharest',
    endpoint:'https://buletin.de/bucuresti/feed/',home:'https://buletin.de/bucuresti/',title:'Buletin de București',articlePattern:/^\/bucuresti\/[a-z0-9]+(?:-[a-z0-9]+)+\/$/u,
    // Rechecked 2026-12-19: /despre/ permits up to 500 characters with direct article credit;
    // /termeni-si-conditii/ and the configured RSS returned HTTP 200. Retain the narrower quote-only grant.
    termsUrl:'https://buletin.de/bucuresti/termeni-si-conditii/',rightsCheckedAt:'2026-12-19',rightsReviewBy:'2027-01-18',quoteLimit:500,
    creditAuthor:true,geography:bucharestGeography,
    excludedArticlePaths:Object.freeze(['/bucuresti/termeni-si-conditii/','/bucuresti/politica-de-confidentialitate/']),
    attribution:'Buletin de București · https://buletin.de/bucuresti/termeni-si-conditii/'}),
  Object.freeze({id:'osaka-city-press',publisher:'City of Osaka',language:'ja',cityId:'1853909',countryCode:'JP',timezone:'Asia/Tokyo',
    endpoint:'https://www.city.osaka.lg.jp/hodoshiryo/rss.xml',home:'https://www.city.osaka.lg.jp/hodoshiryo/0-Curr.html',title:'大阪市：報道発表資料',
    articlePaths:Object.freeze(['/hodoshiryo/']),articlePattern:/^\/hodoshiryo\/[a-z0-9_]+\/[0-9]{10}\.html$/u,
    // The municipal RSS policy licenses the feed as CC BY; the linked copyright policy
    // explicitly identifies CC BY 4.0 compatibility. Retain publisher-owned headlines only.
    // The 2026-12-19 review verified both policies, live RSS 2.0 and the exact channel identity.
    termsUrl:'https://www.city.osaka.lg.jp/main/site_policy/0000000148.html',rightsCheckedAt:'2026-12-19',rightsReviewBy:'2027-01-18',quoteLimit:300,
    publisherCredit:true,licenseUrl:'https://creativecommons.org/licenses/by/4.0/',titleOnly:true,topicPolicy:'city',
    geography:Object.freeze({kind:'literal-title-anchor',anchor:'大阪市'} as const),
    attribution:'Source: City of Osaka (大阪市ホームページ). CC BY 4.0. Original publisher headline; read the linked original for full context.'}),
]);
export interface LocalNewsArticle {
  readonly id:string; readonly sourceId:string; readonly title:string; readonly summary?:string; readonly publisher:string; readonly url:string;
  readonly publishedAt:string; readonly checkedAt:string; readonly validUntil:string; readonly topic:NewsTopic; readonly cityId:string;
  readonly geographyBasis:'article-place-reference'; readonly geoAnchors:readonly string[];
  readonly documentHash:string; readonly documentUrl:string; readonly attribution:string; readonly byline?:string; readonly licenseUrl?:string;
}
export interface NewsSourceHealth {
  readonly sourceId:string; readonly publisher:string; readonly feedUrl:string; readonly termsUrl:string;
  readonly state:'ready'|'partial'|'unavailable'; readonly checkedAt:string|null; readonly count:number; readonly rejected:number; readonly error:string|null;
}
export interface CityNewsSnapshot {readonly articles:readonly LocalNewsArticle[]; readonly sources:readonly NewsSourceHealth[]}
const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[<>\u0000-\u001f\u007f]/u.test(v);
const timestamp=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const fold=(value:string):string=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
export function newsFeedsFor(city:City):readonly NewsFeedDefinition[]{return CITY_NEWS_FEEDS.filter(s=>s.cityId===city.id&&s.countryCode===city.countryCode&&s.timezone===city.timezone);}
export function newsFeed(sourceId:string):NewsFeedDefinition|undefined{return CITY_NEWS_FEEDS.find(s=>s.id===sourceId);}
export function newsEndpoint(value:unknown):value is string{return typeof value==='string'&&CITY_NEWS_FEEDS.some(s=>s.endpoint===value);}
export function newsSourceForUrl(value:unknown):NewsFeedDefinition|undefined {
  if(typeof value!=='string'||value.length>2000)return undefined;
  try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.search||u.href!==value)return undefined;
    return CITY_NEWS_FEEDS.find(source=>new URL(source.home).origin===u.origin&&source.articlePattern.test(u.pathname)
      &&!source.excludedArticlePaths?.includes(u.pathname));
  }catch{return undefined;}
}
/** A conservative article-place reference; not a claim of distance, active incident or personal effect. */
export function newsGeographicAnchors(title:string,summary:string|undefined,sourceId:string,city:City):readonly string[]{
  const source=newsFeed(sourceId);if(!source||!newsFeedsFor(city).some(s=>s.id===source.id))return[];
  const policy=source.geography;
  // A municipal feed identifies a publisher, not a location. Require the exact
  // reviewed city token in the actual original title, never just channel metadata.
  if(policy.kind==='literal-title-anchor')return title.includes(policy.anchor)?[policy.anchor]:[];
  const value=title+(summary?' '+summary:''),normalized=fold(value),anchors:string[]=[];
  // A nearby town is not silently relabelled as the selected city. Infrastructure may still be a city reference.
  const outsideCity=policy.excludeFirstWhen.test(normalized),patterns=policy.patterns;
  for(let i=0;i<patterns.length;i++){
    if(i===0&&outsideCity)continue;
    const pattern=patterns[i];if(!pattern)continue;
    for(const match of normalized.matchAll(pattern)){
      const anchor=value.slice(match.index,match.index+match[0].length);
      if(!anchors.some(item=>fold(item)===fold(anchor)))anchors.push(anchor);
      if(anchors.length===6)return anchors;
    }
  }
  return anchors;
}
/** Topic classification is a transparent reading aid, not a measured importance score. */
export function newsTopic(title:string,summary?:string,sourceId?:string):NewsTopic{
  // Do not guess topic from a language without a reviewed classifier.
  if(sourceId!==undefined&&newsFeed(sourceId)?.topicPolicy==='city')return'city';
  const value=fold(title+(summary?' '+summary:''));
  if(/\b(?:termoficare|termoenergetica|apa calda|caldura|avarii|distributie a apei)\b/u.test(value))return'utilities';
  if(/\b(?:scoala|scoli|liceu|liceul|elevi|gradinita|gradinite|universitate|educatie)\b/u.test(value))return'education';
  if(/\b(?:deseuri|mediu|spatii verzi|poluare|garda de mediu)\b/u.test(value))return'environment';
  if(/\b(?:agresiune|arest|incendiu|evacuare|accident|politisti|politia)\b/u.test(value))return'safety';
  if(/\b(?:metrorex|metrou|magistrala|tramvai|autobuz|trafic|transport|trenuri|statie)\b/u.test(value))return'transport';
  if(/\b(?:festival|concert|eveniment|spectacol|targ|craciun)\b/u.test(value))return'events';
  if(/\b(?:muzeu|teatru|expozitie|cultura|cinema)\b/u.test(value))return'culture';
  if(/\b(?:preturi|salarii|locuri de munca|afaceri|economie)\b/u.test(value))return'economy';
  return'city';
}
export const NEWS_TOPIC_LABELS:Readonly<Record<NewsTopic,string>>=Object.freeze({transport:'Getting around',education:'Schools & education',city:'City life',utilities:'Essential services',safety:'Public safety',culture:'Arts & culture',events:'Things to do',economy:'Local economy',environment:'Environment'});
export function newsTopicLabel(topic:NewsTopic):string{return NEWS_TOPIC_LABELS[topic];}
// Older persisted snapshots used this exact credit pair. Accept its wire shape only through the prior review cutoff.
function validSourceCredit(value:Record<string,unknown>,source:NewsFeedDefinition,now:number):boolean{
  if(source.publisherCredit){
    if(value.byline!==source.publisher)return false;
  }else if(source.creditAuthor||source.licenseUrl){
    if(!text(value.byline,205)||!value.byline.startsWith('By ')||!value.byline.slice(3).trim())return false;
  }else if(value.byline!==undefined)return false;
  if(value.attribution===source.attribution&&value.licenseUrl===source.licenseUrl)return true;
  return source.id==='bucharest-buletin'&&new Date(now).toISOString().slice(0,10)<='2026-12-18'&&value.licenseUrl==='https://creativecommons.org/licenses/by/4.0/'
    &&value.attribution==='Source: Buletin de București. CC BY 4.0. Publisher headline and optional excerpt selected from the feed; the excerpt may be shortened. Read the original article.';
}
export function validLocalNewsArticle(value:unknown,city:City,now:number):value is LocalNewsArticle{
  if(!record(value)||!Number.isFinite(now)||!text(value.sourceId,80))return false;
  const source=newsFeed(value.sourceId);if(!source||!newsFeedsFor(city).some(s=>s.id===source.id)||value.cityId!==city.id
    ||new Date(now).toISOString().slice(0,10)>source.rightsReviewBy||value.publisher!==source.publisher||value.documentUrl!==source.endpoint
    ||newsSourceForUrl(value.url)?.id!==source.id||!text(value.id,100)||!new RegExp('^local-news:'+city.id+':'+source.id+':[a-f0-9]{24}$','u').test(value.id)
    ||!text(value.title,Math.min(300,source.quoteLimit))||(source.titleOnly&&Object.hasOwn(value,'summary'))||(value.summary!==undefined&&!text(value.summary,source.quoteLimit))
    ||value.title.length+(typeof value.summary==='string'?value.summary.length+1:0)>source.quoteLimit
    ||!validSourceCredit(value,source,now)
    ||value.geographyBasis!=='article-place-reference'||!Array.isArray(value.geoAnchors)||value.geoAnchors.length===0||value.geoAnchors.length>6
    ||typeof value.documentHash!=='string'||!/^[a-f0-9]{64}$/u.test(value.documentHash)
    ||!timestamp(value.publishedAt)||!timestamp(value.checkedAt)||!timestamp(value.validUntil))return false;
  const checked=Date.parse(value.checkedAt),published=Date.parse(value.publishedAt),until=Date.parse(value.validUntil);
  if(checked>now+5000||checked<=now-NEWS_CHECK_MS||published>now+300000||published<now-NEWS_WINDOW_MS
    ||until!==checked+NEWS_CHECK_MS||until<=now||value.topic!==newsTopic(value.title,value.summary,source.id))return false;
  const anchors=newsGeographicAnchors(value.title,value.summary,value.sourceId,city),geoAnchors=value.geoAnchors;
  return anchors.length===geoAnchors.length&&anchors.every((anchor,index)=>anchor===geoAnchors[index]);
}

/** Public terms links are distinct from metadata retained in source-check receipts. */
export function localNewsPublisherTerms(sourceId:string):string|null {
 const source=newsFeed(sourceId);
 if(!source)return null;
 return source.id==='bucharest-b365'?'https://b365.ro/conditii-de-utilizare-181192/':source.termsUrl;
}
