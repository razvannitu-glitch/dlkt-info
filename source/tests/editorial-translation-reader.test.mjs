import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createEditorialTranslationReader,editorialTranslationReaderContext,EDITORIAL_TRANSLATION_READER_ENABLED,EDITORIAL_TRANSLATION_AUTO_LIMITS} from '../.build/src/iceo/editorial-translation-reader.js';
import {parseEditorialTranslationQuery,editorialTranslationFailure,EDITORIAL_TRANSLATION_PROVIDER,EDITORIAL_TRANSLATION_VERSION,EDITORIAL_ORIGINAL_CONTENT_HEADER} from '../.build/src/iceo/editorial-translation-contracts.js';
import {editorialTranslationMessages} from '../.build/src/i18n/editorial-translation-messages.js';
import {presentSourceReading,presentPublisherReading} from '../.build/src/iceo/news-reading-fields.js';
import {LOCALES,t as translateLabel} from '../.build/src/i18n/locale.js';
import {newsCard} from '../.build/src/local/service.js';
import {CITY_NEWS_FEEDS} from '../.build/src/local/news-policy.js';
import {NOW,article,local} from './fixtures/news-corpus.mjs';
import {original as translationOriginal,sha as translationHash} from './fixtures/editorial-translation.mjs';

const TIME=NOW+1000;
const branding={badgeUrl:'/google-translate-attribution.png',nightBadgeUrl:'/google-translate-attribution-night.png',noticeUrl:'/translation-notice.html'};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function settled(predicate){const deadline=Date.now()+1500;while(!predicate()&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));assert.ok(predicate(),'Expected reading projection did not settle');}
const source=id=>({kind:'global',card:article(id)});
function response(query){
 const value={version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query,key:'a'.repeat(64),expiresAt:new Date(TIME+60000).toISOString(),
  provider:EDITORIAL_TRANSLATION_PROVIDER,fields:{title:'Controlled translated wording '+query.id},outcomes:{title:'translated'},sourceLanguages:{title:query.targetLanguage==='en'?'ro':'en'}};
 return new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
}
class TextFixture {
 constructor(text,document){this.textContent=text;this.ownerDocument=document;this.parentElement=null;}
 remove(){if(this.parentElement){const parent=this.parentElement;parent.children=parent.children.filter(child=>child!==this);this.parentElement=null;}}
}
const dataKey=name=>name.slice(5).replace(/-([a-z])/gu,(_match,value)=>value.toUpperCase());
class ElementFixture {
 constructor(tag,document){this.tagName=tag.toUpperCase();this.ownerDocument=document;this.children=[];this.parentElement=null;this.dataset={};this.attributes={};this.events=new Map();this.className='';this.open=false;this.hidden=false;this.disabled=false;}
 set innerHTML(_value){assert.fail('Originals and translation projections must use text nodes');}
 get classList(){return {add:(name)=>{this.className=[...new Set([...this.className.split(/\s+/u).filter(Boolean),name])].join(' ');}};}
 get textContent(){return this.children.map(node=>node.textContent).join('');}
 set textContent(value){this.replaceChildren();if(value)this.append(new TextFixture(String(value),this.ownerDocument));}
 get isConnected(){return this===this.ownerDocument.body||Boolean(this.parentElement?.isConnected);}
 get childElementCount(){return this.children.filter(child=>child instanceof ElementFixture).length;}
 getClientRects(){return this.isConnected&&!this.hidden?[{width:100,height:100}]:[];}
 append(...nodes){for(const node of nodes){node.remove();node.parentElement=this;this.children.push(node);}}
 prepend(...nodes){for(const node of [...nodes].reverse()){node.remove();node.parentElement=this;this.children.unshift(node);}}
 before(...nodes){const parent=this.parentElement;if(!parent)return;for(const node of nodes){node.remove();node.parentElement=parent;parent.children.splice(parent.children.indexOf(this),0,node);}}
 after(...nodes){const parent=this.parentElement;if(!parent)return;for(const node of [...nodes].reverse()){node.remove();node.parentElement=parent;parent.children.splice(parent.children.indexOf(this)+1,0,node);}}
 replaceWith(...nodes){this.before(...nodes);this.remove();}
 cloneNode(deep=false){const copy=new ElementFixture(this.tagName,this.ownerDocument);copy.attributes={...this.attributes};copy.dataset={...this.dataset};copy.className=this.className;copy.lang=this.lang;copy.dir=this.dir;copy.href=this.href;if(deep)copy.textContent=this.textContent;return copy;}
 replaceChildren(...nodes){for(const node of [...this.children])node.remove();this.append(...nodes);}
 remove(){if(this.parentElement){const parent=this.parentElement;parent.children=parent.children.filter(child=>child!==this);this.parentElement=null;}}
 contains(node){for(let current=node;current;current=current.parentElement)if(current===this)return true;return false;}
 setAttribute(name,value){if(name.startsWith('data-'))this.dataset[dataKey(name)]=String(value);else{this.attributes[name]=String(value);if(name==='href')this.href=String(value);}}
 getAttribute(name){return name==='src'?this.src??null:name==='href'?this.href??this.attributes.href??null:name.startsWith('data-')?this.dataset[dataKey(name)]??null:this.attributes[name]??null;}
 removeAttribute(name){if(name.startsWith('data-'))delete this.dataset[dataKey(name)];else delete this.attributes[name];}
 matches(selector){
  if(selector.startsWith('.'))return this.className.split(/\s+/u).includes(selector.slice(1));
  const attr=/^([a-z0-9-]+)?\[([a-z0-9-]+)(?:="([^"]*)")?\]$/u.exec(selector);
  return attr?(!attr[1]||this.tagName.toLowerCase()===attr[1])&&this.getAttribute(attr[2])!==null&&(attr[3]===undefined||this.getAttribute(attr[2])===attr[3]):this.tagName.toLowerCase()===selector;
 }
 querySelectorAll(selector){if(selector.startsWith(':scope > '))return this.children.filter(child=>child instanceof ElementFixture&&child.matches(selector.slice(9)));const result=[];for(const child of this.children){if(!(child instanceof ElementFixture))continue;if(child.matches(selector))result.push(child);result.push(...child.querySelectorAll(selector));}return result;}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
 closest(selector){for(let node=this;node;node=node.parentElement)if(node instanceof ElementFixture&&node.matches(selector))return node;return null;}
 addEventListener(type,listener){const callbacks=this.events.get(type)??new Set();callbacks.add(listener);this.events.set(type,callbacks);}
 removeEventListener(type,listener){this.events.get(type)?.delete(listener);}
 fire(type){
  const event={type,target:this,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};
  for(let node=this;node;node=node.parentElement)for(const listener of [...(node.events?.get(type)??[])])listener(event);
  return event;
 }
 focus(){this.ownerDocument.activeElement=this;}
 showModal(){this.open=true;this.querySelector('button')?.focus();}
 close(){this.open=false;this.fire('close');}
}
function dom(){
 const observers=[],intersections=[];
 class IntersectionFixture{
  constructor(callback){this.callback=callback;this.nodes=new Set();intersections.push(this);}
  observe(node){this.nodes.add(node);}unobserve(node){this.nodes.delete(node);}disconnect(){this.nodes.clear();}
 }
 class MutationFixture{
  constructor(callback){this.callback=callback;this.active=false;observers.push(this);}
  observe(){this.active=true;}disconnect(){this.active=false;}
 }
 const events=new Map();
 const document={activeElement:null,visibilityState:'visible',defaultView:{Element:ElementFixture,MutationObserver:MutationFixture,IntersectionObserver:IntersectionFixture},
  addEventListener(type,listener){const callbacks=events.get(type)??new Set();callbacks.add(listener);events.set(type,callbacks);},
  removeEventListener(type,listener){events.get(type)?.delete(listener);},
  createElement(tag){return new ElementFixture(tag,this);},createTextNode(text){return new TextFixture(text,this);}};
 document.documentElement=document.createElement('html');document.documentElement.dataset.readerTheme='prism';
 document.body=document.createElement('body');document.body.dataset.translationEnabled='true';
 return {document,mutate(records=[]){for(const observer of observers)if(observer.active)observer.callback(records);},
  intersect(node,visible=true){for(const observer of intersections)if(observer.nodes.has(node))observer.callback([{target:node,isIntersecting:visible}]);},
  documentEvent(type){for(const callback of [...(events.get(type)??[])])callback();}};
}
function mounted(t,settings={}){
 const environment=dom(),calls=[],timers=[];
 const reader=createEditorialTranslationReader({host:environment.document.body,locale:'ro',branding,enabled:true,
  now:()=>TIME,schedule(callback,delay){const timer={callback,delay,cancelled:false};timers.push(timer);return ()=>{timer.cancelled=true;};},
  fetcher:async(url,options)=>{const query=parseEditorialTranslationQuery(url);calls.push({query,options});return response(query);},...settings});
 t.after(()=>reader.dispose());
 return {...environment,reader,calls,timers};
}
function node(document,original){
 const row=document.createElement('article'),title=document.createElement('h3'),link=document.createElement('a');
 title.textContent=original.card.title;title.dataset.editorialOriginalField='title';title.lang='en';title.dir='auto';title.setAttribute('translate','no');link.href=original.card.sourceUrl;link.textContent=original.card.publisher;row.append(title);
 const summary=original.kind==='global'?original.card.summary:original.card.news?.summary;
 if(summary!==undefined){const excerpt=document.createElement('p');excerpt.textContent=summary;excerpt.dataset.editorialOriginalField='summary';row.append(excerpt);}
 row.append(link);document.body.append(row);return row;
}
const trigger=row=>row.querySelector('button[data-editorial-translation-open]');

function completeOriginal(index){
 const url=`https://www.ecb.europa.eu/press/pr/date/2026/html/reading-locale-return-${index}.en.html`;
 return translationOriginal('global',{now:TIME,id:index.toString(16).padStart(24,'0'),identity:url,sourceUrl:url,
  title:'A controlled headline '+index,summary:'A distinct controlled excerpt for article '+index+'.'});
}
function completePair(query,suffix=''){
 const words=query.targetLanguage==='it'?['Titolo tradotto','Sintesi completa della notizia']
  :query.targetLanguage==='en'?['Translated headline','A complete translated account of the report']
  :['Titlu tradus','Rezumat complet al relatarii'];
 return {title:`${words[0]} ${query.id} ${suffix}`.trim(),summary:`${words[1]} ${query.id} ${suffix}`.trim()};
}
function completeReply(query,{fields=completePair(query),expiresAt=TIME+60000,sourceLanguage='en'}={}){
 return Response.json({version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query,key:'a'.repeat(64),
  expiresAt:new Date(expiresAt).toISOString(),provider:EDITORIAL_TRANSLATION_PROVIDER,fields,
  outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:sourceLanguage,summary:sourceLanguage}});
}
function displayedPair(row){
 return {title:row.querySelector('[data-editorial-original-field="title"]').textContent,
  summary:row.querySelector('[data-editorial-original-field="summary"]').textContent};
}
function assertCompletePair(row,fields,locale,sourceLanguage='en'){
 assert.deepEqual(displayedPair(row),fields);
 for(const field of ['title','summary']){
  const element=row.querySelector(`[data-editorial-original-field="${field}"]`);
  assert.equal(element.lang,locale+'-x-mtfrom-'+sourceLanguage);assert.equal(element.getAttribute('translate'),'no');
 }
 const attribution=row.querySelector('[data-editorial-reading-attribution]');
 assert.ok(attribution);assert.equal(attribution.hidden,false);
 assert.equal(attribution.querySelector('a').href,'https://translate.google.com/');
 assert.equal(attribution.querySelector('img').alt,'Google Translate');assert.equal(attribution.querySelector('img').src,branding.badgeUrl);
 assert.equal(trigger(row).textContent,editorialTranslationMessages(locale).showOriginal);
}

test('public build is enabled while a constructor without explicit enablement stays inert through renderer lifecycles',()=>{
 assert.equal(EDITORIAL_TRANSLATION_READER_ENABLED,true);
 const {document}=dom(),original=source(1),row=node(document,original);let calls=0;
 const reader=createEditorialTranslationReader({host:document.body,locale:'ro',branding,fetcher:async()=>{calls++;throw Error('Disabled');}});
 reader.register(row,original,'11');reader.setLocale('it');reader.setContext('other-country');reader.retain(row,row);reader.afterRender();reader.reset();reader.dispose();
 assert.equal(trigger(row),null);assert.equal(document.body.querySelector('dialog'),null);assert.equal(document.body.events.get('click'),undefined);assert.equal(calls,0);
 const js=readFileSync(new URL('../src/iceo/editorial-translation-reader.ts',import.meta.url),'utf8');
 assert.doesNotMatch(js,/localStorage|sessionStorage|location\.search|URLSearchParams/u);
 const browser=readFileSync(new URL('../src/iceo/browser.ts',import.meta.url),'utf8');
 assert.match(browser,/enabled:EDITORIAL_TRANSLATION_READER_ENABLED/u);
});

test('missing or unsafe attribution configuration stays inert before any dialog or HTTP request',()=>{
 for(const value of [null,{...branding,badgeUrl:'https://remote.invalid/badge.png'},{...branding,noticeUrl:'//remote.invalid/notice'}]){
  const {document}=dom(),original=source(2),row=node(document,original);let calls=0;
  const reader=createEditorialTranslationReader({host:document.body,locale:'ro',enabled:true,branding:value,fetcher:async()=>{calls++;throw Error('No branding');}});
  reader.register(row,original,'12');row.fire('click');reader.afterRender();reader.dispose();
  assert.equal(trigger(row),null);assert.equal(document.body.querySelector('dialog'),null);assert.equal(calls,0);
 }
});

test('public context uses exact original fields and receipt, never NF strongest member or a local generated fallback',()=>{
 const original={...source(3),nf:{sourceId:article(99).id}},before=JSON.stringify(original);
 const context=editorialTranslationReaderContext(original,'13','ro');
 assert.deepEqual(context.query,{id:original.card.id,revision:original.card.contentHash,cityId:null,epoch:'13',targetLanguage:'ro'});
 assert.equal(context.originalFields.title,original.card.title);assert.equal(context.originalFields.summary,undefined);
 assert.ok(Object.isFrozen(context)&&Object.isFrozen(context.query)&&Object.isFrozen(context.originalFields));
 const localRecord=local(1),card=newsCard(localRecord.snapshot.articles[0],localRecord.city),localSource={kind:'local',card};
 const localBefore=JSON.stringify(localSource),localContext=editorialTranslationReaderContext(localSource,'14','en');
 assert.deepEqual(localContext.query,{id:card.news.id,revision:card.news.documentHash,cityId:card.news.cityId,epoch:'14',targetLanguage:'en'});
 assert.deepEqual(localContext.originalFields,{title:card.news.title});assert.equal(Object.hasOwn(localContext.originalFields,'summary'),false);
 assert.equal(JSON.stringify(original),before);assert.equal(JSON.stringify(localSource),localBefore);
 assert.equal(editorialTranslationReaderContext({...source(4),card:{...source(4).card,kind:'legal-document'}},null,'ro'),null);
 assert.equal(editorialTranslationReaderContext(original,'invalid','ro'),null);
});

test('one delegated reader translates the clicked original and keeps every source node and original record untouched',async t=>{
 const h=mounted(t),a=source(5),b=source(6),before=JSON.stringify([a,b]),first=node(h.document,a),second=node(h.document,b);
 const title=first.querySelector('h3'),link=first.querySelector('a');
 h.reader.register(first,a,'15');h.reader.register(second,b,'16');
 assert.equal(h.calls.length,0);assert.equal(h.document.body.events.get('click').size,1);assert.equal(h.document.body.querySelector('dialog'),null);
 trigger(first).fire('click');await flush();assert.equal(h.calls.length,1);
 assert.deepEqual(h.calls[0].query,{id:a.card.id,revision:a.card.contentHash,cityId:null,epoch:'15',targetLanguage:'ro'});
 const dialog=h.document.body.querySelector('dialog');assert.ok(dialog.open);assert.equal(h.document.body.querySelectorAll('dialog').length,1);
 assert.equal(dialog.className,'focus-dialog');assert.ok(dialog.querySelector('.dialog-header').contains(dialog.querySelector('h2')));
 const projection=dialog.querySelector('[data-editorial-translation]');assert.ok(projection);
 assert.equal(projection.closest('.card-content'),null,'full reading never inherits compact-card headline clamps');
 assert.ok(projection.closest('.glance-detail-body'),'full reading retains the existing detail paragraph typography');
 assert.ok(dialog.querySelectorAll('button').every(button=>button.className.split(/\s+/u).includes('text-button')));
 assert.equal(dialog.querySelector('h2').textContent,a.card.title);assert.equal(first.querySelector('h3'),title);assert.equal(first.querySelector('a'),link);
 assert.equal(title.textContent,a.card.title);assert.equal(link.href,a.card.sourceUrl);
 trigger(second).fire('click');await flush();assert.equal(h.calls.length,2);assert.equal(h.calls[1].query.id,b.card.id);assert.equal(h.calls[1].query.epoch,'16');
 assert.equal(h.document.body.querySelector('dialog'),dialog);assert.equal(dialog.querySelector('h2').textContent,b.card.title);
 dialog.querySelector('button').fire('click');assert.equal(dialog.open,false);assert.equal(h.document.activeElement,trigger(second));
 assert.equal(JSON.stringify([a,b]),before);assert.equal(h.document.body.events.get('click').size,1);
});

test('reconciliation retains the live button and in-flight request instead of mounting discarded candidate controllers',async t=>{
 let release,signal,calls=0,query;
 const h=mounted(t,{fetcher:async(url,options)=>{calls++;query=parseEditorialTranslationQuery(url);signal=options.signal;return new Promise(resolve=>{release=resolve;});}});
 const original=source(7),current=node(h.document,original);h.reader.register(current,original,'17');const button=trigger(current);
 button.fire('click');assert.equal(calls,1);
 const incoming=h.document.createElement('article');h.reader.register(incoming,original,'17');
 assert.equal(incoming.isConnected,false);h.reader.retain(current,incoming);h.reader.afterRender();
 assert.equal(trigger(current),button);assert.equal(signal.aborted,false);assert.equal(calls,1);
 button.fire('click');assert.equal(calls,1,'repeated activation of the current open original does not restart its request');
 release(response(query));await flush();assert.equal(h.document.body.querySelector('dialog').open,true);
 assert.equal(h.document.body.querySelector('dialog').querySelector('h2').textContent,original.card.title);
 assert.equal(h.document.body.events.get('click').size,1);
});

test('changing locale, context or exact receipt cancels old work without an automatic replacement request',async t=>{
 const held=[];const h=mounted(t,{fetcher:async(url,options)=>new Promise(resolve=>held.push({query:parseEditorialTranslationQuery(url),signal:options.signal,resolve}))});
 const original=source(8),row=node(h.document,original);h.reader.register(row,original,'18');h.reader.setContext('city-one');
 trigger(row).fire('click');h.reader.setLocale('it');
 assert.equal(held[0].signal.aborted,true);assert.equal(held.length,1);assert.equal(h.document.body.querySelector('dialog').open,false);
 assert.equal(trigger(row).textContent,editorialTranslationMessages('it').translate);
 held[0].resolve(response(held[0].query));await flush();
 trigger(row).fire('click');assert.equal(held[1].query.targetLanguage,'it');h.reader.setContext('city-one');assert.equal(held[1].signal.aborted,false);
 h.reader.setContext('city-two');assert.equal(held[1].signal.aborted,true);assert.equal(held.length,2);
 held[1].resolve(response(held[1].query));await flush();
 trigger(row).fire('click');h.reader.register(row,original,'19');assert.equal(held[2].signal.aborted,true);assert.equal(held.length,3);
 held[2].resolve(response(held[2].query));await flush();assert.equal(h.document.body.querySelector('dialog').open,false);
 trigger(row).fire('click');assert.equal(held[3].query.epoch,'19');
 const changed={kind:'global',card:{...original.card,contentHash:'b'.repeat(64),title:'Changed exact original'}};
 h.reader.register(row,changed,'19');assert.equal(held[3].signal.aborted,true);assert.equal(held.length,4);
 held[3].resolve(response(held[3].query));await flush();assert.equal(h.document.body.querySelector('dialog').open,false);
});

test('removing a refreshed original closes its dialog and ignores the late reply; disposal removes only owned controls',async t=>{
 let release,signal,query,calls=0;
 const h=mounted(t,{fetcher:async(url,options)=>{calls++;query=parseEditorialTranslationQuery(url);signal=options.signal;return new Promise(resolve=>{release=resolve;});}});
 const original=source(9),row=node(h.document,original);h.reader.register(row,original,'20');trigger(row).fire('click');
 row.remove();h.mutate();assert.equal(signal.aborted,true);assert.equal(h.document.body.querySelector('dialog').open,false);
 release(response(query));await flush();assert.equal(h.document.body.querySelector('[data-editorial-original-copy]').textContent,'');
 h.document.body.append(row);h.reader.afterRender();trigger(row).fire('click');assert.equal(calls,2);
 const title=row.querySelector('h3'),link=row.querySelector('a');h.reader.dispose();
 assert.equal(signal.aborted,true);assert.equal(h.document.body.querySelector('dialog'),null);assert.equal(trigger(row),null);
 assert.equal(row.querySelector('h3'),title);assert.equal(row.querySelector('a'),link);assert.equal(h.document.body.events.get('click').size,0);
 release(response(query));await flush();assert.equal(calls,2);
});

test('the renderer threads exact epochs through global, local, related, retained and updated source presentations',()=>{
 const browser=readFileSync(new URL('../src/iceo/browser.ts',import.meta.url),'utf8');
 assert.match(browser,/const deferAutomatic=newsroomState==='pending'/u);
 assert.match(browser,/const sourcePresentation=deferAutomatic\?presentEditorialSourceOnRequest:presentEditorialSource/u);
 assert.match(browser,/const prepared=!brief&&!publisherReading&&\(!currentSources\|\|currentSources\.item===originalItem\)\?originalItem\?\.preparedTranslation:undefined/u);
 assert.match(browser,/if\(registerMainSource\)editorialTranslations\.register\(node,\{kind:'global',card\},editionEpoch,deferAutomatic\?'on-request':'automatic',prepared\)/u);
 assert.match(browser,/editorialTranslations\.register\(row,\{kind:'global',card:item\},editionEpoch,registerMainSource&&!deferAutomatic\?'automatic':'on-request'\)/u);
 assert.match(browser,/editorialTranslations\.register\(node,\{kind:'local',card:item\.card\},newsSourceEvidenceEpoch\(source,originalPage\),deferAutomatic\?'on-request':'automatic',prepared\)/u);
 assert.match(browser,/newsSourceScope==='all',newsSourceEvidenceEpoch\(source,originalPage\),brief===null&&!publisherReading,deferAutomatic,native,prepared\)/u);
 assert.match(browser,/presentEditorialSource:NewsStorySourcePresentation=.*editorialTranslations\.register\(node,source,newsSourceEvidenceEpoch\(source,edition\)\)/u);
 assert.match(browser,/presentSource:NewsStorySourcePresentation=presentEditorialSource/u);
 assert.match(browser,/presentSource\(row,source,page\)/u);
 assert.match(browser,/retainedNewsSourcesNode\(currentSources\.item,currentSources\.edition,language,presentEditorialSourceOnRequest\)/u);
 assert.match(browser,/newsStorySourcesNode\(originalItem,originalPage,language,contextualCity\?\?undefined,sourcePresentation,originalPage\.positionLease===true\?newsContinuation\.planReferenceFor\(originalItem\):undefined\)/u);
 assert.match(browser,/presentEditorialSourceOnRequest:NewsStorySourcePresentation=.*editorialTranslations\.register\(node,source,newsSourceEvidenceEpoch\(source,edition\),'on-request'\)/u);
 assert.match(browser,/reviewed&&originalItem\?\.story&&currentSources\s*\?newsStorySourcesNode\(currentSources\.item,currentSources\.edition,language,contextualCity\?\?undefined,presentEditorialSourceOnRequest,currentSources\.edition\.positionLease===true\?newsContinuation\.planReferenceFor\(currentSources\.item\):undefined\)/u);
 assert.match(browser,/newsReadingUpdatesNode\(newsContinuation\.updatesFor\(item\.key\),language,contextualCity\?\?undefined,currentSources,brief\?presentEditorialSourceOnRequest:sourcePresentation\)/u);
 assert.match(browser,/syncNewsReadingUpdates\(existing,node\);\s*editorialTranslations\.retain\(existing,node\)/u);
 assert.match(browser,/reconcileDiscovery\(extras,extrasHost\);pruneInsights\(\);editorialTranslations\.afterRender\(\)/u);
});


test('automatic reading is opt-in and an unavailable visibility API leaves manual reading functional',async t=>{
 const h=mounted(t),original=source(30),row=node(h.document,original);h.reader.register(row,original,'30');h.reader.afterRender();h.intersect(row);
 await flush();assert.equal(h.calls.length,0);assert.equal(row.querySelector('[data-editorial-reading-status-text]'),null);
 const environment=dom();delete environment.document.defaultView.IntersectionObserver;let calls=0;
 const reader=createEditorialTranslationReader({host:environment.document.body,locale:'ro',branding,enabled:true,automatic:true,now:()=>TIME,
  fetcher:async url=>{calls++;return response(parseEditorialTranslationQuery(url));}});
 t.after(()=>reader.dispose());const other=node(environment.document,original);reader.register(other,original,'30');reader.afterRender();assert.equal(calls,0);
 trigger(other).fire('click');await flush();assert.equal(calls,1);
});

test('opening three originals below a reviewed synthesis makes zero requests, an explicit click loads only the chosen original',async t=>{
 const h=mounted(t,{locale:'fr',automatic:true}),drawer=h.document.createElement('details');
 const originals=[source(41),source(42),source(43)];
 h.document.body.append(drawer);
 const rows=originals.map(original=>{
  const row=node(h.document,original);drawer.append(row);h.reader.register(row,original,'41','on-request');return row;
 });
 h.reader.afterRender();drawer.open=true;
 for(const row of rows)h.intersect(row);
 await flush();
 assert.equal(h.calls.length,0);assert.equal(h.document.body.querySelector('dialog'),null);
 for(const [i,row] of rows.entries()){
  assert.equal(trigger(row).hidden,false);assert.equal(row.querySelector('[data-editorial-reading-status-text]'),null);
  assert.equal(row.querySelector('h3').textContent,originals[i].card.title);
 }
 trigger(rows[1]).fire('click');await flush();
 assert.deepEqual(h.calls.map(call=>call.query),[{id:originals[1].card.id,revision:originals[1].card.contentHash,cityId:null,epoch:'41',targetLanguage:'fr'}]);
 assert.equal(h.document.body.querySelector('dialog').open,true);
 assert.equal(rows[1].querySelector('h3').textContent,originals[1].card.title);
});

test('retaining exact originals follows the current activation both for a root and for rows; uncovered originals still load on intersection',async t=>{
 const h=mounted(t,{locale:'fr',automatic:true}),rootSource=source(44),rowSource=source(45);
 const current=node(h.document,rootSource),row=node(h.document,rowSource);current.append(row);
 h.reader.register(current,rootSource,'44');h.reader.register(row,rowSource,'44');h.reader.afterRender();
 const incoming=node(h.document,rootSource),incomingRow=node(h.document,rowSource);incoming.append(incomingRow);incoming.remove();
 h.reader.register(incoming,rootSource,'44','on-request');h.reader.register(incomingRow,rowSource,'44','on-request');
 h.reader.retain(current,incoming);h.reader.afterRender();h.intersect(current);h.intersect(row);await flush();
 assert.equal(h.calls.length,0);
 h.reader.register(incoming,rootSource,'44');h.reader.register(incomingRow,rowSource,'44');
 h.reader.retain(current,incoming);h.reader.afterRender();h.intersect(current);h.intersect(row);await flush();
 assert.deepEqual(h.calls.map(x=>x.query.id),[rootSource.card.id,rowSource.card.id]);
 h.reader.register(incoming,rootSource,'44','on-request');h.reader.register(incomingRow,rowSource,'44','on-request');
 h.reader.retain(current,incoming);h.reader.afterRender();h.intersect(current);h.intersect(row);await flush();
 assert.equal(h.calls.length,2);
 assert.equal(current.querySelector('h3').textContent,rootSource.card.title);assert.equal(row.querySelector('h3').textContent,rowSource.card.title);
 assert.equal(current.querySelector('[data-editorial-reading-status-text]'),null);
});

test('visible exact title and excerpt leaves translate automatically while canonical records and attribution stay intact',async t=>{
 const original={kind:'global',card:{...article(31),title:'NASA published 42 results on 2 December 2026',summary:'The publisher reports 42 results.'}};
 const canonical=JSON.stringify(original),translatedTitle='NASA a publicat 42 de rezultate pe 2 decembrie 2026',translatedSummary='Publicatia prezinta 42 de rezultate.';
 const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
  const reply=await response(query).json();return new Response(JSON.stringify({...reply,fields:{title:translatedTitle,summary:translatedSummary},
   outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:'en',summary:'en'}}),{status:200,headers:{'content-type':'application/json'}});
 }});
 const row=node(h.document,original),title=row.querySelector('h3'),excerpt=row.querySelector('p'),link=row.querySelector('a');
 h.reader.register(row,original,'31');h.reader.afterRender();assert.equal(h.calls.length,0);
 h.intersect(row);await flush();
 assert.equal(h.calls.length,1);assert.equal(title.textContent,translatedTitle);assert.equal(excerpt.textContent,translatedSummary);
 assert.equal(title.lang,'ro-x-mtfrom-en');assert.equal(title.dir,'ltr');assert.equal(title.getAttribute('translate'),'no');
 assert.equal(link.href,original.card.sourceUrl);assert.equal(link.textContent,original.card.publisher);assert.equal(JSON.stringify(original),canonical);
 assert.equal(trigger(row).textContent,editorialTranslationMessages('ro').showOriginal);
 assert.equal(row.querySelector('[data-editorial-reading-attribution]').hidden,false);
 assert.equal(h.document.body.querySelector('dialog'),null);
 h.reader.dispose();assert.equal(title.textContent,original.card.title);assert.equal(excerpt.textContent,original.card.summary);
 assert.equal(title.lang,'en');assert.equal(title.dir,'auto');assert.equal(row.querySelector('[data-editorial-reading-attribution]'),null);
});

test('automatic reading never replaces a distinct original pair with a collapsed transformed headline and excerpt',async t=>{
 const original=completeOriginal(359),canonical={title:original.card.title,summary:original.card.summary};
 const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
  return completeReply(query,{fields:{title:'Un titlu tradus pentru verificare.',summary:'Un titlu  tradus pentru verificare.'}});
 }});
 const row=node(h.document,original);h.reader.register(row,original,'31');h.reader.afterRender();h.intersect(row);await flush();
 assert.equal(h.calls.length,1);assert.deepEqual(displayedPair(row),canonical);
 assert.equal(row.dataset.editorialReadingStatus,'unavailable');assert.equal(row.querySelector('[data-editorial-reading-attribution]').hidden,true);
});

test('all supported reading languages project a controlled foreign article and preserve its source',async t=>{
 for(const {code,direction} of LOCALES){
  const original={kind:'global',card:article(31,{language:code==='en'?'ro':'en'})};
  const h=mounted(t,{locale:code,automatic:true});
  const row=node(h.document,original);
  h.reader.register(row,original,'31');h.reader.afterRender();h.intersect(row);
  await flush();
  assert.deepEqual(h.calls.map(({query})=>query),[{id:original.card.id,revision:original.card.contentHash,cityId:null,epoch:'31',targetLanguage:code}]);
  const title=row.querySelector('h3');
  assert.equal(title.textContent,'Controlled translated wording '+original.card.id);
  assert.equal(title.lang,code+'-x-mtfrom-'+(code==='en'?'ro':'en'));
  assert.equal(title.dir,direction);
  assert.equal(row.querySelector('a').href,original.card.sourceUrl);
 }
});


function languageNote(document,row,tag,sourceLanguage='unknown'){
 const note=document.createElement(tag);note.dataset.originalLanguage=sourceLanguage;note.title='Previous context';note.textContent='Original source label';row.append(note);return note;
}
function unlabelledOriginal(){
 const card=article(37);
 const url='https://globalvoices.org/2026/11/22/controlled-source-language/';
 return {kind:'global',card:{...card,sourceUrl:url,identity:url,publisher:'Global Voices',sourceIds:['gv-culture']}};
}

test('all reading locales show the detected source on the exact receipt and restore labels when the projection ends',async t=>{
 for(const {code} of LOCALES){
  const h=mounted(t,{locale:code,automatic:true}),original=unlabelledOriginal(),row=node(h.document,original);
  const badge=languageNote(h.document,row,'span'),detail=languageNote(h.document,row,'p');
  const known=languageNote(h.document,row,'p','de'),nested=h.document.createElement('article');
  nested.dataset.editorialReference='another receipt';row.append(nested);
  const foreign=languageNote(h.document,nested,'span');
  h.reader.register(row,original,'31');h.reader.afterRender();h.intersect(row);await flush();
  const sourceLanguage=code==='en'?'ro':'en';
  const name=new Intl.DisplayNames([code],{type:'language'}).of(sourceLanguage);
  const description=translateLabel(code,'sourceLanguage',{language:name});
  assert.equal(badge.textContent,name);assert.equal(badge.title,description);
  assert.equal(badge.dataset.originalLanguage,'unknown');assert.equal(badge.dataset.detectedOriginalLanguage,sourceLanguage);
  assert.equal(detail.textContent,description);assert.equal(known.textContent,'Original source label');assert.equal(foreign.textContent,'Original source label');
  h.reader.dispose();
  assert.equal(badge.textContent,'Original source label');assert.equal(badge.title,'Previous context');
  assert.equal(badge.dataset.detectedOriginalLanguage,undefined);
 }
});

test('a translated card without a badge gets scoped source-language attribution; mixed and incomplete evidence never label the whole card',async t=>{
 for(const summarySource of [null,'missing','en','fr']){
  const original=unlabelledOriginal();
  if(summarySource!==null)original.card.summary='A separate original excerpt.';
  const h=mounted(t,{locale:'it',automatic:true,fetcher:async url=>{
   const query=parseEditorialTranslationQuery(url),reply=await response(query).json();
   if(summarySource!==null&&summarySource!=='missing'){
    reply.fields.summary='Un estratto tradotto.';reply.sourceLanguages.summary=summarySource;reply.outcomes.summary='translated';
   }
   return Response.json(reply);
  }});
  const row=node(h.document,original);
  h.reader.register(row,original,'37');h.reader.afterRender();h.intersect(row);await flush();
  const note=row.querySelector('[data-detected-original-language]');
  if(summarySource===null||summarySource==='en'){
   assert.equal(note?.dataset.detectedOriginalLanguage,'en');
   assert.equal(note?.textContent,translateLabel('it','sourceLanguage',{language:'inglese'}));
  }else assert.equal(note,null);
 }
});


test('native global and local cards skip the translation control, automatic preflight and failure notice across locale changes',async t=>{
 const h=mounted(t,{automatic:true}),localRecord=local(1),base=article(359);
 const global=(publisher,url)=>({kind:'global',card:{...base,publisher,sourceUrl:url,identity:url}});
 const originals=[
  global('Știrile ProTV','https://stirileprotv.ro/stiri/actualitate/incendiu-la-un-bloc-in-constructie-din-bucuresti.html'),
  global('HotNews.ro','https://hotnews.ro/incendiu-violent-la-un-bloc-in-constructie-4125872'),
  {kind:'local',card:newsCard(localRecord.snapshot.articles[0],localRecord.city)},
 ];
 const rows=originals.map(original=>{const row=node(h.document,original);h.reader.register(row,original,'271');return row;});
 h.reader.afterRender();
 for(const row of rows){assert.equal(trigger(row).hidden,true);trigger(row).fire('click');h.intersect(row);}
 await flush();assert.equal(h.calls.length,0);assert.equal(h.document.body.querySelector('dialog'),null);
 for(const row of rows)assert.equal(row.querySelector('[data-editorial-reading-status-text]'),null);
 h.reader.setLocale('it');
 for(const row of rows){assert.equal(trigger(row).hidden,false);h.intersect(row);}
 // Local source binding uses asynchronous WebCrypto. Await the actual
 // three authorized requests, not a single event-loop tick.
 await settled(()=>h.calls.length===3);assert.equal(h.calls.length,3);assert.ok(h.calls.every(call=>call.query.targetLanguage==='it'));
 h.reader.setLocale('ro');
 for(const [index,row] of rows.entries()){
  assert.equal(trigger(row).hidden,true);assert.equal(row.querySelector('[data-editorial-reading-status-text]'),null);
  assert.equal(row.querySelector('h3').textContent,originals[index].card.title);h.intersect(row);
 }
 await flush();assert.equal(h.calls.length,3);
});

test('native detection respects Chinese script differences and keeps an unknown publisher edition eligible',async t=>{
 const h=mounted(t,{automatic:true,locale:'zh-Hant'}),originals=[
  {kind:'global',card:article(357,{language:'zh-hant'})},
  {kind:'global',card:article(358,{language:'zh'})},unlabelledOriginal()
 ];
 const rows=originals.map(original=>{const row=node(h.document,original);h.reader.register(row,original,'272');return row;});
 h.reader.afterRender();
 assert.deepEqual(rows.map(row=>trigger(row).hidden),[true,false,false]);
 for(const row of rows)h.intersect(row);
 await flush();assert.equal(h.calls.length,2);assert.ok(h.calls.every(call=>call.query.targetLanguage==='zh-Hant'));
});

test('a validated same-language original receives the source label without claiming a machine translation',async t=>{
 const original=unlabelledOriginal(),h=mounted(t,{locale:'en',automatic:true,fetcher:async url=>{
  const query=parseEditorialTranslationQuery(url),base=await response(query).json();
  return Response.json({...base,status:'original',provider:null,fields:{title:original.card.title},outcomes:{title:'original'},sourceLanguages:{title:'en'}});
 }});
 const row=node(h.document,original);
 h.reader.register(row,original,'37');h.reader.afterRender();h.intersect(row);await flush();
 const note=row.querySelector('[data-detected-original-language]');
 assert.equal(row.dataset.editorialReadingStatus,'original');assert.equal(note?.textContent,translateLabel('en','sourceLanguage',{language:'English'}));
 assert.equal(note?.hidden,false);assert.equal(row.querySelector('h3').textContent,original.card.title);
 assert.equal(row.querySelector('[data-editorial-reading-attribution]').hidden,true);
 h.reader.dispose();assert.equal(row.querySelector('[data-detected-original-language]'),null);
});

test('automatic reading refuses unmarked, nonexact and nonleaf originals before any request',async t=>{
 const h=mounted(t,{automatic:true});
 for(const variant of ['unmarked','mismatch','nested']){
  const original=source(32),row=node(h.document,original),title=row.querySelector('h3');
  if(variant==='unmarked')delete title.dataset.editorialOriginalField;
  if(variant==='mismatch')title.textContent='Other content';
  if(variant==='nested'){const child=h.document.createElement('span');child.textContent=title.textContent;title.replaceChildren(child);}
  h.reader.register(row,original,'32');h.reader.afterRender();h.intersect(row);
 }
 await flush();assert.equal(h.calls.length,0);
});

test('automatic translation scopes nested originals to their own source receipt',async t=>{
 const h=mounted(t,{automatic:true}),first=source(33),second=source(34),parent=node(h.document,first),child=node(h.document,second);
 const firstTitle=parent.querySelector('h3'),secondTitle=child.querySelector('h3');parent.append(child);
 h.reader.register(parent,first,'33');h.reader.register(child,second,'34');h.reader.afterRender();h.intersect(parent);await flush();
 assert.equal(h.calls.length,1);assert.equal(firstTitle.textContent,'Controlled translated wording '+first.card.id);
 assert.equal(secondTitle.textContent,second.card.title);
 h.intersect(child);await flush();assert.equal(h.calls.length,2);assert.equal(secondTitle.textContent,'Controlled translated wording '+second.card.id);
});

test('duplicate visible projections share one request for the exact revision language city and epoch',async t=>{
 const h=mounted(t,{automatic:true}),original=source(35),a=node(h.document,original),b=node(h.document,original);
 h.reader.register(a,original,'35');h.reader.register(b,original,'35');h.reader.afterRender();h.intersect(a);h.intersect(b);await flush();
 assert.equal(h.calls.length,1);assert.equal(a.querySelector('h3').textContent,b.querySelector('h3').textContent);
 h.reader.afterRender();h.intersect(a);h.intersect(b);await flush();assert.equal(h.calls.length,1);
});

test('automatic queue has two active requests and at most twenty four waiting jobs',async t=>{
 const held=[];const h=mounted(t,{automatic:true,fetcher:async(url,options)=>new Promise(resolve=>held.push({query:parseEditorialTranslationQuery(url),options,resolve,done:false}))});
 const rows=[];for(let i=40;i<80;i++){const original=source(i),row=node(h.document,original);h.reader.register(row,original,'40');rows.push(row);}
 h.reader.afterRender();for(const row of rows)h.intersect(row);assert.equal(held.length,EDITORIAL_TRANSLATION_AUTO_LIMITS.concurrent);
 for(let pass=0;pass<20;pass++){const pending=held.filter(item=>!item.done);if(!pending.length)break;for(const item of pending){item.done=true;item.resolve(response(item.query));}await flush();}
 assert.equal(held.length,EDITORIAL_TRANSLATION_AUTO_LIMITS.concurrent+EDITORIAL_TRANSLATION_AUTO_LIMITS.queued);
});

test('automatic reader limits observed projections and lifetime attempts without resetting quota on locale changes',async t=>{
 const h=mounted(t,{automatic:true}),rows=[];
 for(let i=100;i<240;i++){const original=source(i),row=node(h.document,original);h.reader.register(row,original,'100');rows.push(row);}
 h.reader.afterRender();assert.equal(h.document.body.querySelectorAll('[data-editorial-reading-status-text]').length,0);
 for(let pass=0;pass<5;pass++){for(const row of rows)h.intersect(row);await flush();}
 assert.equal(h.calls.length,EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts);
 assert.ok(h.document.body.querySelectorAll('[data-editorial-reading-status-text]').length<=EDITORIAL_TRANSLATION_AUTO_LIMITS.nodes);
 h.reader.setLocale('it');for(const row of rows)h.intersect(row);await flush();assert.equal(h.calls.length,EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts);
 assert.deepEqual(rows.map(row=>row.querySelector('h3').textContent),rows.map((_row,index)=>source(100+index).card.title));
});

test('forty complete requested readings survive RO to IT to RO within the same eighty-request allowance',async t=>{
 const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});return completeReply(query);
 }});
 const originals=Array.from({length:40},(_value,index)=>completeOriginal(6000+index)),canonical=JSON.stringify(originals);
 const context='country=RO;city=683506;scope=all;period=recent;epoch=901';h.reader.setContext(context);
 const rows=originals.map(original=>{const row=node(h.document,original);h.reader.register(row,original,'901');return row;});
 const links=rows.map(row=>row.querySelector('a'));h.reader.afterRender();
 for(const [language,total] of [['ro',40],['it',80]]){
  h.reader.setLocale(language);h.reader.setContext(context);
  for(const [index,row] of rows.entries()){
   const query=editorialTranslationReaderContext(originals[index],'901',language).query;
   h.intersect(row);await settled(()=>displayedPair(row).summary===completePair(query).summary);
   assertCompletePair(row,completePair(query),language);
  }
  assert.equal(h.calls.length,total);
 }
 assert.deepEqual(h.calls.map(call=>call.query),['ro','it'].flatMap(targetLanguage=>originals.map(original=>({
  id:original.card.id,revision:original.card.contentHash,cityId:null,epoch:'901',targetLanguage,
 }))));
 assert.ok(h.calls.every(call=>call.options.headers[EDITORIAL_ORIGINAL_CONTENT_HEADER]===call.query.revision));
 h.reader.setLocale('ro');h.reader.setContext(context);h.reader.afterRender();
 for(const row of rows)h.intersect(row);await flush();
 assert.equal(h.calls.length,80,'returning to valid complete readings cannot spend a third set of automatic attempts');
 for(const [index,row] of rows.entries()){
  const query=editorialTranslationReaderContext(originals[index],'901','ro').query;
  assertCompletePair(row,completePair(query),'ro');
  assert.equal(row.querySelector('a'),links[index]);assert.equal(links[index].href,originals[index].card.sourceUrl);
 }
 assert.equal(JSON.stringify(originals),canonical,'projection must retain every original URL, revision and source field');
});

test('manual handoff reuses a complete pair after an automatic refusal through RO EN RO and DOM replacement',async t=>{
 const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
  return h.calls.length===2?completeReply(query):Response.json(editorialTranslationFailure('TRANSLATION_RATE_LIMITED'),{status:429});
 }});
 const original=completeOriginal(6300),canonical=JSON.stringify(original),context='reading:manual-handoff';
 const render=locale=>{
  const row=readingCard(h.document,original);presentSourceReading(row,original,locale,locale==='en'?'both':null);
  h.reader.register(row,original,'910');h.reader.afterRender();return row;
 };
 h.reader.setContext(context);let row=render('ro');h.intersect(row);await flush();
 assert.equal(h.calls.length,1);const reference=row.dataset.editorialReference;
 trigger(row).fire('click');await settled(()=>h.document.body.querySelector('[data-editorial-field="summary"]')!==null);
 const fields=completePair(h.calls[1].query);h.document.body.querySelector('dialog').querySelector('button').fire('click');
 assertCompletePair(row,fields,'ro');assert.equal(row.dataset.readingFields,'translated');
 for(const locale of ['en','ro']){
  h.reader.setLocale(locale);h.reader.setContext(context);row.remove();row=render(locale);h.intersect(row);await flush();
 }
 assertCompletePair(row,fields,'ro');assert.equal(row.dataset.editorialReference,reference);
 assert.equal(h.calls.length,2,'a manual receipt must not require a third HTTP request on return');
 assert.equal(JSON.stringify(original),canonical);assert.ok(row.querySelectorAll('a').some(link=>link.href===original.card.sourceUrl));
});

test('manual handoff supersedes late automatic failure without releasing its active slot early',async t=>{
 const held=[];
 const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
  if(h.calls.length===3)return completeReply(query);
  return new Promise(resolve=>held.push({query,options,resolve}));
 }});
 const originals=[6301,6302,6303].map(completeOriginal),rows=originals.map(original=>{
  const row=node(h.document,original);h.reader.register(row,original,'911');return row;
 });
 h.reader.afterRender();for(const row of rows)h.intersect(row);
 assert.equal(h.calls.length,2);trigger(rows[0]).fire('click');
 await settled(()=>h.document.body.querySelector('[data-editorial-field="summary"]')!==null);
 const fields=completePair(h.calls[2].query);assertCompletePair(rows[0],fields,'ro');
 assert.equal(held[0].options.signal.aborted,true);assert.equal(held[1].options.signal.aborted,false);
 assert.equal(h.calls.length,3,'the unrelated queued request waits for the old active load to settle');
 held[0].resolve(Response.json(editorialTranslationFailure('TRANSLATION_RATE_LIMITED'),{status:429}));await flush();await flush();
 assertCompletePair(rows[0],fields,'ro');assert.equal(h.calls.length,4);assert.equal(h.calls[3].query.id,originals[2].card.id);
 for(const request of held.slice(1))request.resolve(completeReply(request.query));await flush();
 assertCompletePair(rows[0],fields,'ro');
});

test('manual handoff has an independent exact expiry after dialog close and ignores a replaced timer',async t=>{
 let now=TIME;
 const h=mounted(t,{automatic:true,now:()=>now,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
  return completeReply(query,{fields:completePair(query,'receipt '+h.calls.length),expiresAt:now+60000});
 }});
 const original=completeOriginal(6304),row=node(h.document,original);h.reader.register(row,original,'912');h.reader.afterRender();
 trigger(row).fire('click');await settled(()=>h.document.body.querySelector('[data-editorial-field="summary"]')!==null);
 h.document.body.querySelector('dialog').querySelector('button').fire('click');h.intersect(row);await flush();
 const firstFields=completePair(h.calls[0].query,'receipt 1');assertCompletePair(row,firstFields,'ro');assert.equal(h.calls.length,1);
 const firstTimers=h.timers.filter(timer=>!timer.cancelled&&timer.delay===60000);assert.ok(firstTimers.length>0);
 now=TIME+10000;trigger(row).fire('click');
 await settled(()=>h.document.body.querySelector('[data-editorial-field="summary"]')?.textContent===completePair(h.calls[1].query,'receipt 2').summary);
 h.document.body.querySelector('dialog').querySelector('button').fire('click');
 const secondFields=completePair(h.calls[1].query,'receipt 2');assertCompletePair(row,secondFields,'ro');assert.equal(h.calls.length,2);
 now=TIME+60001;for(const timer of firstTimers)timer.callback();assertCompletePair(row,secondFields,'ro');
 now=TIME+70001;
 for(const timer of h.timers.filter(timer=>!timer.cancelled&&timer.delay===60000))timer.callback();
 assert.deepEqual(displayedPair(row),{title:original.card.title,summary:original.card.summary},'the visible pair expires without another UI action');
 h.reader.setLocale('en');h.reader.setLocale('ro');h.reader.afterRender();h.intersect(row);await flush();
 assert.deepEqual(displayedPair(row),{title:original.card.title,summary:original.card.summary});
 assert.notEqual(row.querySelector('[data-editorial-reading-attribution]')?.hidden,false);
 assert.equal(h.calls.length,2,'expired handoff cannot silently dispatch another provider request');
});

test('manual handoff releases a denied shared copy even after that copy was recycled',async t=>{
 const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
  return h.calls.length===2?completeReply(query):Response.json(editorialTranslationFailure('TRANSLATION_NO_REVIEWED_GRANT'),{status:403});
 }});
 const original=completeOriginal(6307),first=node(h.document,original);
 h.reader.register(first,original,'916');h.reader.afterRender();h.intersect(first);await flush();
 assert.equal(h.calls.length,1);first.remove();h.reader.afterRender();
 const second=node(h.document,original);h.reader.register(second,original,'916');h.reader.afterRender();
 trigger(second).fire('click');await settled(()=>h.document.body.querySelector('[data-editorial-field="summary"]')!==null);
 h.document.body.querySelector('dialog').querySelector('button').fire('click');h.intersect(second);await flush();
 const fields=completePair(h.calls[1].query);assertCompletePair(second,fields,'ro');
 h.document.body.append(first);h.reader.afterRender();h.intersect(first);await flush();
 assertCompletePair(first,fields,'ro');assert.equal(h.calls.length,2,'a previously denied copy shares the validated pair without new HTTP');
});

test('manual handoff bounds retained pairs without replenishing automatic attempts',async t=>{
 let manual=false;
 const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
  return manual?completeReply(query):Response.json(editorialTranslationFailure('TRANSLATION_RATE_LIMITED'),{status:429});
 }});
 const rows=[];
 for(let i=0;i<EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts+1;i++){
  const original=completeOriginal(6400+i),row=node(h.document,original);rows.push({row,original});
  h.reader.register(row,original,'917');h.reader.afterRender();h.intersect(row);await flush();
 }
 assert.equal(h.calls.length,EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts);manual=true;
 for(const {row} of rows){
  trigger(row).fire('click');await settled(()=>h.document.body.querySelector('[data-editorial-field="summary"]')!==null);
  h.document.body.querySelector('dialog').querySelector('button').fire('click');
 }
 for(const {row,original} of rows.slice(0,-1))assertCompletePair(row,completePair(editorialTranslationReaderContext(original,'917','ro').query),'ro');
 const last=rows.at(-1);assert.deepEqual(displayedPair(last.row),{title:last.original.card.title,summary:last.original.card.summary});
 const requests=h.calls.length;assert.equal(requests,EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts*2+1);
 h.reader.setLocale('en');h.reader.setLocale('ro');h.reader.afterRender();
 for(const {row} of rows)h.intersect(row);await flush();
 assert.equal(h.calls.length,requests,'manual success and locale changes cannot reset the lifetime request allowance');
 assertCompletePair(rows[0].row,completePair(editorialTranslationReaderContext(rows[0].original,'917','ro').query),'ro');
 assert.deepEqual(displayedPair(last.row),{title:last.original.card.title,summary:last.original.card.summary});
});

test('manual handoff cannot cross changed local content with the same feed document receipt',async t=>{
 const h=mounted(t,{automatic:true,locale:'it',fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
  return h.calls.length===1?completeReply(query,{sourceLanguage:'ro'}):Response.json(editorialTranslationFailure('TRANSLATION_RATE_LIMITED'),{status:429});
 }});
 const original=translationOriginal('local',{now:TIME,summary:'Primaria publica programul detaliat al transportului.'});
 const row=node(h.document,original),context=editorialTranslationReaderContext(original,'918','it');
 h.reader.register(row,original,'918');h.reader.afterRender();trigger(row).fire('click');
 await settled(()=>h.document.body.querySelector('[data-editorial-field="summary"]')!==null);
 h.document.body.querySelector('dialog').querySelector('button').fire('click');h.intersect(row);await flush();
 assertCompletePair(row,completePair(context.query),'it','ro');assert.equal(h.calls.length,1);
 const changed=translationOriginal('local',{now:TIME,summary:'Primaria corecteaza traseul si intervalul de circulatie.'});
 const changedContext=editorialTranslationReaderContext(changed,'918','it');
 assert.deepEqual(changedContext.query,context.query);assert.notEqual(changedContext.contentBinding.localPayload,context.contentBinding.localPayload);
 row.querySelector('h3').textContent=changed.card.title;row.querySelector('p').textContent=changed.card.news.summary;
 h.reader.register(row,changed,'918');h.reader.afterRender();h.intersect(row);await settled(()=>h.calls.length===2);await flush();
 assert.equal(h.calls.length,2);assert.equal(h.calls[1].options.headers[EDITORIAL_ORIGINAL_CONTENT_HEADER],translationHash(changedContext.contentBinding.localPayload));
 assert.deepEqual(displayedPair(row),{title:changed.card.title,summary:changed.card.news.summary});
 assert.notEqual(row.querySelector('[data-editorial-reading-attribution]')?.hidden,false);
});

test('manual handoff preserves manual-only and on-request originals and never retains a partial pair',async t=>{
 for(const mode of ['manual-only','on-request','partial']){
  const h=mounted(t,{automatic:mode!=='manual-only',fetcher:async(url,options)=>{
   const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
   return mode==='partial'?response(query):completeReply(query);
  }});
  const original=completeOriginal(6305),row=node(h.document,original),canonical=displayedPair(row);
  h.reader.register(row,original,'913',mode==='on-request'?'on-request':'automatic');h.reader.afterRender();
  trigger(row).fire('click');await settled(()=>h.document.body.querySelector('[data-editorial-field="title"]')!==null);
  h.document.body.querySelector('dialog').querySelector('button').fire('click');
  assert.deepEqual(displayedPair(row),canonical);assert.equal(h.calls.length,1);
 }
});

test('manual handoff is cleared by context reset, disposal or a changed exact source receipt',async t=>{
 for(const change of ['context','reset','dispose','epoch','revision']){
  const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
   const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
   return h.calls.length===1?completeReply(query):Response.json(editorialTranslationFailure('TRANSLATION_RATE_LIMITED'),{status:429});
  }});
  const original=completeOriginal(6306),row=node(h.document,original);h.reader.setContext('reading:one');
  h.reader.register(row,original,'914');h.reader.afterRender();trigger(row).fire('click');
  await settled(()=>h.document.body.querySelector('[data-editorial-field="summary"]')!==null);
  h.document.body.querySelector('dialog').querySelector('button').fire('click');h.intersect(row);await flush();
  assertCompletePair(row,completePair(h.calls[0].query),'ro');assert.equal(h.calls.length,1);
  if(change==='context')h.reader.setContext('reading:two');
  else if(change==='reset')h.reader.reset();
  else if(change==='dispose')h.reader.dispose();
  else h.reader.register(row,change==='revision'?{...original,card:{...original.card,contentHash:'b'.repeat(64)}}:original,change==='epoch'?'915':'914');
  h.reader.afterRender();h.intersect(row);await flush();
  assert.deepEqual(displayedPair(row),{title:original.card.title,summary:original.card.summary});
  assert.notEqual(row.querySelector('[data-editorial-reading-attribution]')?.hidden,false);
 }
});

test('returning to a locale cannot reuse an expired complete request even when its expiry timer has not run',async t=>{
 let now=TIME;
 const h=mounted(t,{automatic:true,now:()=>now,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
  if(h.calls.length===1)return completeReply(query);
  return new Promise(()=>{});
 }});
 const original=completeOriginal(6100),row=node(h.document,original),originalFields={title:original.card.title,summary:original.card.summary};
 h.reader.register(row,original,'902');h.reader.afterRender();h.intersect(row);
 await settled(()=>displayedPair(row).summary===completePair(h.calls[0].query).summary);
 assertCompletePair(row,completePair(h.calls[0].query),'ro');
 h.reader.setLocale('it');now=TIME+60000;
 // A background tab may deliver its timer after the reader switches back.
 h.reader.setLocale('ro');h.reader.afterRender();h.intersect(row);await flush();
 assert.deepEqual(displayedPair(row),originalFields);
 assert.notEqual(row.querySelector('[data-editorial-reading-attribution]')?.hidden,false);
 assert.ok(h.calls.length>=1&&h.calls.length<=2);
 if(h.calls.length===2)assert.deepEqual(h.calls[1].query,h.calls[0].query);
});

test('a completed reading cannot cross a real edition change, an explicit reset or disposal',async t=>{
 for(const change of ['context','reset','dispose']){
  let release;
  const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
   const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
   if(h.calls.length===1)return completeReply(query);
   return new Promise(resolve=>{release=resolve;});
  }});
  const original=completeOriginal(6101),row=node(h.document,original),originalFields={title:original.card.title,summary:original.card.summary};
  h.reader.setContext('country=RO;city=683506;scope=all;period=recent');
  h.reader.register(row,original,'903');h.reader.afterRender();h.intersect(row);
  await settled(()=>displayedPair(row).summary===completePair(h.calls[0].query).summary);
  assertCompletePair(row,completePair(h.calls[0].query),'ro');h.reader.setLocale('it');
  if(change==='context')h.reader.setContext('country=IT;city=3173435;scope=all;period=recent');
  else h.reader[change]();
  h.reader.setLocale('ro');h.reader.afterRender();h.intersect(row);await flush();
  assert.deepEqual(displayedPair(row),originalFields,change);
  assert.notEqual(row.querySelector('[data-editorial-reading-attribution]')?.hidden,false,change);
  if(change==='dispose'){
   h.reader.register(row,original,'903');h.reader.afterRender();h.intersect(row);await flush();
   assert.equal(h.calls.length,1);assert.equal(trigger(row),null);continue;
  }
  assert.equal(h.calls.length,2,change+' requires a newly authorized result even for an unchanged original');
  assert.deepEqual(h.calls[1].query,h.calls[0].query);
  const fields=completePair(h.calls[1].query,'after '+change);
  release(completeReply(h.calls[1].query,{fields}));await settled(()=>displayedPair(row).summary===fields.summary);
  assertCompletePair(row,fields,'ro');
 }
});

test('a source revision change cannot reuse a completed reading retained for the previous exact original',async t=>{
 let release;
 const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
  if(h.calls.length===1)return completeReply(query);
  return new Promise(resolve=>{release=resolve;});
 }});
 const original=completeOriginal(6102),canonical=JSON.stringify(original),row=node(h.document,original);
 h.reader.register(row,original,'904');h.reader.afterRender();h.intersect(row);
 await settled(()=>displayedPair(row).summary===completePair(h.calls[0].query).summary);
 h.reader.setLocale('it');
 const changed=translationOriginal('global',{now:TIME,id:original.card.id,identity:original.card.identity,sourceUrl:original.card.sourceUrl,
  title:'A corrected controlled headline',summary:'A corrected distinct source excerpt.'});
 assert.notEqual(changed.card.contentHash,original.card.contentHash);
 row.querySelector('h3').textContent=changed.card.title;row.querySelector('p').textContent=changed.card.summary;
 h.reader.register(row,changed,'904');h.reader.setLocale('ro');h.reader.afterRender();h.intersect(row);await flush();
 assert.equal(h.calls.length,2);assert.equal(h.calls[1].query.revision,changed.card.contentHash);
 assert.equal(h.calls[1].options.headers[EDITORIAL_ORIGINAL_CONTENT_HEADER],changed.card.contentHash);
 assert.deepEqual(displayedPair(row),{title:changed.card.title,summary:changed.card.summary});
 assert.notEqual(row.querySelector('[data-editorial-reading-attribution]')?.hidden,false);
 const fields=completePair(h.calls[1].query,'corrected');
 release(completeReply(h.calls[1].query,{fields}));await settled(()=>displayedPair(row).summary===fields.summary);
 assertCompletePair(row,fields,'ro');assert.equal(row.querySelector('a').href,changed.card.sourceUrl);
 assert.equal(JSON.stringify(original),canonical);
});

test('completed local pairs retain their controller binding across locales and a changed local payload requires a new request',async t=>{
 let hold=false,release;
 const h=mounted(t,{automatic:true,locale:'it',fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
  if(hold)return new Promise(resolve=>{release=resolve;});
  return completeReply(query,{sourceLanguage:'ro'});
 }});
 const original=translationOriginal('local',{now:TIME,summary:'Primaria publica programul detaliat al transportului.'}),canonical=JSON.stringify(original);
 const row=node(h.document,original),context=editorialTranslationReaderContext(original,'905','it');
 assert.equal(typeof context.contentBinding.localPayload,'string');
 h.reader.register(row,original,'905');h.reader.afterRender();
 for(const language of ['it','en']){
  h.reader.setLocale(language);h.intersect(row);
  const query=editorialTranslationReaderContext(original,'905',language).query;
  await settled(()=>displayedPair(row).summary===completePair(query).summary);
  assertCompletePair(row,completePair(query),language,'ro');
 }
 assert.equal(h.calls.length,2);
 assert.ok(h.calls.every(call=>call.query.cityId===original.card.news.cityId&&call.query.revision===original.card.news.documentHash));
 const contentHash=translationHash(context.contentBinding.localPayload);
 assert.ok(h.calls.every(call=>call.options.headers[EDITORIAL_ORIGINAL_CONTENT_HEADER]===contentHash));
 h.reader.setLocale('it');h.reader.afterRender();h.intersect(row);
 await settled(()=>displayedPair(row).summary===completePair(context.query).summary);
 assert.equal(h.calls.length,2);assertCompletePair(row,completePair(context.query),'it','ro');
 const changed=translationOriginal('local',{now:TIME,summary:'Primaria corecteaza traseul si intervalul de circulatie.'});
 const changedContext=editorialTranslationReaderContext(changed,'905','it');
 assert.deepEqual(changedContext.query,context.query,'the document receipt stays fixed in this content-binding regression');
 assert.notEqual(changedContext.contentBinding.localPayload,context.contentBinding.localPayload);
 hold=true;row.querySelector('h3').textContent=changed.card.title;row.querySelector('p').textContent=changed.card.news.summary;
 h.reader.register(row,changed,'905');h.reader.afterRender();h.intersect(row);await settled(()=>h.calls.length===3);
 assert.deepEqual(displayedPair(row),{title:changed.card.title,summary:changed.card.news.summary});
 assert.notEqual(row.querySelector('[data-editorial-reading-attribution]')?.hidden,false);
 assert.equal(h.calls[2].options.headers[EDITORIAL_ORIGINAL_CONTENT_HEADER],translationHash(changedContext.contentBinding.localPayload));
 assert.notEqual(h.calls[2].options.headers[EDITORIAL_ORIGINAL_CONTENT_HEADER],contentHash);
 const fields=completePair(h.calls[2].query,'updated payload');
 release(completeReply(h.calls[2].query,{fields,sourceLanguage:'ro'}));await settled(()=>displayedPair(row).summary===fields.summary);
 assertCompletePair(row,fields,'it','ro');assert.equal(row.querySelector('a').href,original.card.sourceUrl);
 assert.equal(JSON.stringify(original),canonical);
});

test('deep pagination observes newly mounted receipts after hundreds of licensed-source preflight denials',async t=>{
 let now=TIME;
 const eligible=source(799),calls=[];
 const h=mounted(t,{automatic:true,now:()=>now,fetcher:async url=>{
  const query=parseEditorialTranslationQuery(url);calls.push(query.id);
  if(query.id!==eligible.card.id)return new Response(JSON.stringify(editorialTranslationFailure('TRANSLATION_NO_REVIEWED_GRANT')),{status:403,headers:{'content-type':'application/json'}});
  const reply=await response(query).json();reply.expiresAt=new Date(now+60000).toISOString();
  return new Response(JSON.stringify(reply),{status:200,headers:{'content-type':'application/json'}});
 }});
 const rows=[];
 for(let page=0;page<4;page++){
  const start=rows.length;
  for(let i=0;i<76;i++){
   const original=source(400+start+i),row=node(h.document,original);
   h.reader.register(row,original,'100');rows.push(row);
  }
  h.reader.afterRender();
  assert.equal(calls.length,start,'mounting another page dispatches nothing offscreen');
  for(const row of rows.slice(start)){
   h.intersect(row);await flush();h.intersect(row,false);
  }
  now+=60000;
 }
 assert.equal(calls.length,304);assert.equal(new Set(calls).size,304);
 const target=node(h.document,eligible);h.reader.register(target,eligible,'100');h.reader.afterRender();
 h.intersect(target);await flush();
 assert.equal(target.querySelector('h3').textContent,'Controlled translated wording '+eligible.card.id);
 assert.equal(target.querySelector('h3').lang,'ro-x-mtfrom-en');
 const incoming=h.document.createElement('article');h.reader.register(incoming,eligible,'100');h.reader.retain(target,incoming);
 h.reader.afterRender();h.intersect(rows[0]);h.intersect(target);await flush();
 assert.equal(calls.length,305,'an already screened receipt and a retained translated card stay deduplicated');
 assert.equal(target.querySelector('h3').lang,'ro-x-mtfrom-en');
 assert.ok(h.document.body.querySelectorAll('[data-editorial-reading-status-text]').length<=EDITORIAL_TRANSLATION_AUTO_LIMITS.nodes);
});

test('ambiguous rights failure keeps its possible provider charge on every distinct receipt',async t=>{
 let count=0;
 const h=mounted(t,{automatic:true,fetcher:async()=>{
  count++;return new Response(JSON.stringify(editorialTranslationFailure('TRANSLATION_RIGHTS_UNAVAILABLE')),{status:503,headers:{'content-type':'application/json'}});
 }});
 for(let i=0;i<EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts+5;i++){
  const original=source(1000+i),row=node(h.document,original);h.reader.register(row,original,'102');h.reader.afterRender();
  h.intersect(row);await flush();h.intersect(row,false);
 }
 assert.equal(count,EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts);
});

test('preflight pacing resumes a visible eligible card automatically after the minute changes',async t=>{
 let now=Math.floor(TIME/60000)*60000,calls=0;const allowed=source(999);
 const h=mounted(t,{automatic:true,now:()=>now,fetcher:async url=>{
  calls++;const query=parseEditorialTranslationQuery(url);
  if(query.id!==allowed.card.id)return new Response(JSON.stringify(editorialTranslationFailure('TRANSLATION_NO_REVIEWED_GRANT')),{status:403,headers:{'content-type':'application/json'}});
  const reply=await response(query).json();reply.expiresAt=new Date(now+60000).toISOString();return new Response(JSON.stringify(reply),{status:200,headers:{'content-type':'application/json'}});
 }});
 for(let i=0;i<EDITORIAL_TRANSLATION_AUTO_LIMITS.screeningsPerMinute;i++){
  const original=source(800+i),row=node(h.document,original);h.reader.register(row,original,'101');h.reader.afterRender();
  h.intersect(row);await flush();h.intersect(row,false);
 }
 const row=node(h.document,allowed);h.reader.register(row,allowed,'101');h.reader.afterRender();h.intersect(row);await flush();
 assert.equal(calls,EDITORIAL_TRANSLATION_AUTO_LIMITS.screeningsPerMinute);
 const timer=h.timers.find(item=>!item.cancelled&&item.delay===60000);assert.ok(timer);
 now+=60000;timer.callback();await flush();
 assert.equal(row.querySelector('h3').lang,'ro-x-mtfrom-en');assert.equal(calls,EDITORIAL_TRANSLATION_AUTO_LIMITS.screeningsPerMinute+1);
});

test('locale and geography changes abort automatic requests and ignore delayed prior-language output',async t=>{
 const held=[];const h=mounted(t,{automatic:true,fetcher:async(url,options)=>new Promise(resolve=>held.push({query:parseEditorialTranslationQuery(url),options,resolve}))});
 const original=completeOriginal(6103),canonical=JSON.stringify(original),row=node(h.document,original);
 const originalFields={title:original.card.title,summary:original.card.summary};
 h.reader.register(row,original,'250');h.reader.afterRender();h.intersect(row);
 assert.equal(held.length,1);h.reader.setLocale('it');assert.equal(held[0].options.signal.aborted,true);
 held[0].resolve(completeReply(held[0].query,{fields:completePair(held[0].query,'late RO')}));await flush();
 assert.deepEqual(displayedPair(row),originalFields);assert.equal(held.length,1);
 assert.equal(row.querySelector('[data-editorial-reading-attribution]'),null);
 h.intersect(row);assert.equal(held.length,2);assert.equal(held[1].query.targetLanguage,'it');
 h.reader.setLocale('ro');assert.equal(held[1].options.signal.aborted,true);
 held[1].resolve(completeReply(held[1].query,{fields:completePair(held[1].query,'late IT')}));await flush();
 assert.deepEqual(displayedPair(row),originalFields);assert.equal(held.length,2);
 assert.equal(row.querySelector('[data-editorial-reading-attribution]'),null);
 h.intersect(row);assert.equal(held.length,3);assert.equal(held[2].query.targetLanguage,'ro');
 h.reader.setContext('another-city');assert.equal(held[2].options.signal.aborted,true);
 held[2].resolve(completeReply(held[2].query,{fields:completePair(held[2].query,'late previous city')}));await flush();
 assert.deepEqual(displayedPair(row),originalFields);assert.equal(row.querySelector('[data-editorial-reading-attribution]'),null);
 assert.equal(JSON.stringify(original),canonical);assert.equal(row.querySelector('a').href,original.card.sourceUrl);
});

test('an original revision replacement cannot receive an older automatic translation',async t=>{
 const held=[];const h=mounted(t,{automatic:true,fetcher:async(url,options)=>new Promise(resolve=>held.push({query:parseEditorialTranslationQuery(url),options,resolve}))});
 const original=source(251),row=node(h.document,original),title=row.querySelector('h3');h.reader.register(row,original,'251');h.reader.afterRender();h.intersect(row);
 const changed={kind:'global',card:{...original.card,contentHash:'b'.repeat(64),title:'New original content'}};
 title.textContent=changed.card.title;h.reader.register(row,changed,'252');assert.equal(held[0].options.signal.aborted,true);
 h.reader.afterRender();h.intersect(row);assert.equal(held[1].query.revision,changed.card.contentHash);assert.equal(held[1].query.epoch,'252');
 held[0].resolve(response(held[0].query));await flush();assert.equal(title.textContent,changed.card.title);
 held[1].resolve(response(held[1].query));await flush();assert.equal(title.textContent,'Controlled translated wording '+changed.card.id);
});

test('detached automatic work is cancelled and uncertain attempts are never retried automatically',async t=>{
 const held=[];const h=mounted(t,{automatic:true,fetcher:async(url,options)=>new Promise(resolve=>held.push({query:parseEditorialTranslationQuery(url),options,resolve}))});
 const original=source(253),row=node(h.document,original);h.reader.register(row,original,'253');h.reader.afterRender();h.intersect(row);
 row.remove();h.reader.afterRender();assert.equal(held[0].options.signal.aborted,true);
 held[0].resolve(response(held[0].query));await flush();
 h.document.body.append(row);h.reader.afterRender();h.intersect(row);await flush();assert.equal(held.length,1);
 assert.equal(row.querySelector('h3').textContent,original.card.title);assert.equal(row.dataset.editorialReadingStatus,'unavailable');
});

test('expiry and missing provider attribution restore the original without another automatic call',async t=>{
 const h=mounted(t,{automatic:true}),original=source(254),row=node(h.document,original),title=row.querySelector('h3');
 h.reader.register(row,original,'254');h.reader.afterRender();h.intersect(row);await flush();
 assert.notEqual(title.textContent,original.card.title);
 const expiry=h.timers.find(timer=>!timer.cancelled&&timer.delay===60000);assert.ok(expiry);expiry.callback();
 assert.equal(title.textContent,original.card.title);assert.equal(title.lang,'en');h.intersect(row);await flush();assert.equal(h.calls.length,1);
 const other=source(255),next=node(h.document,other);h.reader.register(next,other,'255');h.reader.afterRender();h.intersect(next);await flush();
 next.querySelector('img').fire('error');assert.equal(next.querySelector('h3').textContent,other.card.title);
 h.reader.afterRender();h.intersect(next);await flush();assert.equal(h.calls.length,2);assert.equal(next.dataset.editorialReadingStatus,'unavailable');
});

test('automatic translation applies local originals with exact city identity and target direction',async t=>{
 const h=mounted(t,{automatic:true,locale:'ar'}),localRecord=local(2),card=newsCard(localRecord.snapshot.articles[0],localRecord.city),original={kind:'local',card};
 const row=node(h.document,original);h.reader.register(row,original,'256');h.reader.afterRender();h.intersect(row);await settled(()=>h.calls.length===1&&row.querySelector('h3').dir==='rtl');
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].query.cityId,card.news.cityId);assert.equal(h.calls[0].query.revision,card.news.documentHash);
 assert.equal(h.calls[0].query.targetLanguage,'ar');assert.equal(row.querySelector('h3').dir,'rtl');
 h.document.documentElement.dataset.readerTheme='night';h.documentEvent('dlkt:theme-changed');
 assert.equal(row.querySelector('img').src,branding.nightBadgeUrl);
});

test('a hidden document or nonintersecting source never starts automatic work',async t=>{
 const h=mounted(t,{automatic:true}),original=source(257),row=node(h.document,original);
 h.reader.register(row,original,'257');h.reader.afterRender();h.intersect(row,false);await flush();assert.equal(h.calls.length,0);
 h.document.visibilityState='hidden';h.intersect(row);await flush();assert.equal(h.calls.length,0);
 h.document.visibilityState='visible';row.hidden=true;h.intersect(row);await flush();assert.equal(h.calls.length,0);
 row.hidden=false;h.intersect(row);await flush();assert.equal(h.calls.length,1);
});


test('registered Explore or saved originals mounted after the main render are observed without a manual refresh',async t=>{
 const h=mounted(t,{automatic:true}),original=source(258),row=node(h.document,original);
 h.reader.register(row,original,null);h.mutate([{addedNodes:[row],removedNodes:[]}]);h.intersect(row);await flush();
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].query.epoch,null);assert.notEqual(row.querySelector('h3').textContent,original.card.title);
 // Text changes caused by projection do not initiate another scan/request.
 h.mutate([{addedNodes:[new TextFixture('projection',h.document)],removedNodes:[]}]);await flush();assert.equal(h.calls.length,1);
});

test('queued automatic work waits for fresh visible-page evidence after active work finishes in a hidden tab',async t=>{
 const held=[];const h=mounted(t,{automatic:true,fetcher:async(url,options)=>new Promise(resolve=>held.push({query:parseEditorialTranslationQuery(url),options,resolve}))});
 const rows=[];for(let i=260;i<263;i++){const original=source(i),row=node(h.document,original);h.reader.register(row,original,null);rows.push(row);}
 h.reader.afterRender();for(const row of rows)h.intersect(row);assert.equal(held.length,2);
 h.document.visibilityState='hidden';h.documentEvent('visibilitychange');
 for(const item of [...held])item.resolve(response(item.query));await flush();assert.equal(held.length,2);
 h.document.visibilityState='visible';h.documentEvent('visibilitychange');await flush();assert.equal(held.length,2);
 rows[2].hidden=true;h.intersect(rows[2]);await flush();assert.equal(held.length,2);
 rows[2].hidden=false;h.intersect(rows[2]);assert.equal(held.length,3);
 held[2].resolve(response(held[2].query));await flush();
 assert.equal(rows[2].querySelector('h3').textContent,'Controlled translated wording '+held[2].query.id);
 h.reader.dispose();h.documentEvent('visibilitychange');h.intersect(rows[2]);await flush();assert.equal(held.length,3);
});

test('local automatic reading rejects URLs or receipts that do not match the reviewed local publisher and city',async t=>{
 const h=mounted(t,{automatic:true,locale:'ar'}),localRecord=local(1),article=localRecord.snapshot.articles[0];
 const valid=newsCard(article,localRecord.city);
 const invalid=[
  {...valid,sourceUrl:'https://outside.invalid/story'},
  {...valid,sourceUrl:article.url+'?redirect=elsewhere'},
  {...valid,news:{...article,url:'https://outside.invalid/story'}},
  {...valid,news:{...article,sourceId:'unreviewed-publisher'}},
  {...valid,publisher:'Unrelated publisher'},
  {...valid,id:article.id.replace('683506','2643743'),news:{...article,id:article.id.replace('683506','2643743'),cityId:'2643743'}},
 ];
 for(const card of invalid){
  const row=node(h.document,{kind:'local',card});h.reader.register(row,{kind:'local',card},'260');h.reader.afterRender();h.intersect(row);
  assert.equal(trigger(row),null);
 }
 const globalOriginal={kind:'global',card:{...source(270).card,sourceUrl:article.url}},globalRow=node(h.document,globalOriginal);
 h.reader.register(globalRow,globalOriginal,'260');h.reader.afterRender();h.intersect(globalRow);
 assert.equal(trigger(globalRow),null,'the global source allowlist does not gain local publisher URLs');
 await flush();assert.equal(h.calls.length,0);
});

test('local original dialog retains the byline and publisher terms without inferring reuse rights from legacy metadata',async t=>{
 const h=mounted(t,{automatic:true,locale:'ar'}),localRecord=local(1),base=localRecord.snapshot.articles[0];
 const feed=CITY_NEWS_FEEDS.find(value=>value.id==='bucharest-buletin');assert.ok(feed);
 const article={...base,id:'local-news:'+feed.cityId+':'+feed.id+':'+ 'e'.repeat(24),sourceId:feed.id,cityId:feed.cityId,
  title:'Bucuresti: programul unei expozitii',publisher:feed.publisher,url:'https://buletin.de/bucuresti/programul-unei-expozitii/',
  documentUrl:feed.endpoint,attribution:'Legacy source attribution claiming CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',byline:'By Controlled Author'};
 const card=newsCard(article,localRecord.city),original={kind:'local',card},before=JSON.stringify(original),row=node(h.document,original);
 h.reader.register(row,original,null);h.reader.afterRender();h.intersect(row);await settled(()=>h.calls.length===1&&row.querySelector('h3').textContent!==article.title);
 assert.equal(h.calls.length,1);assert.notEqual(row.querySelector('h3').textContent,article.title);
 trigger(row).fire('click');await settled(()=>h.calls.length===2);
 const copy=h.document.body.querySelector('[data-editorial-original-copy]');assert.ok(copy);
 const links=copy.querySelectorAll('a');assert.ok(links.some(link=>link.href===article.url));assert.ok(links.some(link=>link.href===feed.termsUrl&&link.textContent===translateLabel('ar','localNewsTerms')));
 assert.equal(links.some(link=>link.href===article.licenseUrl),false);
 assert.ok(copy.querySelectorAll('p').some(node=>node.textContent==='Controlled Author'));
 assert.ok(copy.querySelectorAll('p').some(node=>node.textContent===translateLabel('ar','localNewsCredit',{publisher:feed.publisher})));
 assert.equal(copy.textContent.includes(article.attribution),false);
 assert.equal(JSON.stringify(original),before);assert.equal(h.calls.length,2);
});

test('partial verified headline survives a guarded reading, a translated excerpt, and provider expiry with an exact original fallback',async t=>{
 const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});
  const reply=await response(query).json();
  return Response.json({...reply,fields:{summary:'Primăria va publica mâine toate documentele aprobate.'},
   sourceLanguages:{summary:'en'},outcomes:{summary:'translated'}});
 }});
 const title='Ședința consiliului începe luni dimineață.',raw='The council approved a new budget for the schools.';
 const original=source(4521);original.card={...original.card,title,summary:raw};
 const row=node(h.document,original),heading=row.querySelector('h3'),summary=row.querySelector('p'),missing=editorialTranslationMessages('ro').unavailable;
 Object.assign(row.dataset,{readingFields:'unavailable',readingGuard:'true',readingTitle:'original',readingSummary:'unavailable'});
 heading.dataset.readingField='title';summary.dataset.readingField='summary';summary.textContent=missing;
 h.reader.register(row,original,'19');h.reader.afterRender();
 assert.equal(summary.textContent,raw);assert.equal(heading.textContent,title);
 h.intersect(row);await flush();
 assert.equal(h.calls.length,1);assert.equal(heading.textContent,title);assert.equal(row.dataset.readingTitle,'original');
 assert.equal(row.dataset.readingSummary,'translated');assert.equal(row.dataset.readingFields,'translated');
 assert.equal(summary.textContent,'Primăria va publica mâine toate documentele aprobate.');
 h.reader.dispose();assert.equal(summary.textContent,raw);assert.equal(heading.textContent,title);
 assert.equal(row.dataset.readingFields,'unavailable');assert.equal(row.dataset.readingSummary,'unavailable');
});

test('a partial translation cannot duplicate a retained native field or count the repeated pair as translated',async t=>{
 for(const native of ['title','summary']){
  const field=native==='title'?'summary':'title',verified='Primăria publică mâine documentele aprobate.',raw='A separate statement arrived on Tuesday.';
  const original=source(4531);original.card={...original.card,[native]:verified,[field]:raw};
  const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
   const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});const reply=await response(query).json();
   return Response.json({...reply,fields:{[field]:verified.replace('publică mâine','publică  mâine')},sourceLanguages:{[field]:'en'},outcomes:{[field]:'translated'}});
  }});
  const row=readingCard(h.document,original);presentSourceReading(row,original,'ro',native);
  h.reader.register(row,original,'19');h.reader.afterRender();h.intersect(row);await flush();
  assert.equal(h.calls.length,1);assert.deepEqual(displayedPair(row),{title:original.card.title,summary:original.card.summary});
  assert.equal(row.dataset.readingFields,'unavailable');assert.equal(row.dataset.editorialReadingStatus,'unavailable');
  assert.equal(row.querySelector('[data-editorial-reading-attribution]').hidden,true);
 }
});

test('verified native title-only readings do not request translation for a missing source excerpt',async t=>{
 const h=mounted(t,{automatic:true});
 const title='Ședința consiliului începe luni dimineață.';
 const {summary:discarded,...base}=article(4522);
 const cases=[
  {name:'verified native title only',proof:'original',lang:'ro',display:title,hidden:true},
  {name:'unconfirmed title',proof:'unavailable',lang:'ro',display:editorialTranslationMessages('ro').unavailable,hidden:false},
  {name:'existing foreign excerpt',proof:'original',lang:'ro',display:title,summary:'The council approved a new budget.',hidden:false},
  {name:'stale language receipt',proof:'original',lang:'en',display:title,hidden:false},
  {name:'changed original wording',proof:'original',lang:'ro',display:'Un titlu diferit.',hidden:false},
 ];
 const rows=cases.map((entry,index)=>{
  const original={kind:'global',card:{...base,...article(4522+index),title,summary:entry.summary}};
  const row=node(h.document,original),heading=row.querySelector('h3');
  Object.assign(row.dataset,{readingGuard:'true',readingFields:'unavailable',readingTitle:entry.proof,readingSummary:'unavailable'});
  heading.dataset.readingField='title';heading.lang=entry.lang;heading.textContent=entry.display;
  h.reader.register(row,original,'19');return row;
 });
 h.reader.afterRender();
 for(const [index,row] of rows.entries())assert.equal(trigger(row).hidden,cases[index].hidden,cases[index].name);
 const native=rows[0];trigger(native).fire('click');h.intersect(native);await flush();
 assert.equal(h.calls.length,0);assert.equal(h.document.body.querySelector('dialog'),null);
 assert.equal(native.querySelector('h3').textContent,title);
 assert.equal(native.dataset.readingFields,'unavailable');
 assert.equal(native.dataset.readingSummary,'unavailable');
 h.reader.setLocale('it');assert.equal(trigger(native).hidden,false);
 h.reader.setLocale('ro');assert.equal(trigger(native).hidden,true);
 h.intersect(native);await flush();assert.equal(h.calls.length,0);
});

function readingCard(document,original){
 const row=node(document,original),body=document.createElement('div'),details=document.createElement('details');
 body.className='card-content';details.className='evidence';
 const title=row.querySelector('h3'),anchor=document.createElement('a'),summary=row.querySelector('p');
 anchor.href=original.card.sourceUrl;anchor.textContent=title.textContent;title.replaceChildren(anchor);
 body.append(title);if(summary){summary.className='card-context';body.append(summary);}
 row.prepend(body);row.append(details);return row;
}

test('every configured reading language keeps eligible source text visible without falsely certifying localization',()=>{
 const {document}=dom();
 for(const {code} of LOCALES){
  const original=source(5001);original.card={...original.card,title:'The council published its transport plan',summary:'The next meeting will take place on Monday.'};
  const row=readingCard(document,original),before=JSON.stringify(original);
  // A generated/stale presentation cannot replace the exact source fields.
  row.querySelector('h3').textContent='Stale heading';
  row.querySelector('p').textContent='Generated fallback is not the source excerpt.';
  presentSourceReading(row,original,code,null);
  const title=row.querySelector('[data-reading-field="title"]'),summary=row.querySelector('[data-reading-field="summary"]');
  assert.equal(title.textContent,original.card.title);assert.equal(summary.textContent,original.card.summary);
  assert.equal(title.lang,'und');assert.equal(summary.lang,'und');
  assert.equal(row.dataset.readingTitle,'unavailable');assert.equal(row.dataset.readingSummary,'unavailable');
  assert.equal(row.dataset.readingFields,'unavailable');assert.equal(row.dataset.readingGuard,'true');
  assert.equal(row.querySelector('[data-reading-original-note]').textContent,translateLabel(code,'originalTitle'));
  assert.ok(row.querySelectorAll('a').some(link=>link.href===original.card.sourceUrl));
  assert.equal(JSON.stringify(original),before);
 }
});

test('native local and global proof keeps only exact distinct source fields, never a placeholder or fabricated summary',()=>{
 const {document}=dom(),sample=local(1),title='Ședința consiliului începe luni dimineață.',summary='Consilierii vor discuta bugetul școlilor din oraș.';
 const raw=newsCard(sample.snapshot.articles[0],sample.city);
 const cases=[
  {kind:'global',card:{...article(5002),title,summary}},
  {kind:'local',card:{...raw,title,news:{...raw.news,title,summary}}},
 ];
 for(const original of cases){
  const complete=readingCard(document,original);presentSourceReading(complete,original,'ro','both');
  assert.equal(complete.querySelector('[data-reading-field="title"]').textContent,title);
  assert.equal(complete.querySelector('[data-reading-field="summary"]').textContent,summary);
  assert.equal(complete.querySelector('[data-reading-field="title"]').lang,'ro');
  assert.equal(complete.querySelector('[data-reading-field="summary"]').lang,'ro');
  assert.equal(complete.dataset.readingFields,'original');
  assert.equal(complete.querySelector('[data-reading-original-note]'),null);
  const partial=structuredClone(original);
  if(partial.kind==='global')delete partial.card.summary;else delete partial.card.news.summary;
  const row=readingCard(document,partial);presentSourceReading(row,partial,'ro','title');
  assert.equal(row.querySelector('[data-reading-field="title"]').textContent,title);
  assert.equal(row.querySelector('[data-reading-field="summary"]').textContent,'');
  assert.equal(row.dataset.readingFields,'unavailable');assert.equal(row.dataset.readingSummary,'unavailable');
  const repeated=structuredClone(original);
  if(repeated.kind==='global')repeated.card.summary=title;else repeated.card.news.summary=title;
  const duplicate=readingCard(document,repeated);presentSourceReading(duplicate,repeated,'ro','both');
  assert.equal(duplicate.querySelector('[data-reading-field="summary"]').textContent,'');
  assert.equal(duplicate.dataset.readingFields,'unavailable');
 }
});

test('grant denial preserves source content, and authorized projection hides and restores the original label',async t=>{
 const denied=source(5003),allowed=source(5004);
 for(const original of [denied,allowed])original.card={...original.card,title:'The council published its transport plan',summary:'The next meeting will take place on Monday.'};
 const h=mounted(t,{automatic:true,fetcher:async url=>{
  const query=parseEditorialTranslationQuery(url);
  if(query.id===denied.card.id)return new Response(JSON.stringify(editorialTranslationFailure('TRANSLATION_NO_REVIEWED_GRANT')),{status:403,headers:{'content-type':'application/json'}});
  const reply=await response(query).json();
  return Response.json({...reply,fields:{title:'Consiliul a publicat planul de transport.',summary:'Următoarea ședință va avea loc luni.'},outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:'en',summary:'en'}});
 }});
 const rows=[denied,allowed].map(original=>{const row=readingCard(h.document,original);presentSourceReading(row,original,'ro',null);h.reader.register(row,original,'19');return row;});
 h.reader.afterRender();for(const row of rows)h.intersect(row);await flush();
 const title=row=>row.querySelector('[data-reading-field="title"]');
 const excerpt=row=>row.querySelector('[data-reading-field="summary"]');
 const note=row=>row.querySelector('[data-reading-original-note]');
 assert.equal(title(rows[0]).textContent,denied.card.title);assert.equal(excerpt(rows[0]).textContent,denied.card.summary);
 assert.equal(rows[0].dataset.readingFields,'unavailable');assert.equal(note(rows[0]).hidden,false);
 assert.equal(rows[0].querySelector('[data-editorial-reading-status-text]').textContent,editorialTranslationMessages('ro').unavailable);
 assert.equal(title(rows[1]).textContent,'Consiliul a publicat planul de transport.');
 assert.equal(excerpt(rows[1]).textContent,'Următoarea ședință va avea loc luni.');
 assert.equal(rows[1].dataset.readingFields,'translated');assert.equal(note(rows[1]).hidden,true);
 h.reader.dispose();
 assert.equal(title(rows[1]).textContent,allowed.card.title);assert.equal(excerpt(rows[1]).textContent,allowed.card.summary);
 assert.equal(title(rows[1]).lang,'und');assert.equal(rows[1].dataset.readingFields,'unavailable');assert.equal(note(rows[1]).hidden,false);
});

test('a publisher localized projection still certifies the exact localized text, language and source link',()=>{
 const {document}=dom(),original=source(5005),row=readingCard(document,original);
 const reading={locale:'ro',title:'Consiliul a publicat planul de transport.',summary:'Următoarea ședință va avea loc luni.',url:'https://example.org/ro/article',credit:'Publisher',licenseUrl:'https://creativecommons.org/licenses/by/4.0/'};
 presentPublisherReading(row,reading);
 assert.equal(row.dataset.readingFields,'publisher');assert.equal(row.dataset.readingGuard,undefined);
 const fields=row.querySelectorAll('[data-publisher-reading-field]');
 assert.deepEqual(fields.map(field=>field.textContent),[reading.title,reading.summary]);assert.ok(fields.every(field=>field.lang==='ro'));
 assert.equal(fields[0].getAttribute('href'),reading.url);assert.equal(row.querySelector('[data-reading-original-note]'),null);
});

test('P0 screenshot regression: retained fallback headings and excerpts are restored from the exact source even before intersection',async t=>{
 const h=mounted(t,{automatic:true,fetcher:async url=>{
  h.calls.push(parseEditorialTranslationQuery(url));
  return Response.json(editorialTranslationFailure('TRANSLATION_NO_REVIEWED_GRANT'),{status:403});
 }});
 const cases=[
  {locale:'ro',title:'Poliția publică date despre transportul local.',summary:undefined},
  {locale:'en',title:'The council published its transport plan',summary:'The next meeting will take place on Monday.'}
 ];
 const rows=[];
 for(const [index,entry] of cases.entries()){
  const original=source(5100+index);
  original.card={...original.card,title:entry.title,summary:entry.summary};
  const row=readingCard(h.document,original);presentSourceReading(row,original,'ro',entry.locale==='ro'?'title':null);
  const title=row.querySelector('[data-reading-field="title"]'),summary=row.querySelector('[data-reading-field="summary"]');
  title.textContent=editorialTranslationMessages('ro').unavailable;
  summary.textContent=editorialTranslationMessages('ro').unavailable;
  h.reader.register(row,original,'19');
  rows.push({row,original,title,summary});
  assert.equal(title.textContent,entry.title);
  assert.equal(summary.textContent,entry.summary??'');
  assert.equal(row.dataset.readingTitle,'unavailable','damaged proof cannot certify a language');
  assert.equal(row.dataset.readingSummary,'unavailable');
  assert.equal(row.dataset.readingFields,'unavailable');
 }
 h.reader.afterRender();
 for(const {row} of rows)h.intersect(row);
 await flush();
 for(const {original,row,title,summary} of rows){
  assert.equal(title.textContent,original.card.title);
  assert.equal(summary.textContent,original.card.summary??'');
  assert.equal(row.dataset.readingFields,'unavailable');
  assert.ok(row.querySelectorAll('a').some(a=>a.href===original.card.sourceUrl));
 }
});

test('ICEO 2 automatic presentation uses an attached complete pair and retains provider attribution without another HTTP request',async t=>{
 const {original:translationOriginal}=await import('./fixtures/editorial-translation.mjs');
 const original=translationOriginal('global');
 let calls=0;
 const env=mounted(t,{automatic:true,fetcher:async()=>{calls++;assert.fail('attached prepared content must not fetch');}});
 const row=node(env.document,original),context=editorialTranslationReaderContext(original,'11','ro');
 assert.ok(context);
 const value={version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query:context.query,key:'a'.repeat(64),expiresAt:new Date(TIME+60000).toISOString(),
  provider:EDITORIAL_TRANSLATION_PROVIDER,fields:{title:'Titlu tradus pentru verificare.',summary:'Rezumat tradus pentru verificarea articolului.'},
  outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:'en',summary:'en'}};
 env.reader.register(row,original,'11','automatic',{contentHash:original.card.contentHash,reading:value});env.reader.afterRender();env.intersect(row);
 await settled(()=>row.querySelector('h3').textContent===value.fields.title);
 assert.equal(row.querySelector('[data-editorial-original-field="summary"]').textContent,value.fields.summary);
 assert.equal(row.querySelector('[data-editorial-reading-attribution]').hidden,false);
 assert.equal(original.card.summary,'A controlled excerpt.');assert.equal(calls,0);
});

async function preparedJourney(t,count,options={}){
 const {original:translationOriginal}=await import('./fixtures/editorial-translation.mjs');
 let calls=0;
 const h=mounted(t,{...options,automatic:true,fetcher:async(...args)=>{calls++;if(options.fetcher)return options.fetcher(...args);assert.fail('complete prepared reading must not fetch');}});
 const rows=[];
 for(let index=0;index<count;index++){
  if(rows.length)h.intersect(rows.at(-1).row,false);
  const url=`https://www.ecb.europa.eu/press/pr/date/2026/html/prepared-journey-${index}.en.html`;
  const original=translationOriginal('global',{id:index.toString(16).padStart(24,'0'),identity:url,sourceUrl:url,
   title:`A controlled headline ${index}`,summary:`A controlled excerpt for article ${index}.`});
  const context=editorialTranslationReaderContext(original,'11','ro');assert.ok(context);
  const reading={version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query:context.query,key:'a'.repeat(64),expiresAt:new Date(TIME+60000).toISOString(),
   provider:EDITORIAL_TRANSLATION_PROVIDER,fields:{title:`Titlu verificat pentru articolul ${index}.`,summary:`Rezumat verificat cu informatii despre articolul ${index}.`},
   outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:'en',summary:'en'}};
  const row=node(h.document,original);
  h.reader.register(row,original,'11','automatic',{contentHash:original.card.contentHash,reading});h.reader.afterRender();h.intersect(row);
  await settled(()=>row.querySelector('h3').textContent===reading.fields.title).catch(()=>assert.fail(`Prepared card ${index+1} did not become readable`));
  assert.equal(row.querySelector('[data-editorial-original-field="summary"]').textContent,reading.fields.summary);
  assert.equal(row.querySelector('[data-editorial-reading-attribution]').hidden,false);
  rows.push({row,original,reading});
 }
 return {...h,rows,get requested(){return calls;}};
}

test('prepared reading covers a 500-card journey and returning to an earlier card without provider requests',async t=>{
 const h=await preparedJourney(t,500),first=h.rows[0];
 h.intersect(h.rows.at(-1).row,false);h.intersect(first.row);
 await settled(()=>first.row.querySelector('h3').textContent===first.reading.fields.title);
 assert.equal(first.row.querySelector('[data-editorial-reading-attribution]').hidden,false);
 assert.equal(first.original.card.title,'A controlled headline 0');assert.equal(h.requested,0);
 assert.ok(h.document.body.querySelectorAll('[data-editorial-reading-status-text]').length<=EDITORIAL_TRANSLATION_AUTO_LIMITS.nodes);
});

test('a completed prepared receipt that expires offscreen remains original on return without a new provider attempt',async t=>{
 let now=TIME;
 const h=await preparedJourney(t,129,{now:()=>now}),first=h.rows[0];
 assert.equal(first.row.querySelector('h3').textContent,first.original.card.title,'recycling restores the exact source');
 now=TIME+60001;
 for(const timer of h.timers)if(!timer.cancelled&&timer.delay===60000)timer.callback();
 h.intersect(h.rows.at(-1).row,false);h.intersect(first.row);await flush();
 assert.equal(first.row.querySelector('h3').textContent,first.original.card.title);
 assert.equal(first.row.querySelector('[data-editorial-original-field="summary"]').textContent,first.original.card.summary);
 assert.equal(first.row.dataset.editorialReadingStatus,'expired');
 assert.equal(first.row.querySelector('[data-editorial-reading-attribution]').hidden,true);assert.equal(h.requested,0);
});

test('replaying a completed prepared receipt cannot start a provider request when it expires in the queue',async t=>{
 const {original:translationOriginal}=await import('./fixtures/editorial-translation.mjs');
 let now=TIME;const held=[];
 const h=await preparedJourney(t,129,{now:()=>now,fetcher:()=>new Promise(resolve=>held.push(resolve))}),first=h.rows[0];
 h.intersect(h.rows.at(-1).row,false);
 for(let index=0;index<2;index++){
  const original=translationOriginal('global',{id:(5000+index).toString(16).padStart(24,'0'),title:`A pending source headline ${index}`});
  const row=node(h.document,original);h.reader.register(row,original,'11');h.reader.afterRender();h.intersect(row);
 }
 await settled(()=>held.length===2);h.intersect(first.row);
 assert.equal(first.row.querySelector('h3').textContent,first.original.card.title);
 now=TIME+60001;
 for(const resolve of held)resolve(new Response(JSON.stringify(editorialTranslationFailure('TRANSLATION_NO_REVIEWED_GRANT')),{status:403,headers:{'content-type':'application/json'}}));
 await settled(()=>first.row.dataset.editorialReadingStatus==='expired');
 assert.equal(first.row.querySelector('h3').textContent,first.original.card.title);
 assert.equal(first.row.querySelector('[data-editorial-reading-attribution]').hidden,true);assert.equal(h.requested,2);
});

test('recycled prepared reading binds a changed language and rejects a superseded original before using its replacement',async t=>{
 const {original:translationOriginal}=await import('./fixtures/editorial-translation.mjs');
 const h=await preparedJourney(t,129),first=h.rows[0];
 h.reader.setLocale('it');
 const italian={...first.reading,query:editorialTranslationReaderContext(first.original,'11','it').query,
  fields:{title:'Titolo verificato per il primo articolo.',summary:'Un riepilogo verificato con i fatti del primo articolo.'}};
 h.reader.register(first.row,first.original,'11','automatic',{contentHash:first.original.card.contentHash,reading:italian});h.reader.afterRender();h.intersect(first.row);
 await settled(()=>first.row.querySelector('h3').textContent===italian.fields.title);
 assert.equal(first.row.querySelector('h3').lang,'it-x-mtfrom-en');
 const revised=translationOriginal('global',{...first.original.card,title:'The corrected controlled source headline',summary:'The corrected source has a distinct informative excerpt.'});
 first.row.querySelector('h3').textContent=revised.card.title;first.row.querySelector('h3').lang='en';
 first.row.querySelector('[data-editorial-original-field="summary"]').textContent=revised.card.summary;
 h.reader.register(first.row,revised,'11','automatic',{contentHash:first.original.card.contentHash,reading:italian});h.reader.afterRender();h.intersect(first.row);
 await settled(()=>first.row.dataset.editorialReadingStatus==='unavailable');
 assert.equal(first.row.querySelector('h3').textContent,revised.card.title);
 const replacement={...italian,query:editorialTranslationReaderContext(revised,'11','it').query,
  fields:{title:'Titolo corretto e verificato del primo articolo.',summary:'Un riepilogo aggiornato e verificato dei fatti corretti.'}};
 h.reader.register(first.row,revised,'11','automatic',{contentHash:revised.card.contentHash,reading:replacement});h.reader.afterRender();h.intersect(first.row);
 await settled(()=>first.row.querySelector('h3').textContent===replacement.fields.title);
 assert.equal(first.row.querySelector('[data-editorial-original-field="summary"]').textContent,replacement.fields.summary);
 assert.equal(first.row.querySelector('[data-editorial-reading-attribution]').hidden,false);assert.equal(h.requested,0);
});

test('expired attached readings use only the ordinary bounded authorization path, including expiry while queued',async t=>{
 const {original:translationOriginal}=await import('./fixtures/editorial-translation.mjs');
 let now=TIME;const held=[],calls=[];
 const h=mounted(t,{automatic:true,now:()=>now,fetcher:async url=>{
  const query=parseEditorialTranslationQuery(url);calls.push(query.id);
  if(held.length<2)return new Promise(resolve=>held.push({query,resolve}));
  return new Response(JSON.stringify(editorialTranslationFailure('TRANSLATION_NO_REVIEWED_GRANT')),{status:403,headers:{'content-type':'application/json'}});
 }});
 for(const id of [8200,8201]){const original=source(id),row=node(h.document,original);h.reader.register(row,original,'11');h.reader.afterRender();h.intersect(row);}
 assert.equal(held.length,2);
 const original=translationOriginal('global'),row=node(h.document,original),context=editorialTranslationReaderContext(original,'11','ro');assert.ok(context);
 const prepared={contentHash:original.card.contentHash,reading:{version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query:context.query,key:'a'.repeat(64),expiresAt:new Date(now+1000).toISOString(),
  provider:EDITORIAL_TRANSLATION_PROVIDER,fields:{title:'Titlu tradus pentru verificare.',summary:'Rezumat tradus pentru verificarea articolului.'},
  outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:'en',summary:'en'}}};
 h.reader.register(row,original,'11','automatic',prepared);h.reader.afterRender();h.intersect(row);
 assert.equal(calls.length,2,'queued receipt makes no additional request');
 now+=2000;held[0].resolve(response(held[0].query));
 await settled(()=>calls.includes(original.card.id));await flush();
 assert.equal(row.querySelector('h3').textContent,original.card.title,'expired receipt and denied rights cannot publish translated wording');
 assert.equal(calls.filter(id=>id===original.card.id).length,1);
 h.intersect(row,false);h.intersect(row);await flush();
 assert.equal(calls.filter(id=>id===original.card.id).length,1,'denied receipt cannot repeatedly screen on intersection');
 held[1].resolve(response(held[1].query));await flush();
});

test('expired attached readings cannot bypass the lifetime automatic attempt limit',async t=>{
 const {original:translationOriginal}=await import('./fixtures/editorial-translation.mjs');
 let calls=0;const h=mounted(t,{automatic:true,fetcher:async url=>{calls++;return response(parseEditorialTranslationQuery(url));}});
 for(let i=0;i<EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts;i++){
  const original=source(9000+i),row=node(h.document,original);h.reader.register(row,original,'11');h.reader.afterRender();h.intersect(row);await flush();h.intersect(row,false);
 }
 assert.equal(calls,EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts);
 const original=translationOriginal('global'),row=node(h.document,original),context=editorialTranslationReaderContext(original,'11','ro');assert.ok(context);
 const prepared={contentHash:original.card.contentHash,reading:{version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query:context.query,key:'a'.repeat(64),expiresAt:new Date(TIME-1).toISOString(),
  provider:EDITORIAL_TRANSLATION_PROVIDER,fields:{title:'Titlu tradus pentru verificare.',summary:'Rezumat tradus pentru verificarea articolului.'},
  outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:'en',summary:'en'}}};
 h.reader.register(row,original,'11','automatic',prepared);h.reader.afterRender();h.intersect(row);await flush();
 assert.equal(calls,EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts);
 assert.equal(row.querySelector('h3').textContent,original.card.title);
});

test('prepared-only Explore presents a validated cached pair automatically and never requests absent, expired, foreign-locale or invalid copy',async t=>{
 let calls=0;
 const h=mounted(t,{automatic:true,fetcher:async()=>{calls++;assert.fail('prepared-only automatic work must not fetch');}});
 const original=translationOriginal('global'),context=editorialTranslationReaderContext(original,'11','ro');assert.ok(context);
 const reading={version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query:context.query,key:'a'.repeat(64),expiresAt:new Date(TIME+60000).toISOString(),
  provider:EDITORIAL_TRANSLATION_PROVIDER,fields:{title:'Titlu tradus pentru verificare.',summary:'Rezumat tradus pentru verificarea articolului.'},
  outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:'en',summary:'en'}};
 const exact={contentHash:original.card.contentHash,reading};
 const row=node(h.document,original);h.reader.register(row,original,'11','prepared-only',exact);h.reader.afterRender();h.intersect(row);
 await settled(()=>row.querySelector('h3').textContent===reading.fields.title);
 assert.equal(row.querySelector('[data-editorial-original-field="summary"]').textContent,reading.fields.summary);
 assert.equal(row.querySelector('[data-editorial-reading-attribution]').hidden,false);
 for(const prepared of [undefined,{...exact,reading:{...reading,expiresAt:new Date(TIME-1).toISOString()}},
  {...exact,reading:{...reading,query:{...reading.query,targetLanguage:'fr'}}},{...exact,contentHash:'f'.repeat(64)}]){
  const other=node(h.document,original);h.reader.register(other,original,'11','prepared-only',prepared);h.reader.afterRender();h.intersect(other);
  await flush();await flush();assert.equal(other.querySelector('h3').textContent,original.card.title);
  assert.equal(other.querySelector('[data-editorial-original-field="summary"]').textContent,original.card.summary);
  assert.notEqual(other.querySelector('[data-editorial-reading-attribution]')?.hidden,false);
  h.intersect(other,false);h.intersect(other);await flush();
 }
 assert.equal(calls,0);
 assert.equal(original.card.summary,'A controlled excerpt.');
});

test('prepared-only receipt that expires behind occupied automatic slots never dispatches',async t=>{
 let now=TIME;const held=[],calls=[];
 const h=mounted(t,{automatic:true,now:()=>now,fetcher:async url=>{
  const query=parseEditorialTranslationQuery(url);calls.push(query.id);
  if(held.length<2)return new Promise(resolve=>held.push({query,resolve}));
  assert.fail('expired prepared-only receipt must not request');
 }});
 for(const id of [8202,8203]){const original=source(id),row=node(h.document,original);h.reader.register(row,original,'11');h.reader.afterRender();h.intersect(row);}
 assert.equal(held.length,2);
 const original=translationOriginal('global'),row=node(h.document,original),context=editorialTranslationReaderContext(original,'11','ro');assert.ok(context);
 const prepared={contentHash:original.card.contentHash,reading:{version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query:context.query,key:'a'.repeat(64),expiresAt:new Date(now+1000).toISOString(),
  provider:EDITORIAL_TRANSLATION_PROVIDER,fields:{title:'Titlu tradus pentru verificare.',summary:'Rezumat tradus pentru verificarea articolului.'},
  outcomes:{title:'translated',summary:'translated'},sourceLanguages:{title:'en',summary:'en'}}};
 h.reader.register(row,original,'11','prepared-only',prepared);h.reader.afterRender();h.intersect(row);assert.equal(calls.length,2);
 now+=2000;held[0].resolve(response(held[0].query));await flush();await flush();
 assert.equal(row.querySelector('h3').textContent,original.card.title);
 assert.notEqual(row.querySelector('[data-editorial-reading-attribution]')?.hidden,false);
 h.intersect(row,false);h.intersect(row);await flush();
 assert.equal(calls.length,2);
 held[1].resolve(response(held[1].query));await flush();
});

test('prepared-only Explore reuses a complete manually requested pair inline without additional requests',async t=>{
 let now=TIME;
 const h=mounted(t,{automatic:true,now:()=>now,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});return completeReply(query);
 }});
 const original=completeOriginal(6307),canonical={title:original.card.title,summary:original.card.summary};
 const render=locale=>{
  const row=readingCard(h.document,original);presentSourceReading(row,original,locale,null);
  h.reader.register(row,original,'915','prepared-only');h.reader.afterRender();return row;
 };
 let row=render('ro');h.intersect(row);await flush();
 assert.deepEqual(displayedPair(row),canonical);assert.equal(h.calls.length,0);
 trigger(row).fire('click');await settled(()=>h.document.body.querySelector('[data-editorial-field="summary"]')!==null);
 h.document.body.querySelector('dialog').querySelector('button').fire('click');h.intersect(row);await flush();
 const query=h.calls[0].query;
 assertCompletePair(row,completePair(query),'ro');assert.equal(row.dataset.readingFields,'translated');assert.equal(h.calls.length,1);
 for(const locale of ['it','ro']){
  h.reader.setLocale(locale);row.remove();row=render(locale);h.intersect(row);await flush();
  if(locale==='it')assert.deepEqual(displayedPair(row),canonical);else assertCompletePair(row,completePair(query),'ro');
 }
 row.remove();row=render('ro');h.intersect(row);await flush();
 assertCompletePair(row,completePair(query),'ro');assert.equal(h.calls.length,1);
 now=TIME+61000;h.reader.afterRender();h.intersect(row);await flush();
 assert.deepEqual(displayedPair(row),canonical);assert.notEqual(row.querySelector('[data-editorial-reading-attribution]')?.hidden,false);
 assert.equal(h.calls.length,1,'an expired manually prepared pair cannot silently dispatch another request');
});

test('prepared-only Explore never applies a partial manual translation inline',async t=>{
 const h=mounted(t,{automatic:true,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});return response(query);
 }});
 const original=completeOriginal(6308),row=node(h.document,original),canonical=displayedPair(row);
 h.reader.register(row,original,'916','prepared-only');h.reader.afterRender();h.intersect(row);await flush();assert.equal(h.calls.length,0);
 trigger(row).fire('click');await settled(()=>h.document.body.querySelector('[data-editorial-field="title"]')!==null);
 h.document.body.querySelector('dialog').querySelector('button').fire('click');h.intersect(row);await flush();
 assert.deepEqual(displayedPair(row),canonical);assert.equal(h.calls.length,1);
 assert.notEqual(row.querySelector('[data-editorial-reading-attribution]')?.hidden,false);
});


function assertHeadlineOnly(row,title,locale,translated=true){
 assert.deepEqual(displayedPair(row),{title,summary:''});
 const headline=row.querySelector('[data-reading-field="title"]');
 assert.equal(row.dataset.readingTitle,translated?'translated':'unavailable');
 assert.equal(row.dataset.readingSummary,'unavailable','a missing excerpt cannot become a reading');
 assert.equal(row.dataset.readingFields,'unavailable','headline success is never aggregate pair coverage');
 if(translated){
  assert.equal(headline.lang,locale+'-x-mtfrom-en');
  assert.equal(headline.getAttribute('translate'),'no');
  assert.equal(row.querySelector('[data-editorial-reading-attribution]').hidden,false);
 }else assert.notEqual(row.querySelector('[data-editorial-reading-attribution]')?.hidden,false);
}

test('prepared-only attached headline receipt localizes an exact title-only original without a POST or fabricated excerpt',async t=>{
 let now=TIME,calls=0;
 const h=mounted(t,{automatic:true,now:()=>now,fetcher:async()=>{calls++;assert.fail('attached headline must not fetch');}});
 const original=translationOriginal('global',{summary:undefined}),canonical=JSON.stringify(original);
 const context=editorialTranslationReaderContext(original,'917','ro');assert.ok(context);assert.equal(context.originalFields.summary,undefined);
 const reading=await response(context.query).json(),prepared={contentHash:original.card.contentHash,reading};
 const render=locale=>{
  const row=readingCard(h.document,original);presentSourceReading(row,original,locale,null);
  h.reader.register(row,original,'917','prepared-only',prepared);h.reader.afterRender();h.intersect(row);return row;
 };
 let row=render('ro');await settled(()=>displayedPair(row).title===reading.fields.title);
 assertHeadlineOnly(row,reading.fields.title,'ro');assert.equal(calls,0);
 for(const locale of ['it','ro']){
  h.reader.setLocale(locale);row.remove();row=render(locale);await flush();
  if(locale==='it')assertHeadlineOnly(row,original.card.title,locale,false);
  else{await settled(()=>displayedPair(row).title===reading.fields.title);assertHeadlineOnly(row,reading.fields.title,locale);}
 }
 now=TIME+61000;h.reader.afterRender();h.intersect(row);await flush();
 assertHeadlineOnly(row,original.card.title,'ro',false);assert.equal(calls,0);
 assert.equal(JSON.stringify(original),canonical);assert.ok(row.querySelectorAll('a').some(link=>link.href===original.card.sourceUrl));
});

test('prepared-only rejects an attached title-only reply for an original that has a real excerpt',async t=>{
 let calls=0;const h=mounted(t,{automatic:true,fetcher:async()=>{calls++;assert.fail('prepared-only cannot fetch');}});
 const original=translationOriginal('global'),canonical={title:original.card.title,summary:original.card.summary};
 const context=editorialTranslationReaderContext(original,'918','ro');assert.ok(context);
 const reading=await response(context.query).json(),row=readingCard(h.document,original);
 presentSourceReading(row,original,'ro',null);
 h.reader.register(row,original,'918','prepared-only',{contentHash:original.card.contentHash,reading});h.reader.afterRender();h.intersect(row);await flush();
 assert.deepEqual(displayedPair(row),canonical);assert.equal(row.dataset.readingTitle,'unavailable');assert.equal(row.dataset.readingFields,'unavailable');
 assert.notEqual(row.querySelector('[data-editorial-reading-attribution]')?.hidden,false);assert.equal(calls,0);
});

for(const activation of ['automatic','prepared-only'])test('a validated exact headline-only '+activation+' reading survives locale remounts until expiry without another POST',async t=>{
 let now=TIME;
 const h=mounted(t,{automatic:true,now:()=>now,fetcher:async(url,options)=>{
  const query=parseEditorialTranslationQuery(url);h.calls.push({query,options});return response(query);
 }});
 const original=translationOriginal('global',{summary:undefined}),canonical=JSON.stringify(original);
 const render=locale=>{
  const row=readingCard(h.document,original);presentSourceReading(row,original,locale,locale==='en'?'title':null);
  h.reader.register(row,original,'919',activation);h.reader.afterRender();return row;
 };
 let row=render('ro');h.intersect(row);await flush();
 if(activation==='prepared-only'){
  assert.equal(h.calls.length,0);trigger(row).fire('click');await settled(()=>h.document.body.querySelector('[data-editorial-field="title"]')!==null);
  h.document.body.querySelector('dialog').querySelector('button').fire('click');h.intersect(row);
 }
 const title='Controlled translated wording '+original.card.id;
 await settled(()=>displayedPair(row).title===title);assertHeadlineOnly(row,title,'ro');assert.equal(h.calls.length,1);
 for(const locale of ['en','ro']){
  h.reader.setLocale(locale);row.remove();row=render(locale);h.intersect(row);await flush();
  if(locale==='en'){
   assert.deepEqual(displayedPair(row),{title:original.card.title,summary:''});assert.equal(trigger(row).hidden,true);
   assert.equal(row.dataset.readingTitle,'original');assert.equal(row.dataset.readingSummary,'unavailable');assert.equal(row.dataset.readingFields,'unavailable');
  }else{await settled(()=>displayedPair(row).title===title);assertHeadlineOnly(row,title,'ro');}
 }
 assert.equal(h.calls.length,1);
 now=TIME+61000;h.reader.afterRender();h.intersect(row);await flush();
 assertHeadlineOnly(row,original.card.title,'ro',false);assert.equal(h.calls.length,1);
 assert.equal(JSON.stringify(original),canonical);
});
