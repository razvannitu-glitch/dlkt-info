import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';
import {defaultReadingLinkEvidence,observedStoryProjection,observedStoryMatch,checkDailyHome} from '../scripts/qa-live-reader.mjs';
import * as contract from '../source/public/news-page-contracts.js';
import {presentPublisherReading} from '../source/public/news-reading-fields.js';

// Reuse the existing component DOM fixture without importing or executing its tests.
const fixtureText=readFileSync(new URL('../source/tests/editorial-translation-reader.test.mjs',import.meta.url),'utf8');
function block(start,end){const a=fixtureText.indexOf(start),b=fixtureText.indexOf(end,a);assert.ok(a>=0&&b>a);return fixtureText.slice(a,b);}
const environment={assert};
runInNewContext(block('class TextFixture','function mounted(')+block('function node(document,original){','const trigger=')+
 block('function readingCard(document,original){',"test('every configured reading language")+'\nthis.fixture={dom,readingCard,ElementFixture};',environment);
const {dom,readingCard,ElementFixture}=environment.fixture;
const matches=ElementFixture.prototype.matches,queryAll=ElementFixture.prototype.querySelectorAll;
ElementFixture.prototype.matches=function(selector){
 const candidate=/^a\.([a-z-]+)\[href\]$/u.exec(selector);
 return candidate?this.tagName==='A'&&this.className.split(/\s+/u).includes(candidate[1])&&this.getAttribute('href')!==null:matches.call(this,selector);
};
ElementFixture.prototype.querySelectorAll=function(selector){return selector.includes(',')?[...new Set(selector.split(',').flatMap(part=>queryAll.call(this,part)))]:queryAll.call(this,selector);};
// Real source retained in the completed190 capture. The540 artifact identifies
// this card and a2-vs1 mismatch but omits the extra href; French prose below is synthetic.
const original={
 "kind": "global",
 "key": "article:75139d7466fa74513903fe84",
 "category": null,
 "card": {
  "id": "75139d7466fa74513903fe84",
  "date": "2026-12-14T10:48:59.000Z",
  "kind": "publication",
  "title": "Commission and High Representative present Blueprint to counter foreign information manipulation and interference",
  "topic": "public-affairs",
  "byline": "European Commission",
  "context": {
   "basis": "publisher-scope",
   "label": "European Union · Commission publisher scope",
   "boundary": "This is the declared scope of the publisher source, not an article-specific affected location or a statement that it applies to you.",
   "countries": []
  },
  "summary": "European Commission Press release Brussels, 14 Dec 2026 Today, the European Commission and the High Representative of the Union for Foreign Affairs and Security Policy have published a Blueprint for countering foreign information manipulation and interference (FIMI).",
  "version": null,
  "boundary": "European Commission publisher statement. Check the original decision, jurisdiction, dates and conditions before acting.",
  "deadline": null,
  "identity": "https://ec.europa.eu/commission/presscorner/detail/en/ip_26_2822",
  "dateLabel": "Published",
  "publisher": "European Commission",
  "sourceIds": [
   "ec-press"
  ],
  "sourceUrl": "https://ec.europa.eu/commission/presscorner/detail/en/ip_26_2822",
  "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
  "observedAt": "2026-12-14T23:02:48.272Z",
  "attribution": "Source: European Commission. © European Union, 2026, CC BY 4.0. Publisher feed listing or excerpt; original source linked. No logos, third-party media or endorsement.",
  "contentHash": "73c6537af134cfa94e6155f0118f4eab9fb2e14a256ac61f3f57f234b73f7d79",
  "sourceState": "verified"
 },
 "nf": {
  "version": "dlkt-nf-1",
  "headline": 0,
  "sourceId": "75139d7466fa74513903fe84",
  "essential": false,
  "frontpage": false,
  "relevance": 0,
  "discovered": false,
  "development": 1,
  "publishedAt": "2026-12-14T10:48:59.000Z",
  "localReference": false
 },
 "nativeReading": null,
 "editorialReading": null
};
const at=Date.parse('2026-12-14T23:04:47.757Z');
const page={language:'fr',countryCode:'CA',filter:'all',epoch:'14477'};
const reading={locale:'fr',title:'La Commission présente un plan contre la manipulation de l’information étrangère',
 summary:'La Commission européenne et la haute représentante ont présenté un plan pour lutter contre la manipulation de l’information et les ingérences étrangères.',
 url:'https://ec.europa.eu/commission/presscorner/detail/fr/ip_26_2822',originalId:original.card.id,
 originalRevision:original.card.contentHash,credit:original.card.publisher,licenseUrl:original.card.licenseUrl};
function fixture(publisher=true){
 const item={...structuredClone(original),...(publisher?{publisherReading:structuredClone(reading)}:{})};
 assert.equal(contract.validNewsPageItem(item,at,undefined,true),true);
 const projection=observedStoryProjection(item,page,contract),{document}=dom(),row=readingCard(document,item);
 const originalLink=row.querySelectorAll('a').find(link=>link.parentElement===row);assert.ok(originalLink);originalLink.className='source-link';
 if(publisher)presentPublisherReading(row,reading);
 const displayed=()=>({key:projection.key,id:projection.id,domStory:projection.domStory,category:projection.category,...defaultReadingLinkEvidence(row)});
 return {item,projection,document,row,originalLink,publisherLink:row.querySelector('[data-publisher-reading-source]'),displayed};
}
function extra(f,url,marked=false){const link=f.document.createElement('a');link.className='source-link';link.href=url;if(marked)link.dataset.publisherReadingSource='true';f.row.append(link);return link;}

test('the actual publisher renderer preserves the original and exposes its separately bound language citation',()=>{
 const f=fixture(),state=f.displayed();
 assert.deepEqual(state.urls,[original.card.sourceUrl]);
 assert.deepEqual(state.publisherReadingLinks,{active:true,urls:[reading.url]});
 assert.equal(state.urls.length+state.publisherReadingLinks.urls.length,2);
 assert.strictEqual(observedStoryMatch(state,[f.projection]).item,f.projection);
 assert.equal(f.originalLink.href,original.card.sourceUrl);
 assert.deepEqual(f.projection.publisherReading,{locale:'fr',url:reading.url,originalId:original.card.id,originalRevision:original.card.contentHash});
});

test('missing, changed, extra or relabelled originals still fail the exact original-link invariant',()=>{
 const cases=[
  ['missing',f=>f.originalLink.remove()],
  ['changed',f=>{f.originalLink.href='https://example.org/another-original';}],
  ['extra',f=>extra(f,'https://example.org/another-original')],
  ['original incorrectly marked as a publisher citation',f=>{f.originalLink.dataset.publisherReadingSource='true';}],
  ['publisher URL incorrectly presented as an original',f=>{delete f.publisherLink.dataset.publisherReadingSource;}],
 ];
 for(const [name,change]of cases){
  const f=fixture();change(f);
  for(const retained of [false,true])assert.equal(observedStoryMatch(f.displayed(),[f.projection],retained).code,'LIVE_DEFAULT_ORIGINAL_LINKS',name);
 }
});

test('publisher markers cannot authorize an arbitrary URL, a different edition or document, or absent provenance',()=>{
 const cases=[
  ['wrong document',f=>{f.publisherLink.href=reading.url.replace('2822','9999');}],
  ['wrong locale',f=>{f.publisherLink.href=reading.url.replace('/fr/','/de/');}],
  ['foreign host',f=>{f.publisherLink.href='https://example.org/fr/ip_26_2822';}],
  ['fragment',f=>{f.publisherLink.href=reading.url+'#unbound';}],
  ['missing citation',f=>f.publisherLink.remove()],
  ['marked arbitrary extra',f=>extra(f,'https://example.org/extra-citation',true)],
  ['marker on an inactive presentation',f=>{f.row.dataset.readingFields='original';}],
 ];
 for(const [name,change]of cases){
  const f=fixture();change(f);
  for(const retained of [false,true])assert.equal(observedStoryMatch(f.displayed(),[f.projection],retained).code,'LIVE_DEFAULT_PUBLISHER_LINKS',name);
 }
 const f=fixture();assert.equal(observedStoryMatch(f.displayed(),[{...f.projection,publisherReading:null}]).code,'LIVE_DEFAULT_PUBLISHER_LINKS');
});

test('publisher projection rejects mismatched source identity, revision, locale and document before matching DOM links',()=>{
 for(const change of [
  {originalId:'f'.repeat(24)},{originalRevision:'f'.repeat(64)},{locale:'de'},
  {url:reading.url.replace('2822','9999')},{url:'https://example.org/fr/ip_26_2822'},
 ]){
  const item={...original,publisherReading:{...reading,...change}};
  assert.equal(contract.validNewsPageItem(item,at,undefined,true),false);
  assert.throws(()=>observedStoryProjection(item,page,contract),/LIVE_BROWSE_PUBLISHER_READING_UNBOUND/);
 }
});

test('retained matching uses one exact source-and-publisher projection and keeps legacy originals valid',()=>{
 const f=fixture(),german={...f.item,publisherReading:{...reading,locale:'de',url:reading.url.replace('/fr/','/de/')}};
 assert.equal(contract.validNewsPageItem(german,at,undefined,true),true);
 const later=observedStoryProjection(german,{...page,language:'de'},contract);
 assert.equal(observedStoryMatch(f.displayed(),[later]).code,'LIVE_DEFAULT_PUBLISHER_LINKS');
 assert.strictEqual(observedStoryMatch(f.displayed(),[later,f.projection],true).item,f.projection);
 const legacy=fixture(false),displayed=legacy.displayed();delete displayed.publisherReadingLinks;
 assert.strictEqual(observedStoryMatch(displayed,[legacy.projection]).item,legacy.projection);
 const editorial=fixture(false);assert.strictEqual(observedStoryMatch(editorial.displayed(),[f.projection]).item,f.projection,'an optional publisher presentation may be superseded, while its original remains mandatory');
});

test('the explicit daily-home check enforces the same publisher-citation boundary',()=>{
 const f=fixture(),state={locale:'fr',selection:'nf',period:'today',busy:'false',stream:[f.displayed()]};
 const projected={...f.projection,category:f.projection.selectionIdentity.category};state.stream[0].category=projected.category;
 const entry={status:200,error:null,query:{readingFields:'3',selection:'nf',period:'today'},page:{selection:'nf',context:{period:'today',sourceScope:'all',language:'fr',day:{date:'2026-12-14',timeZone:'UTC'}},items:[projected],total:1,articleTotal:1,nextCursor:null}};
 assert.equal(checkDailyHome(state,entry).stories,1);
 assert.throws(()=>checkDailyHome({...state,stream:[{...state.stream[0],publisherReadingLinks:{active:true,urls:['https://example.org/wrong']}}]},entry),/DAILY_HOME_PUBLISHER_LINKS/);
 assert.throws(()=>checkDailyHome({...state,stream:[{...state.stream[0],urls:[]}]},entry),/DAILY_HOME_ORIGINAL_LINKS/);
});

test('failure evidence retains bounded URL hashes for the exact extra citation, without prose or raw URLs',()=>{
 const f=fixture(),wrong='https://example.org/unbound-citation';f.publisherLink.href=wrong;
 const result=observedStoryMatch(f.displayed(),[f.projection]);
 assert.equal(result.code,'LIVE_DEFAULT_PUBLISHER_LINKS');
 const hash=value=>createHash('sha256').update(value).digest('hex');
 assert.deepEqual(result.mismatch.publisherReadingLinks.urlSha256,[hash(wrong)]);
 assert.equal(result.mismatch.candidates[0].publisherReading.urlSha256,hash(reading.url));
 assert.deepEqual(result.mismatch.displayedUrlSha256,[hash(original.card.sourceUrl)]);
 assert.equal(JSON.stringify(result.mismatch).includes('https://'),false);
 assert.equal(JSON.stringify(result.mismatch).includes(reading.title),false);
 for(let i=0;i<12;i++)extra(f,'https://example.org/extra-'+i,true);
 const bounded=observedStoryMatch(f.displayed(),[f.projection]).mismatch.publisherReadingLinks;
 assert.equal(bounded.count,13);assert.equal(bounded.urlSha256.length,8);assert.equal(bounded.omitted,5);
});
