/** Read-only, finite re-review diagnostic; never registered as a collector.
 * The production expiry gate is intentionally not called here: this measures
 * feed identity for previously reviewed sources awaiting operator re-review.
 * It cannot grant rights, publish, mutate source data, or invoke translation. */
import {ICEO_SOURCES} from '../source/.build/src/iceo/registry.js';
import {extract} from '../source/.build/src/iceo/extract.js';
import {readBounded} from '../source/.build/src/iceo/transport.js';
import {parseDocument, DomUtils} from '../source/node_modules/htmlparser2/dist/index.js';

const NOW = Date.now(), WINDOW_MS=86_400_000, MAX_BYTES=2_097_152;
const IDS=['nasa-news','usgs-news','fda-news','govuk-news','gv-world','gv-culture','eff-digital','360-news','ec-press'];
const NEW_USGS='https://www.usgs.gov/news/national-news-release/feed';
const SOURCES=IDS.map(id=>{
 const value=ICEO_SOURCES.find(source=>source.id===id&&source.adapter==='reviewed-feed');
 if(!value)throw Error('PROBE_SOURCE_NOT_REGISTERED');
 return value;
});
const tests=[...SOURCES.map(source=>({probe:source.id,source,url:source.endpoint})),
 {probe:'usgs-news-official-alternate',source:SOURCES.find(source=>source.id==='usgs-news'),url:NEW_USGS}];
const knownEndpoints=new Set(tests.map(test=>test.url));
const safeError=error=>error instanceof Error&&/^(?:SOURCE|PROBE)_[A-Z0-9_]{1,100}$/u.test(error.message)?error.message:
 error instanceof Error&&(error.name==='TimeoutError'||error.name==='AbortError')?'PROBE_TIMEOUT':'PROBE_UNAVAILABLE';
const sameURL=(left,right)=>{try{return new URL(left).href===new URL(right).href;}catch{return false;}};
const feedTypes=new Set(['application/rss+xml','application/atom+xml','application/xml','text/xml']);
async function get(url,kind){
 const response=await fetch(url,{headers:{
  Accept:kind==='feed'?'application/rss+xml, application/atom+xml, application/xml':'text/html, application/xhtml+xml',
  'User-Agent':'DLKT-Info-ICEO/1.0 (+https://www.dlkt.info)',
 },method:'GET',credentials:'omit',cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(8000)});
 const status=response.status;
 const type=(response.headers.get('content-type')??'').split(';')[0].trim().toLowerCase();
 const redirectedToKnownEndpoint=response.status>=300&&response.status<400&&(()=>{try {
   const location=response.headers.get('location');
   return location!==null&&knownEndpoints.has(new URL(location,url).href);
  }catch{return false;}})();
 const allowed=kind==='feed'?feedTypes.has(type):type==='text/html'||type==='application/xhtml+xml';
 if(!response.ok||!allowed){
  await response.body?.cancel();
  return {status,allowed,redirectedToKnownEndpoint,body:null};
 }
 try{return {status,allowed,redirectedToKnownEndpoint,body:await readBounded(response,MAX_BYTES)};}
 catch(error){return {status,allowed,redirectedToKnownEndpoint,body:null,error:safeError(error)};}
}
const homepageRequests=new Map();
async function homepage(source){
 if(!homepageRequests.has(source.homepage))homepageRequests.set(source.homepage,(async()=>{
  try{
   const result=await get(source.homepage,'html');
   if(result.body===null)return {status:result.status,parsed:false,urls:new Set(),error:result.error??null};
   const document=parseDocument(result.body);
   const urls=new Set();
   for(const node of DomUtils.findAll(element=>typeof element.attribs?.href==='string',document.children)){
    try{const href=new URL(node.attribs.href,source.homepage).href;if(knownEndpoints.has(href))urls.add(href);}catch{}
   }
   return {status:result.status,parsed:true,urls,error:null};
  }catch(error){return {status:null,parsed:false,urls:new Set(),error:safeError(error)};}
 })());
 return homepageRequests.get(source.homepage);
}
async function probe({probe,source,url}){
 const homePromise=homepage(source);
 let result;
 try{
  const read=await get(url,'feed');
  result={probe,endpoint:url,http:read.status,xmlContentType:read.allowed,redirectedToKnownEndpoint:read.redirectedToKnownEndpoint,
   identityAccepted:false,acceptedWindow:null,rejectedWindow:null,eligibleLast24:null,distinctPairsLast24:null,licenseMarkedPairsLast24:null,
   error:read.error??(read.body===null?'PROBE_HTTP_OR_TYPE_REJECTED':null)};
  if(read.body!==null){
   try{
    // Do not change any field-extraction rights or publisher-bound checks.
    const definition=sameURL(url,source.endpoint)?source:{...source,endpoint:url};
    const parsed=extract(read.body,definition,NOW);
    const eligible=parsed.cards.filter(card=>card.kind==='publication'&&card.dateLabel==='Published'&&Date.parse(card.date)>NOW-WINDOW_MS&&Date.parse(card.date)<=NOW);
    const pair=card=>typeof card.summary==='string'&&card.summary.trim().length>0&&card.summary.normalize('NFC').trim()!==card.title.normalize('NFC').trim();
    result={...result,identityAccepted:true,acceptedWindow:parsed.cards.length,rejectedWindow:parsed.rejected,eligibleLast24:eligible.length,
      distinctPairsLast24:eligible.filter(pair).length,licenseMarkedPairsLast24:eligible.filter(card=>pair(card)&&typeof card.licenseUrl==='string').length,error:null};
   }catch(error){result.error=safeError(error);}
  }
 }catch(error){result={probe,endpoint:url,http:null,identityAccepted:false,error:safeError(error)};}
 const home=await homePromise;
 console.log(JSON.stringify({...result,homepageHttp:home.status,homepageParsed:home.parsed,homepageDeclaresEndpoint:home.parsed?home.urls.has(url):null,homepageError:home.error,
  sourceReviewBy:source.rightsReviewBy,sourceReviewExpired:new Date(NOW).toISOString().slice(0,10)>source.rightsReviewBy}));
}
let cursor=0;
await Promise.all(Array.from({length:3},async()=>{while(cursor<tests.length)await probe(tests[cursor++]);}));
console.log(JSON.stringify({kind:'review-evidence-only',completed:tests.length,at:new Date(NOW).toISOString(),rightsChanged:false,publications:0,translationCalls:0}));
