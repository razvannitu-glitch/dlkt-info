import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createNewsStorySourcesState,appendNewsStorySources,newsStorySourcesNode,newsReadingUpdatesNode} from '../.build/src/iceo/news-story-browser.js';
import {validNewsPage,validNewsStorySourcesPage,NEWS_PAGE_VERSION,NEWS_STORY_SOURCES_VERSION} from '../.build/src/iceo/news-page-contracts.js';
import {NEWS_CATEGORIES,newsCategory} from '../.build/src/iceo/news-taxonomy.js';
import {NewsContinuation} from '../.build/src/iceo/news-continuation.js';
import {NewsPageService,parseNewsPageRequest} from '../.build/src/iceo/news-page.js';
import {LOCALES,t as translate} from '../.build/src/i18n/locale.js';
import {findCity} from '../.build/src/local/cities.js';
import {newsCard} from '../.build/src/local/service.js';
import {NOW,iso,hash,article,local,syntheticNF,epoch,CorpusMemoryStore} from './fixtures/news-corpus.mjs';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {pressReviewCitation} from '../.build/src/iceo/source-links.js';

const TIME=NOW+1000,cursor=id=>'Y3Vyc29y'+id+'.'+'a'.repeat(43);
function fixture(count=27,{city,countryCode,language='en',sources,sourceScope}={}){
 const originals=sources??Array.from({length:count},(_,index)=>({kind:'global',card:article(index,{language})}));
 const primary=originals[0];assert.ok(primary);
 const item=syntheticNF({...primary,key:(primary.kind==='global'?'article:':'local:')+primary.card.id,category:newsCategory(primary.card),
  story:{key:'story:'+hash(originals.map(value=>value.card.id)),basis:'matching-headlines',related:originals.slice(1,4),sourceTotal:originals.length,
   nextSourcesCursor:originals.length>4?cursor(1):null}});
 const counts=Object.fromEntries(['other',...NEWS_CATEGORIES.map(value=>value.id)].map(key=>[key,0]));counts[item.category??'other']=1;
 const page={version:NEWS_PAGE_VERSION,epoch:'1',revision:1,generatedAt:iso(NOW),startedAt:iso(TIME),expiresAt:iso(NOW+120000),
  language,...(sourceScope===undefined?{}:{sourceScope}),cityId:city?.id??null,countryCode:city?.countryCode??countryCode??null,coverage:{national:0,local:primary.kind==='local'?1:0,international:primary.kind==='global'?1:0},
  period:'recent',day:null,filter:'all',items:[item],total:1,articleTotal:originals.length,filteredTotal:1,counts,nextCursor:null};
 assert.equal(validNewsPage(page,TIME,city),true,'controlled public group is valid');
 const response=(offset=4,overrides={})=>{
  const values=originals.slice(offset,offset+20);
  return {version:NEWS_STORY_SOURCES_VERSION,epoch:page.epoch,revision:page.revision,generatedAt:page.generatedAt,startedAt:page.startedAt,expiresAt:page.expiresAt,
   language:page.language,...(sourceScope===undefined?{}:{sourceScope}),cityId:page.cityId,countryCode:page.countryCode,period:page.period,day:page.day,filter:page.filter,
   storyKey:item.story.key,sourceTotal:originals.length,offset,sources:values,nextCursor:offset+values.length<originals.length?cursor(offset===4?2:3):null,...overrides};
 };
 return {page,item,originals,response,city};
}
function stateOf(value){const state=createNewsStorySourcesState(value.item,value.page,TIME,value.city);assert.ok(state);return state;}

test('source pages append every original once, retain the exact prefix and end at the declared source total',()=>{
 const value=fixture(47),state=stateOf(value),before=JSON.stringify(value.originals);
 assert.equal(state.sources.length,4);assert.equal(state.nextCursor,value.item.story.nextSourcesCursor);
 assert.equal(validNewsStorySourcesPage(value.response(),TIME),true);
 const second=appendNewsStorySources(state,value.response(),TIME);assert.ok(second);
 assert.equal(second.sources.length,24);assert.deepEqual(second.sources.slice(0,4),state.sources);
 const third=appendNewsStorySources(second,value.response(24),TIME);assert.ok(third);assert.equal(third.sources.length,44);
 const final=appendNewsStorySources(third,value.response(44),TIME);assert.ok(final);
 assert.equal(final.sources.length,47);assert.equal(final.nextCursor,null);assert.deepEqual(final.sources,value.originals);
 assert.equal(new Set(final.sources.map(source=>source.card.sourceUrl)).size,47);assert.equal(JSON.stringify(value.originals),before);
 assert.equal(state.sources.length,4);assert.ok(Object.isFrozen(state));assert.ok(Object.isFrozen(state.sources));
 assert.equal(appendNewsStorySources(final,value.response(44),TIME),null);
});

test('source pagination is independent of the main feed batch and its continuation cursor',()=>{
 const value=fixture(),items=Array.from({length:20},(_,index)=>{const card=article(100+index);return syntheticNF({kind:'global',key:'article:'+card.id,category:newsCategory(card),card});});
 const page={...value.page,items,total:21,filteredTotal:21,articleTotal:47,coverage:{national:0,local:0,international:21},counts:{...value.page.counts,[value.item.category]:21},nextCursor:cursor(9)};
 assert.equal(validNewsPage(page,TIME),true);
 const state=createNewsStorySourcesState(value.item,page,TIME);assert.ok(state);
 assert.equal(state.nextCursor,cursor(1));assert.equal(state.sources[0].card,value.item.card);
 assert.equal('nextCursor' in state.context,false);
});

test('another valid edition, language, city, period or category cannot contaminate a retained source group',()=>{
 const value=fixture(),state=stateOf(value),before=JSON.stringify(state);
 const alternatives=[
  value.response(4,{epoch:'2'}),value.response(4,{revision:2}),value.response(4,{generatedAt:iso(NOW-1000)}),
  value.response(4,{startedAt:iso(NOW+500)}),value.response(4,{expiresAt:iso(NOW+110000)}),
  value.response(4,{language:'ro',sources:Array.from({length:20},(_,id)=>({kind:'global',card:article(300+id,{language:'ro'})}))}),
  value.response(4,{filter:value.item.category}),
  value.response(4,{period:'today',day:{date:'2026-11-22',timeZone:'UTC',start:'2026-11-22T00:00:00.000Z',end:'2026-11-23T00:00:00.000Z'}}),
 ];
 for(const response of alternatives){assert.equal(validNewsStorySourcesPage(response,TIME),true);assert.equal(appendNewsStorySources(state,response,TIME),null);}
 const city=findCity('3165524');assert.ok(city);
 const otherCity=value.response(4,{cityId:city.id,countryCode:city.countryCode});
 assert.equal(validNewsStorySourcesPage(otherCity,TIME,city),true);assert.equal(appendNewsStorySources(state,otherCity,TIME,city),null);
 assert.equal(JSON.stringify(state),before);
});

test('story identity, total and offset are fixed independently of otherwise valid response metadata',()=>{
 const value=fixture(),state=stateOf(value);
 for(const response of [value.response(4,{storyKey:'story:'+hash('another story')}),value.response(4,{sourceTotal:28}),value.response(4,{offset:5})]){
  assert.equal(validNewsStorySourcesPage(response,TIME),true);assert.equal(appendNewsStorySources(state,response,TIME),null);
 }
 const otherDay=value.response(4,{period:'today',day:{date:'2026-11-22',timeZone:'UTC',start:'2026-11-22T00:00:00.000Z',end:'2026-11-23T01:00:00.000Z'}});
 assert.equal(appendNewsStorySources(state,otherDay,TIME),null);
 assert.equal(appendNewsStorySources(state,value.response(),Date.parse(value.page.expiresAt)),null);
});

test('duplicates from earlier pages and repeated or cyclic cursors leave every retained source unchanged',()=>{
 const value=fixture(67),state=stateOf(value),first=value.response(),before=JSON.stringify(state);
 const duplicate={...first,sources:[state.sources[0],...first.sources.slice(1)]};
 assert.equal(validNewsStorySourcesPage(duplicate,TIME),true);assert.equal(appendNewsStorySources(state,duplicate,TIME),null);
 for(const field of ['id','identity','sourceUrl']){
  const changed=structuredClone(first);changed.sources[0].card[field]=state.sources[0].card[field];
  assert.equal(appendNewsStorySources(state,changed,TIME),null,field);
 }
 assert.equal(appendNewsStorySources(state,{...first,nextCursor:state.nextCursor},TIME),null);
 const second=appendNewsStorySources(state,first,TIME);assert.ok(second);
 assert.equal(validNewsStorySourcesPage(value.response(24,{nextCursor:state.nextCursor}),TIME),true);
 assert.equal(appendNewsStorySources(second,value.response(24,{nextCursor:state.nextCursor}),TIME),null);
 assert.equal(JSON.stringify(state),before);
});

test('real parsed local originals require their validated city and retain all article metadata',()=>{
 const parsed=local(3),sources=parsed.snapshot.articles.map(value=>({kind:'local',card:newsCard(value,parsed.city)}));
 const value=fixture(sources.length,{city:parsed.city,language:'ro',sources}),before=JSON.stringify(sources),state=stateOf(value);
 assert.equal(state.sources.length,3);assert.equal(state.nextCursor,null);assert.equal(JSON.stringify(state.sources),before);
 assert.equal(createNewsStorySourcesState(value.item,value.page,TIME),null);
 assert.equal(createNewsStorySourcesState(value.item,value.page,TIME,findCity('3165524')),null);
 const plain={...value.item};delete plain.story;assert.equal(createNewsStorySourcesState(plain,value.page,TIME,parsed.city),null);
});

class TextFixture {
 constructor(text){this.textContent=text;this.parentElement=null;}
 remove(){if(this.parentElement){const list=this.parentElement.children;list.splice(list.indexOf(this),1);this.parentElement=null;}}
}
class ElementFixture extends EventTarget {
 constructor(tag,document){super();this.tagName=tag.toUpperCase();this.ownerDocument=document;this.parentElement=null;this.children=[];this.attributes={};this.dataset={};this.className='';this.open=false;this.hidden=false;this.disabled=false;this.focusCount=0;}
 get disabled(){return this._disabled;}
 set disabled(value){this._disabled=Boolean(value);if(this._disabled&&this.ownerDocument.activeElement===this)this.ownerDocument.activeElement=this.ownerDocument.body;}
 get isConnected(){return this===this.ownerDocument.body||Boolean(this.parentElement?.isConnected);}
 get textContent(){return this.children.map(child=>child.textContent).join('');}
 set textContent(value){for(const child of this.children)child.parentElement=null;this.children=[];if(value)this.append(new TextFixture(String(value)));}
 append(...nodes){for(const node of nodes){node.remove();node.parentElement=this;this.children.push(node);}}
 remove(){if(this.parentElement){const list=this.parentElement.children;list.splice(list.indexOf(this),1);this.parentElement=null;}}
 setAttribute(name,value){this.attributes[name]=String(value);}
 removeAttribute(name){delete this.attributes[name];}
 getAttribute(name){return this.attributes[name]??null;}
 matches(selector){return selector.startsWith('.')?this.className.split(/\s+/u).includes(selector.slice(1)):this.tagName.toLowerCase()===selector;}
 querySelectorAll(selector){const result=[];for(const child of this.children){if(!(child instanceof ElementFixture))continue;if(child.matches(selector))result.push(child);result.push(...child.querySelectorAll(selector));}return result;}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
 focus(){this.ownerDocument.activeElement=this;this.focusCount++;}
}
function dom(t,fetcher){
 const previousDocument=Object.getOwnPropertyDescriptor(globalThis,'document'),previousFetch=globalThis.fetch,previousNow=Date.now;
 const document={activeElement:null,createElement(tag){return new ElementFixture(tag,this);},createTextNode(text){return new TextFixture(text);}};document.body=document.createElement('body');
 Object.defineProperty(globalThis,'document',{configurable:true,value:document});globalThis.fetch=fetcher;Date.now=()=>TIME;
 t.after(()=>{if(previousDocument)Object.defineProperty(globalThis,'document',previousDocument);else delete globalThis.document;globalThis.fetch=previousFetch;Date.now=previousNow;});
 return document;
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
function mounted(document,value,language='en'){
 const details=newsStorySourcesNode(value.item,value.page,language,value.city);assert.ok(details);document.body.append(details);details.open=true;
 return {details,button:details.querySelector('button'),list:details.querySelector('ol'),status:details.querySelector('.news-story-sources-status')};
}

test('constructing or opening a candidate disclosure makes no request, and every original label/link/date stays exact',t=>{
 let requests=0;const document=dom(t,()=>{requests++;throw Error('Unexpected automatic request');}),value=fixture(4),before=JSON.stringify(value);
 for(const {code} of LOCALES){
  const details=newsStorySourcesNode(value.item,value.page,code);assert.ok(details);assert.equal(details.isConnected,false);
  details.open=true;details.dispatchEvent(new Event('toggle'));
  const links=details.querySelectorAll('a'),times=details.querySelectorAll('time');
  assert.deepEqual(links.map(link=>link.textContent),value.originals.map(source=>source.card.title));
  assert.deepEqual(links.map(link=>link.href),value.originals.map(source=>source.card.sourceUrl));
  assert.deepEqual(times.map(time=>time.dateTime),value.originals.map(source=>source.card.date));
  assert.ok(links.every(link=>link.rel==='noopener noreferrer'&&link.target==='_blank'&&link.dir==='auto'));
  assert.ok(details.textContent.includes(translate(code,'storyReportsNote')));assert.equal(details.querySelector('button').hidden,true);
 }
 const pending=fixture(),detached=newsStorySourcesNode(pending.item,pending.page,'en');detached.open=true;detached.querySelector('button').dispatchEvent(new Event('click'));
 assert.equal(requests,0);assert.equal(JSON.stringify(value),before);assert.equal(document.body.children.length,0);
});

test('a manual request appends validated sources after the prefix and focuses the first new original only when the button still has focus',async t=>{
 const value=fixture(),calls=[];let release;
 const document=dom(t,function(input,options){assert.equal(this,undefined);calls.push({input,options});return new Promise(resolve=>{release=resolve;});});
 const view=mounted(document,value),prefix=[...view.list.children];view.button.focus();view.button.dispatchEvent(new Event('click'));
 assert.equal(calls.length,1);assert.equal(view.button.disabled,false);assert.equal(view.button.getAttribute('aria-disabled'),'true');assert.equal(document.activeElement,view.button);assert.equal(view.details.getAttribute('aria-busy'),'true');
 assert.equal(calls[0].input,'/api/news-page?'+new URLSearchParams({sources:value.item.story.nextSourcesCursor}).toString());
 assert.equal(calls[0].options.credentials,'omit');assert.equal(calls[0].options.cache,'no-store');
 view.button.dispatchEvent(new Event('click'));assert.equal(calls.length,1);
 release(json(value.response()));await flush();
 assert.equal(view.list.children.length,24);assert.deepEqual(view.list.children.slice(0,4),prefix);
 assert.equal(document.activeElement,view.list.children[4].querySelector('a'));assert.equal(view.button.disabled,false);
 assert.equal(view.details.getAttribute('aria-busy'),null);
 const another=document.createElement('button');document.body.append(another);view.button.focus();view.button.dispatchEvent(new Event('click'));another.focus();
 release(json(value.response(24)));await flush();
 assert.equal(view.list.children.length,27);assert.equal(view.button.hidden,true);assert.equal(document.activeElement,another);
 assert.deepEqual(view.list.querySelectorAll('a').map(link=>link.href),value.originals.map(source=>source.card.sourceUrl));
});

test('unavailable or cross-context responses leave the original list and cursor intact and permit a bounded manual retry',async t=>{
 const value=fixture(),calls=[];let response=new Response('',{status:503});
 const document=dom(t,(input)=>{calls.push(input);return Promise.resolve(response);}),view=mounted(document,value);
 view.button.dispatchEvent(new Event('click'));await flush();
 assert.equal(view.list.children.length,4);assert.equal(view.button.disabled,false);assert.match(view.status.textContent,/unavailable/iu);
 response=json(value.response(4,{epoch:'2'}));view.button.dispatchEvent(new Event('click'));await flush();assert.equal(view.list.children.length,4);
 response=json(value.response());view.button.dispatchEvent(new Event('click'));await flush();assert.equal(view.list.children.length,24);
 assert.equal(new Set(calls).size,1);assert.equal(calls.length,3);
});

test('an expired edition keeps its original links visible and never retries the expired cursor',async t=>{
 let requests=0;const value=fixture(),document=dom(t,()=>{requests++;return Promise.resolve(new Response('',{status:410}));}),view=mounted(document,value);
 view.button.dispatchEvent(new Event('click'));await flush();
 assert.equal(requests,1);assert.equal(view.list.children.length,4);assert.equal(view.button.disabled,true);assert.match(view.status.textContent,/expired/iu);
 view.button.dispatchEvent(new Event('click'));assert.equal(requests,1);
 const fresh=mounted(document,value);Date.now=()=>Date.parse(value.page.expiresAt);fresh.button.dispatchEvent(new Event('click'));await flush();
 assert.equal(requests,1);assert.equal(fresh.button.disabled,true);assert.equal(fresh.list.children.length,4);
});

test('closing or detaching a disclosure during a request cannot append into an abandoned view',async t=>{
 const value=fixture();let release,signal,requests=0;
 const document=dom(t,(_input,options)=>{requests++;signal=options.signal;return new Promise(resolve=>{release=resolve;});}),view=mounted(document,value);
 view.button.dispatchEvent(new Event('click'));view.details.open=false;view.details.dispatchEvent(new Event('toggle'));
 assert.equal(signal.aborted,true);release(json(value.response()));await flush();assert.equal(view.list.children.length,4);assert.equal(view.button.disabled,false);
 view.details.open=true;view.button.dispatchEvent(new Event('click'));view.details.remove();release(json(value.response()));await flush();
 assert.equal(requests,2);assert.equal(view.list.children.length,4);assert.equal(view.details.getAttribute('aria-busy'),null);
});

test('source disclosure styles inherit approved card tones and keep readable wrapping and keyboard targets',()=>{
 const css=readFileSync('public/news-story.css','utf8');
 assert.match(css,/\.info-card \.news-story-sources\{[^}]*width:100%[^}]*var\(--card-bg/u);
 assert.match(css,/\.news-story-sources-more\{[^}]*min-height:44px/u);
 assert.match(css,/\.news-story-source-link\{[^}]*overflow-wrap:anywhere/u);
 assert.match(css,/:focus-visible\{outline:2px solid var\(--reader-focus,var\(--black\)\)/u);
 assert.match(css,/\.news-story-sources-more\[hidden\]/u);
 assert.doesNotMatch(css,/#(?:[0-9a-f]{3}){1,2}\b/iu);
});

test('story continuation binds source scope and accepts explicit edition for a legacy edition',()=>{
 const value=fixture(27,{sourceScope:'all'}),state=stateOf(value);
 const edition=value.response(4,{sourceScope:'edition'});assert.equal(validNewsStorySourcesPage(edition,TIME),true);
 assert.equal(appendNewsStorySources(state,edition,TIME),null);
 const missing=value.response();delete missing.sourceScope;assert.equal(validNewsStorySourcesPage(missing,TIME),true);
 assert.equal(appendNewsStorySources(state,missing,TIME),null);
 assert.equal(appendNewsStorySources(state,value.response(),TIME).sources.length,24);
 const legacy=fixture(),old=stateOf(legacy);
 assert.equal(appendNewsStorySources(old,legacy.response(4,{sourceScope:'edition'}),TIME).sources.length,24);
});

test('all-source disclosures label every original language without rewriting or relabelling headlines',t=>{
 const languages=['en','ro','ar','it'];
 const sources=languages.map((language,index)=>{
  const card=article(700+index,{language});
  if(language==='it'){
   const url='https://www.repubblica.it/politica/2026/11/22/news/national-fixture-425742775/';
   Object.assign(card,{sourceUrl:url,identity:url,id:hash(url).slice(0,24),publisher:'la Repubblica',title:'Il governo presenta la proposta al Parlamento',attribution:'Controlled Italian publisher fixture.'});
   card.contentHash=hash(cardContent(card));
  }
  return {kind:'global',card};
 });
 const value=fixture(4,{language:'ro',sourceScope:'all',sources}),before=JSON.stringify(value);
 const document=dom(t,()=>{throw Error('No automatic source request');}),view=mounted(document,value,'ro');
 const links=view.list.querySelectorAll('a'),labels=view.list.querySelectorAll('span').filter(node=>node.dataset.originalLanguage);
 assert.deepEqual(links.map(node=>node.textContent),sources.map(source=>source.card.title));
 assert.deepEqual(links.map(node=>node.lang),languages);assert.ok(links.every(node=>node.getAttribute('translate')==='no'));
 assert.deepEqual(labels.map(node=>node.dataset.originalLanguage),languages);
 assert.ok(labels.every(node=>node.textContent.length>0));
 assert.equal(JSON.stringify(value),before);assert.equal(document.body.children.length,1);
});

test('Romanian press-review citations stay visible and linked in grouped originals without automatic requests',t=>{
 let requests=0;const document=dom(t,()=>{requests++;throw Error('Unexpected source request');});
 const sources=[['Descopera','https://www.descopera.ro/stiinta/controlled-source'],['Spotmedia.ro','https://spotmedia.ro/stiri/stiinta/controlled-source']].map(([publisher,sourceUrl],index)=>{
  // Synthetic rendering record at the existing controlled test clock.
  const original=article(600+index,{language:'ro'}),card={...original,publisher,sourceUrl,identity:sourceUrl};
  card.id=hash(card.identity).slice(0,24);card.contentHash=hash(cardContent(card));
  return {kind:'global',card};
 });
 const value=fixture(2,{language:'ro',sources}),before=JSON.stringify(value);
 const details=newsStorySourcesNode(value.item,value.page,'ro');assert.ok(details);document.body.append(details);
 const rendered=details.querySelectorAll('li');assert.equal(rendered.length,2);
 for(let index=0;index<2;index++){
  const source=sources[index],citation=pressReviewCitation(source.card.sourceUrl),links=rendered[index].querySelectorAll('a');
  assert.ok(links.some(link=>link.textContent===citation.label&&link.href===citation.homeUrl));
  assert.ok(links.some(link=>link.textContent===source.card.title&&link.href===source.card.sourceUrl));
  assert.ok(links.some(link=>link.textContent==='Deschide sursa'&&link.href===source.card.sourceUrl));
  assert.ok(links.every(link=>link.target==='_blank'&&link.rel==='noopener noreferrer'));
 }
 assert.equal(requests,0);assert.equal(JSON.stringify(value),before);
});

test('same-card update disclosure shows latest changed original once with its own published and checked timestamps',t=>{
 let requests=0;dom(t,()=>{requests++;throw Error('Unexpected request');});
 const value=fixture(3),source=value.originals[0],second=value.originals[1];
 const changed={kind:'global',card:{...source.card,title:'Publisher correction preserves the original identity',observedAt:iso(NOW+500)}};
 changed.card.contentHash=hash(cardContent(changed.card));
 const updates=[
  {item:value.item,edition:{...value.page,epoch:'2'},changes:[source,second],sourceCountIncreased:true},
  {item:value.item,edition:{...value.page,epoch:'3'},changes:[changed],sourceCountIncreased:false},
 ],before=JSON.stringify(updates);
 const details=newsReadingUpdatesNode(updates,'ro');assert.ok(details);
 assert.equal(details.open,false);assert.equal(details.dataset.newsUpdates,'true');
 const list=details.children.find(node=>node.className?.includes('news-reading-updates-list'));
 assert.equal(list.children.length,2,'a second version of the same original occupies the same update row');
 assert.deepEqual(list.children.map(row=>row.dataset.updateSourceId),[source.card.id,second.card.id]);
 assert.deepEqual(list.children.map(row=>row.dataset.updateEpoch),['3','2']);
 assert.deepEqual(list.children.map(row=>row.querySelector('a').textContent),[changed.card.title,second.card.title]);
 assert.deepEqual(list.children.map(row=>row.querySelector('a').href),[source.card.sourceUrl,second.card.sourceUrl]);
 assert.deepEqual(list.children.map(row=>row.querySelectorAll('time').map(time=>time.dateTime)),[
  [changed.card.date,changed.card.observedAt],[second.card.date,second.card.observedAt],
 ]);
 assert.equal(requests,0);assert.equal(JSON.stringify(updates),before);assert.match(details.querySelector('summary').textContent,/2/u);
 assert.equal(newsReadingUpdatesNode([],'ro'),null);
});

test('a count-only source increase exposes a validated current group without inventing changed originals',t=>{
 let requests=0;dom(t,()=>{requests++;throw Error('Unexpected request');});
 const value=fixture(27),update={item:value.item,edition:value.page,changes:[],sourceCountIncreased:true};
 const details=newsReadingUpdatesNode([update],'en');assert.ok(details);
 const changes=details.children.find(node=>node.className?.includes('news-reading-updates-list'));
 assert.equal(changes.children.length,0);
 const sources=details.children.find(node=>node.dataset?.currentUpdateSources==='true');assert.ok(sources);
 assert.match(sources.querySelector('summary').textContent,/27/u);
 assert.deepEqual(sources.querySelectorAll('a').map(link=>link.href),value.originals.slice(0,4).map(source=>source.card.sourceUrl));
 assert.equal(sources.querySelector('button').hidden,false);assert.equal(requests,0);
});

test('expired update receipts retain their original links and checks without rebuilding a live source cursor',t=>{
 let requests=0;dom(t,()=>{requests++;throw Error('Unexpected request');});
 const value=fixture(27),edition={...value.page,expiresAt:iso(TIME-1)};
 const details=newsReadingUpdatesNode([{item:value.item,edition,changes:[value.originals[0]],sourceCountIncreased:true}],'ro');
 assert.ok(details);assert.equal(details.children.some(node=>node.dataset?.currentUpdateSources==='true'),false);
 assert.equal(details.querySelector('a').href,value.originals[0].card.sourceUrl);
 assert.equal(details.querySelectorAll('time').find(time=>time.dataset.updateChecked==='true').dateTime,value.originals[0].card.observedAt);
 assert.match(details.textContent,/expirat/u);assert.equal(requests,0);assert.equal(edition.expiresAt,iso(TIME-1));
});

test('large retained update lists render one bounded batch and expand only on a reader action',t=>{
 let requests=0;const document=dom(t,()=>{requests++;throw Error('Unexpected request');}),value=fixture(27);
 const details=newsReadingUpdatesNode([{item:value.item,edition:value.page,changes:value.originals,sourceCountIncreased:true}],'en');
 assert.ok(details);document.body.append(details);details.open=true;
 const list=details.children.find(node=>node.className?.includes('news-reading-updates-list'));
 const more=details.children.find(node=>node.tagName==='BUTTON');assert.ok(more);
 assert.equal(list.children.length,20);const prefix=[...list.children];more.focus();more.dispatchEvent(new Event('click'));
 assert.equal(list.children.length,27);assert.deepEqual(list.children.slice(0,20),prefix);assert.equal(more.hidden,true);
 assert.equal(document.activeElement,list.children[20].querySelector('a'));assert.equal(requests,0);
});

test('a newer verified source context renews pagination without rewriting historical update receipts',async t=>{
 const value=fixture(27),historicalEdition={...value.page,expiresAt:iso(TIME-1)},currentEdition={...value.page,epoch:'2'};
 let requests=0;const document=dom(t,async()=>{requests++;return json(value.response(4,{epoch:'2'}));});
 const updates=[{item:value.item,edition:historicalEdition,changes:[value.originals[0]],sourceCountIncreased:true}],before=JSON.stringify(updates);
 const details=newsReadingUpdatesNode(updates,'ro',undefined,{item:value.item,edition:currentEdition});
 assert.ok(details);document.body.append(details);details.open=true;
 const changed=details.children.find(node=>node.className?.includes('news-reading-updates-list')).children[0];
 assert.equal(changed.dataset.updateEpoch,'1');assert.match(changed.textContent,/expirat/u);
 const sources=details.children.find(node=>node.dataset?.currentUpdateSources==='true');assert.ok(sources);sources.open=true;
 assert.equal(sources.querySelectorAll('li').length,4);assert.equal(requests,0);
 sources.querySelector('button').dispatchEvent(new Event('click'));await flush();await flush();
 assert.equal(requests,1);assert.equal(sources.querySelectorAll('li').length,24);
 assert.equal(changed.dataset.updateEpoch,'1');assert.equal(JSON.stringify(updates),before);
 assert.equal(changed.querySelectorAll('time').find(time=>time.dataset.updateChecked==='true').dateTime,value.originals[0].card.observedAt);
});

test('a supplied summary correction and its author credit are visible as exact source text',t=>{
 let requests=0;dom(t,()=>{requests++;throw Error('Unexpected request');});
 const value=fixture(2),source={kind:'global',card:{...value.originals[0].card,summary:'The publisher corrected this specific detail.',byline:'Original author',licenseUrl:'https://example.org/license'}};
 source.card.contentHash=hash(cardContent(source.card));
 const details=newsReadingUpdatesNode([{item:value.item,edition:value.page,changes:[source],sourceCountIncreased:false}],'en');
 assert.ok(details);const row=details.children.find(node=>node.className?.includes('news-reading-updates-list')).children[0];
 const summary=row.children.find(node=>node.dataset?.updateSummary==='true');
 assert.equal(summary.textContent,source.card.summary);assert.equal(summary.getAttribute('translate'),'no');
 assert.ok(row.textContent.includes(source.card.byline));const license=row.querySelectorAll('a').find(link=>link.href===source.card.licenseUrl);
 assert.ok(license);assert.equal(license.rel,'noopener noreferrer');assert.equal(requests,0);
});

test('optional original presentation receives exact previews and manually paginated sources with the retained edition',async t=>{
 const value=fixture(27),seen=[],before=JSON.stringify(value);
 let requests=0;const document=dom(t,async()=>{requests++;return json(value.response());});
 const present=(row,source,edition)=>seen.push({row,source,edition});
 const details=newsStorySourcesNode(value.item,value.page,'en',undefined,present);assert.ok(details);
 assert.equal(requests,0);assert.equal(seen.length,4);
 assert.deepEqual(seen.map(entry=>entry.source),value.originals.slice(0,4));assert.ok(seen.every(entry=>entry.edition===value.page));
 document.body.append(details);details.open=true;details.querySelector('button').dispatchEvent(new Event('click'));await flush();await flush();
 assert.equal(requests,1);assert.equal(seen.length,24);
 assert.deepEqual(seen.map(entry=>entry.source.card.id),value.originals.slice(0,24).map(source=>source.card.id));
 assert.ok(seen.every(entry=>entry.row.isConnected&&entry.edition===value.page));
 assert.equal(JSON.stringify(value),before);
});

test('optional presentation keeps historical update receipts distinct from nested current source pages',async t=>{
 const value=fixture(27),historical={...value.page,expiresAt:iso(TIME-1)},current={...value.page,epoch:'2'},seen=[];
 let requests=0;const document=dom(t,async()=>{requests++;return json(value.response(4,{epoch:'2'}));});
 const changes=[{item:value.item,edition:historical,changes:[value.originals[0]],sourceCountIncreased:true}],before=JSON.stringify(changes);
 const details=newsReadingUpdatesNode(changes,'en',undefined,{item:value.item,edition:current},(row,source,edition)=>seen.push({row,source,edition}));
 assert.ok(details);assert.equal(seen.length,5);assert.equal(seen[0].edition,historical);assert.ok(seen.slice(1).every(entry=>entry.edition===current));
 document.body.append(details);details.open=true;
 const sources=details.children.find(node=>node.dataset?.currentUpdateSources==='true');assert.ok(sources);sources.open=true;
 sources.querySelector('button').dispatchEvent(new Event('click'));await flush();await flush();
 assert.equal(requests,1);assert.equal(seen.length,25);
 assert.equal(seen[0].edition.epoch,'1');assert.ok(seen.slice(1).every(entry=>entry.edition.epoch==='2'&&entry.edition===current));
 assert.equal(JSON.stringify(changes),before);
});

test('optional presentation failures cannot remove originals or trigger source acquisition',t=>{
 let requests=0;dom(t,()=>{requests++;throw Error('Unexpected request');});const value=fixture(4);
 const details=newsStorySourcesNode(value.item,value.page,'en',undefined,()=>{throw Error('Unavailable optional translation view');});
 assert.ok(details);assert.deepEqual(details.querySelectorAll('a').map(link=>link.href),value.originals.map(source=>source.card.sourceUrl));assert.equal(requests,0);
});

test('country-only source drawers reject another country while keeping all retained originals',()=>{
 const value=fixture(27,{countryCode:'RO',language:'ro',sourceScope:'all'}),state=stateOf(value),before=JSON.stringify(state);
 assert.equal(state.context.cityId,null);assert.equal(state.context.countryCode,'RO');
 const foreign=value.response(4,{countryCode:'GB'});
 assert.equal(validNewsStorySourcesPage(foreign,TIME),true,'otherwise valid public source response');
 assert.equal(appendNewsStorySources(state,foreign,TIME),null);
 assert.equal(JSON.stringify(state),before);
 const accepted=appendNewsStorySources(state,value.response(),TIME);assert.ok(accepted);
 assert.equal(accepted.context.countryCode,'RO');assert.equal(accepted.context.language,'ro');
 assert.deepEqual(accepted.sources.slice(0,state.sources.length),state.sources);
});

test('source continuations retain selected-city preference and normalize omission to false',()=>{
 const city=findCity('683506'),value=fixture(27,{city,sourceScope:'all'}),ordinary=stateOf(value);
 assert.equal(ordinary.context.cityConfirmed,false);
 const confirmedResponse=value.response(4,{cityConfirmed:true});assert.ok(validNewsStorySourcesPage(confirmedResponse,TIME,city));
 assert.equal(appendNewsStorySources(ordinary,confirmedResponse,TIME,city),null,'another confirmation state cannot enter the retained source group');
 assert.ok(appendNewsStorySources(ordinary,value.response(4,{cityConfirmed:false}),TIME,city));
 const chosen={...value,page:{...value.page,cityConfirmed:true}},confirmed=stateOf(chosen);
 assert.equal(confirmed.context.cityConfirmed,true);assert.ok(appendNewsStorySources(confirmed,confirmedResponse,TIME,city));
 for(const cityConfirmed of [false,undefined])assert.equal(appendNewsStorySources(confirmed,value.response(4,{cityConfirmed}),TIME,city),null);
 assert.equal(validNewsStorySourcesPage({...confirmedResponse,cityId:null,countryCode:null},TIME),false);
 assert.equal(validNewsStorySourcesPage({...confirmedResponse,cityConfirmed:'1'},TIME,city),false);
});

test('story update details and original-source credits follow every reader language',testContext=>{
 dom(testContext,()=>{throw Error('Unexpected source request');});
 const value=fixture(2);
 const original={kind:'global',card:{...value.originals[0].card,licenseUrl:'https://example.org/license'}};
 original.card.contentHash=hash(cardContent(original.card));
 const updates=[{item:value.item,edition:value.page,changes:[original],sourceCountIncreased:false}];
 for(const {code} of LOCALES){
  const details=newsReadingUpdatesNode(updates,code);
  assert.ok(details,code);
  const license=details.querySelectorAll('a').find(link=>link.href===original.card.licenseUrl);
  assert.equal(license?.textContent,translate(code,'sourceLicenseLabel'),code);
  assert.ok(details.textContent.includes(translate(code,'storyUpdatesTitle')),code);
  assert.ok(details.textContent.includes(translate(code,'storyUpdatesNote')),code);
  if(code!=='en')assert.notEqual(license.textContent,'Source license',code);
 }
});

test('local news updates render only the publisher-supplied summary in every reader language',testContext=>{
 dom(testContext,()=>{throw Error('Unexpected source request');});
 const parsed=local(2),originals=parsed.snapshot.articles.map((article,index)=>{
  const {summary,...noSummary}=article;
  const news=index===0?noSummary:{...noSummary,summary:'Un detaliu din relatare.'};
  return {kind:'local',card:newsCard(news,parsed.city)};
 });
 const value=fixture(2,{city:parsed.city,language:'ro',sources:originals});
 assert.equal(originals[0].card.text,'Read the publisher report for the complete details.');
 for(const {code} of LOCALES){
  const details=newsReadingUpdatesNode([{item:value.item,edition:value.page,changes:originals,sourceCountIncreased:false}],code,parsed.city);
  const rows=details.querySelectorAll('li').filter(row=>row.dataset.updateSourceId);
  assert.equal(rows.length,2,code);
  assert.equal(rows[0].children.some(node=>node.dataset?.updateSummary==='true'),false,code);
  assert.equal(rows[0].textContent.includes(originals[0].card.text),false,code);
  const terms=rows[0].querySelectorAll('a').find(link=>link.textContent===translate(code,'localNewsTerms'));
  assert.equal(terms?.href,'https://b365.ro/conditii-de-utilizare-181192/',code);
  const summary=rows[1].children.find(node=>node.dataset?.updateSummary==='true');
  assert.equal(summary?.textContent,originals[1].card.news.summary,code);
  assert.equal(summary.dataset.editorialOriginalField,'summary',code);
 }
});

test('grouped originals remain accessible on a real filtered geographic page and in the retained reading',async t=>{
 const title='Researchers publish the first detailed results from the Fairbourne quantum computing project';
 const pair=[['DW','https://www.dw.com/en/fairbourne-ab/a-12522301'],['HotNews.ro','https://hotnews.ro/raport-fairbourne-ab-12522302']].map(([publisher,url],index)=>{
  const card={...article(22201+index),id:hash(url).slice(0,24),identity:url,publisher,sourceUrl:url,title,
   articleSubject:{basis:'publisher-jsonld',articleUrl:url,sections:['Science'],keywords:[]}};
  card.contentHash=hash(cardContent(card));return card;
 });
 const other=article(22204,{category:'05000000'}),science=article(22205);
 const service=new NewsPageService(new CorpusMemoryStore([epoch([...pair,other,science])]),
  'test-only-source-disclosure-key-12345678901234567890',()=>TIME);
 const context={language:'en',filter:'13000000',countryCode:'RO',cityId:null,sourceScope:'all',geographicHome:true};
 const model=new NewsContinuation(async url=>Response.json(await service.read(parseNewsPageRequest(url))),()=>TIME);
 await model.start(context);const page=model.view().page;
 assert.equal(model.view().error,null);
 assert.equal(page.items.length,2);assert.equal(page.total,3);assert.equal(page.geographicPositions.length,2);
 assert.ok(validNewsPage(page,TIME));
 const grouped=model.view().items.find(item=>item.story);assert.equal(grouped.story.sourceTotal,2);
 const retained=model.editionFor(grouped.key),contextForSources=model.currentSourcesFor(grouped.key);
 const expectedLinks=pair.map(card=>card.sourceUrl).sort();
 dom(t,()=>{throw Error('The complete source preview needs no request');});
 for(const contextPage of [page,retained,contextForSources.edition]){
  const state=createNewsStorySourcesState(grouped,contextPage,TIME);
  assert.ok(state,'a filtered story keeps its source context');
  const panel=newsStorySourcesNode(grouped,contextPage,'en');assert.ok(panel);
  assert.deepEqual(panel.querySelectorAll('.news-story-source-link').map(link=>link.href).sort(),expectedLinks);
 }
 assert.equal(retained.geographicPositions,undefined);
 assert.equal(createNewsStorySourcesState(grouped,{...page,geographicPositions:[1,1]},TIME),null);
});
