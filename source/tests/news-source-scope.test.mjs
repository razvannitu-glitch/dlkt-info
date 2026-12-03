import test from 'node:test';
import {parseDocument,DomUtils} from 'htmlparser2';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LOCALES,t} from '../.build/src/i18n/locale.js';
import {validNewsPage,validNewsSourceScope,newsOriginalLanguage,NEWS_PAGE_VERSION} from '../.build/src/iceo/news-page-contracts.js';
import {NEWS_CATEGORIES,newsCategory} from '../.build/src/iceo/news-taxonomy.js';
import {newsDayWindow} from '../.build/src/iceo/news-day.js';
import {findCity} from '../.build/src/local/cities.js';
import {newsCard} from '../.build/src/local/service.js';
import {NOW,iso,article,local,hash,syntheticNF} from './fixtures/news-corpus.mjs';
import {cardContent} from '../.build/src/iceo/card-validation.js';

const TIME=NOW+1000;
const global=(id,language='en',options={})=>{
 const card=article(id,{language,...options});
 if(language==='it'){
  const url='https://www.repubblica.it/politica/2026/11/22/news/national-fixture-425742775/';
  Object.assign(card,{sourceUrl:url,identity:url,id:hash(url).slice(0,24),publisher:'la Repubblica',title:'Il governo presenta la proposta al Parlamento',attribution:'Controlled Italian publisher fixture.'});
  card.contentHash=hash(cardContent(card));
 }
 return {kind:'global',card};
};
function pageFor(originals,{language='ro',sourceScope,city,period='recent'}={}){
 const items=originals.map(source=>syntheticNF({...source,key:(source.kind==='global'?'article:':'local:')+source.card.id,category:newsCategory(source.card)}));
 const counts=Object.fromEntries(['other',...NEWS_CATEGORIES.map(category=>category.id)].map(id=>[id,0]));
 for(const item of items)counts[item.category??'other']++;
 const localCount=items.filter(item=>item.kind==='local').length;
 return {version:NEWS_PAGE_VERSION,epoch:'1',revision:1,generatedAt:iso(NOW),startedAt:iso(TIME),expiresAt:iso(NOW+120000),
  language,...(sourceScope===undefined?{}:{sourceScope}),cityId:city?.id??null,countryCode:city?.countryCode??null,
  coverage:{national:0,local:localCount,international:items.length-localCount},period,day:period==='today'?newsDayWindow(TIME,city?.timezone??'UTC'):null,
  filter:'all',items,total:items.length,articleTotal:items.length,filteredTotal:items.length,counts,nextCursor:null};
}

test('all admits verified original languages while edition and legacy responses stay language-specific',()=>{
 const originals=['ro','en','ar','it'].map((language,index)=>global(100+index,language)),before=JSON.stringify(originals);
 const all=pageFor(originals,{sourceScope:'all'});assert.equal(validNewsPage(all,TIME),true);
 assert.equal(validNewsPage({...all,sourceScope:'edition'},TIME),false);
 const legacy={...all};delete legacy.sourceScope;assert.equal(validNewsPage(legacy,TIME),false);
 assert.equal(validNewsPage(pageFor([originals[0]]),TIME),true);
 assert.equal(validNewsPage(pageFor([originals[0]],{sourceScope:'edition'}),TIME),true);
 assert.deepEqual(originals.map(newsOriginalLanguage),['ro','en','ar','it']);
 assert.equal(JSON.stringify(originals),before,'source scope never translates or rewrites source evidence');
 for(const value of ['all','edition'])assert.equal(validNewsSourceScope(value),true);
 for(const value of ['',null,'ALL',false,'ro',{}]){
  assert.equal(validNewsSourceScope(value),false);assert.equal(validNewsPage({...all,sourceScope:value},TIME),false);
 }
 assert.equal(validNewsPage({...all,privateField:'unexpected'},TIME),false);
});

test('all preserves the original publication day, source-check deadline and local city authority',()=>{
 const yesterday=global(200,'en',{published:NOW-13*3600000});
 assert.equal(validNewsPage(pageFor([yesterday],{sourceScope:'all'}),TIME),true);
 assert.equal(validNewsPage(pageFor([yesterday],{sourceScope:'all',period:'today'}),TIME),false);
 const stale=global(201,'en',{observed:NOW-2*3600000});
 assert.equal(validNewsPage(pageFor([stale],{sourceScope:'all'}),TIME),false);
 const parsed=local(1),source={kind:'local',card:newsCard(parsed.snapshot.articles[0],parsed.city)};
 const all=pageFor([source],{language:'en',sourceScope:'all',city:parsed.city});
 assert.equal(newsOriginalLanguage(source),'ro');
 assert.equal(validNewsPage(all,TIME,parsed.city),true);
 assert.equal(validNewsPage({...all,sourceScope:'edition'},TIME,parsed.city),false);
 assert.equal(validNewsPage(all,TIME),false);
 assert.equal(validNewsPage(all,TIME,findCity('3165524')),false);
});

test('home defaults to every source language and filter controls cannot mutate reader language',()=>{
 const source=readFileSync('.build/src/iceo/browser.js','utf8'),html=readFileSync('public/iceo.html','utf8');
 assert.match(source,/let newsSourceScope = 'all';/u);
 assert.doesNotMatch(source,/home-news-english|homeSwitchEnglishEdition/u);
 assert.doesNotMatch(html,/home-news-english|Sources in English|English edition/u);
 const start=source.indexOf('bindNewsFilters({'),end=source.indexOf('// Automatic location and saved choices',start);
 assert.ok(start>=0&&end>start);
 const binding=source.slice(start,end);
 assert.match(binding,/newsFilter = selection\.category/u);assert.match(binding,/newsPeriod = selection\.period/u);assert.match(binding,/newsSourceScope = selection\.sourceScope/u);
 assert.doesNotMatch(binding,/reader-language|dispatchEvent|localStorage|contextualCity\s*=/u,'filters do not control reading language or location');
 for(const {code} of LOCALES)assert.ok(t(code,'homeNewsSourceLanguage').trim());
});
test('source-origin restriction is a select inside a secondary disclosure in a labelled native dialog',()=>{
 const nodes=DomUtils.findAll(node=>node.type==='tag',parseDocument(readFileSync('public/iceo.html','utf8')).children);
 const byId=id=>nodes.find(node=>node.attribs?.id===id),dialog=byId('home-news-options'),scope=byId('home-news-source-scope');
 assert.equal(dialog.name,'dialog');assert.equal(dialog.attribs['aria-labelledby'],'home-news-dialog-title');assert.equal(dialog.attribs.open,undefined);
 assert.equal(byId('home-news-options-toggle').name,'button');assert.equal(byId('home-news-options-toggle').attribs['aria-haspopup'],'dialog');
 assert.equal(scope.name,'select');assert.equal(byId('home-news-language-caption').attribs.for,scope.attribs.id);
 assert.equal(scope.parent.attribs.id,'home-news-language');assert.equal(scope.parent.parent.attribs.id,'home-news-advanced');
 assert.equal(scope.parent.parent.name,'details');assert.equal(scope.parent.parent.attribs.open,undefined);
 assert.deepEqual(scope.children.filter(node=>node.name==='option').map(node=>node.attribs.value),['all','edition']);
 assert.equal(byId('home-news-apply').attribs.type,'submit');assert.equal(byId('home-news-reset').attribs.type,'button');
 assert.equal(byId('home-news-options-close').attribs['data-i18n-label'],'close');
 assert.ok(byId('home-news-category'));assert.ok(byId('home-news-period'));assert.ok(byId('home-city'));
});
