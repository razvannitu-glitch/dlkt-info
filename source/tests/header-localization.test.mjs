import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {parseDocument,DomUtils} from 'htmlparser2';
import {setupHeader} from '../.build/src/entry/header.js';
import {setupLanguage,cityLabel} from '../.build/src/i18n/browser.js';
import {LOCALES,MESSAGES} from '../.build/src/i18n/catalog.js';
import {findCity} from '../.build/src/local/cities.js';

// The compiled header and language controllers run against the actual shipped header markup.
// This bounded DOM fixture observes state/focus and request/storage effects; it is not visual QA.
class TextFixture{
 constructor(text){this.textContent=text;this.parentElement=null;}
 matches(){return false;}
 querySelectorAll(){return [];}
 contains(target){return this===target;}
}
class ElementFixture extends EventTarget{
 constructor(tag,attributes={}){
  super();this.tagName=tag.toUpperCase();this.attributes=new Map();this.children=[];this.parentElement=null;this.dataset={};
  this.value='';this.copy='';this.style={setProperty(){}};
  for(const [key,value]of Object.entries(attributes))this.setAttribute(key,value);
 }
 get id(){return this.getAttribute('id')??'';}
 get className(){return this.getAttribute('class')??'';}
 get hidden(){return this.attributes.has('hidden');}
 set hidden(value){if(value)this.setAttribute('hidden','');else this.removeAttribute('hidden');}
 get textContent(){return this.copy+this.children.map(child=>child.textContent).join('');}
 set textContent(value){this.copy=String(value);for(const child of this.children)child.parentElement=null;this.children=[];}
 setAttribute(key,value){
  this.attributes.set(key,String(value));
  if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/gu,(_match,letter)=>letter.toUpperCase())]=String(value);
 }
 getAttribute(key){return this.attributes.get(key)??null;}
 removeAttribute(key){this.attributes.delete(key);}
 append(...children){for(const child of children){child.parentElement=this;this.children.push(child);}}
 contains(target){return this===target||this.children.some(child=>child.contains(target));}
 matches(selector){
  return selector.split(',').some(raw=>{
   const part=raw.trim();if(part==='button:not([hidden])')return this.tagName==='BUTTON'&&!this.hidden;
   if(part.startsWith('.'))return this.className.split(/\s+/u).includes(part.slice(1));
   if(part.startsWith('#'))return this.id===part.slice(1);
   const tag=/^[a-z][a-z0-9-]*/iu.exec(part)?.[0];
   if(tag&&this.tagName!==tag.toUpperCase())return false;
   const attributes=[...part.matchAll(/\[([a-z0-9-]+)(?:="([^"]*)"|=([^\]]+))?\]/giu)];
   if(!tag&&!attributes.length)return false;
   return attributes.every(([,name,quoted,unquoted])=>{
    const value=this.getAttribute(name),expected=quoted??unquoted;
    return expected===undefined?value!==null:value===expected;
   });
  });
 }
 querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
 closest(selector){for(let node=this;node;node=node.parentElement)if(node.matches(selector))return node;return null;}
 getBoundingClientRect(){return{height:48};}
 focus(){document.activeElement=this;}
 click(){this.dispatchEvent(new Event('click'));}
}
class ButtonFixture extends ElementFixture{constructor(attributes={}){super('button',attributes);}}
class SelectFixture extends ElementFixture{constructor(attributes={}){super('select',attributes);}}
class CustomEventFixture extends Event{constructor(type,options={}){super(type,options);this.detail=options.detail;}}
function element(tag,attributes){return tag==='button'?new ButtonFixture(attributes):tag==='select'?new SelectFixture(attributes):new ElementFixture(tag,attributes);}
function fixtureNode(node){
 if(node.type==='text')return new TextFixture(node.data);
 const result=element(node.name,node.attribs);
 result.append(...node.children.filter(child=>child.type==='text'||child.type==='tag').map(fixtureNode));return result;
}
function harness(t){
 const previous=new Map(),install=(name,value)=>{
  previous.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
  Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});
 };
 const parsed=parseDocument(readFileSync('public/iceo.html','utf8'));
 const actualHeader=DomUtils.findAll(node=>node.name==='header'&&node.attribs?.class?.split(/\s+/u).includes('site-header'),parsed.children)[0];
 assert.ok(actualHeader,'the actual public header exists');
 const doc=new EventTarget();doc.documentElement=element('html');doc.documentElement.dataset.readerTheme='day';
 doc.body=element('body');doc.body.dataset.entryView='start';doc.documentElement.append(doc.body);
 const header=fixtureNode(actualHeader);doc.body.append(header);doc.activeElement=doc.body;
 doc.getElementById=id=>doc.body.querySelector('#'+id);doc.querySelector=selector=>doc.body.querySelector(selector);
 doc.querySelectorAll=selector=>doc.body.querySelectorAll(selector);doc.createElement=tag=>element(tag);
 const draft=element('input',{id:'fixture-draft'});draft.value='A city query still being edited';
 const original=element('p',{'data-editorial-original-field':'title',translate:'no'});original.textContent='Controlled publisher original';
 doc.body.append(draft,original);
 const win=new EventTarget();win.location=new URL('https://www.dlkt.info/?lang=en&context=preserved');
 const reads=[],writes=[],historyCalls=[],requests=[];
 win.localStorage={getItem(key){reads.push(key);return null;},setItem(key,value){writes.push([key,value]);}};
 const history={pushState(state,title,url){historyCalls.push({state,title,url});win.location=new URL(url,win.location);}};
 for(const [name,value]of Object.entries({document:doc,window:win,history,navigator:{languages:['en-US'],language:'en-US'},
  Element:ElementFixture,HTMLElement:ElementFixture,Node:ElementFixture,HTMLButtonElement:ButtonFixture,
  HTMLSelectElement:SelectFixture,CustomEvent:CustomEventFixture,ResizeObserver:class{observe(){}},
  fetch:(...args)=>{requests.push(args);throw Error('UNEXPECTED_HEADER_REQUEST');}}))install(name,value);
 t.after(()=>{for(const [name,descriptor]of previous){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}});
 setupHeader();setupLanguage();
 const menu=doc.getElementById('header-menu'),nav=doc.getElementById('header-navigation'),picker=doc.getElementById('reader-language'),
  city=doc.getElementById('entry-show-city'),account=nav.querySelector('a[href="/account"]'),label=menu.querySelector('[data-menu-label]');
 assert.ok(account);
 return{doc,win,draft,original,menu,nav,picker,city,account,label,reads,writes,historyCalls,requests,
  choose(locale){picker.value=locale;picker.dispatchEvent(new Event('change'));},
  select(value){doc.dispatchEvent(new CustomEventFixture('dlkt:city-selected',{detail:value}));}};
}

test('the real header localizes open and closed controls across all30 locales without changing focus or navigation',t=>{
 const h=harness(t);assert.equal(h.menu.hidden,false);assert.equal(h.nav.hidden,true);
 assert.equal(h.label.textContent,'Menu');assert.equal(h.account.textContent,'My account');
 assert.deepEqual(h.reads,['dlkt-reader-language-v1']);assert.deepEqual(h.writes,[]);
 h.draft.focus();const draft=h.draft.value;
 let changes=0;
 for(const {code}of LOCALES){
  const messages=MESSAGES[code];h.choose(code);changes++;
  assert.equal(h.label.textContent,messages.menu,code);assert.equal(h.menu.getAttribute('aria-label'),messages.openMenu,code);
  assert.equal(h.nav.hidden,true);assert.equal(h.menu.getAttribute('aria-expanded'),'false');
  assert.equal(h.account.textContent,messages.myAccount,code);assert.equal(h.account.getAttribute('href'),'/account');
  assert.equal(h.nav.getAttribute('aria-label'),messages.settingsAndAccount,code);assert.equal(h.city.textContent,messages.navMyCity,code);
  assert.strictEqual(h.doc.activeElement,h.draft);assert.equal(h.draft.value,draft);
  h.menu.click();assert.equal(h.nav.hidden,false);assert.equal(h.menu.getAttribute('aria-expanded'),'true');
  assert.equal(h.label.textContent,messages.close);assert.equal(h.menu.getAttribute('aria-label'),messages.closeMenu);
  assert.strictEqual(h.doc.activeElement,h.city);h.picker.focus();
  const next=code==='ro'?'en':'ro';h.choose(next);changes++;
  assert.equal(h.label.textContent,MESSAGES[next].close);assert.equal(h.menu.getAttribute('aria-label'),MESSAGES[next].closeMenu);
  assert.equal(h.nav.hidden,false);assert.equal(h.menu.getAttribute('aria-expanded'),'true');assert.strictEqual(h.doc.activeElement,h.picker);
  h.menu.click();assert.equal(h.nav.hidden,true);assert.strictEqual(h.doc.activeElement,h.menu);
  assert.equal(h.label.textContent,MESSAGES[next].menu);h.draft.focus();
  assert.equal(h.original.textContent,'Controlled publisher original');assert.equal(h.original.getAttribute('translate'),'no');
  assert.equal(h.win.location.searchParams.get('context'),'preserved');
  assert.equal(h.doc.getElementById('entry-today').getAttribute('aria-current'),'page');
 }
 assert.equal(h.writes.length,changes,'only each explicit language preference is stored');
 assert.ok(h.writes.every(([key])=>key==='dlkt-reader-language-v1'));
 assert.equal(h.historyCalls.length,changes,'only the existing language URL update runs');
 assert.deepEqual(h.reads,['dlkt-reader-language-v1']);assert.deepEqual(h.requests,[]);
});

test('the selected city name changes presentation while its canonical evidence and the open draft stay intact',t=>{
 const h=harness(t),catalogCity=findCity('683506');assert.ok(catalogCity);
 const city=Object.freeze({...catalogCity}),before=JSON.stringify(city);
 h.select({city,estimated:true,restored:false});assert.equal(h.city.textContent,'Bucharest');
 h.menu.click();h.picker.focus();const draft=h.draft.value,requestCount=h.requests.length;
 for(const locale of ['ro','it','ja','en','ro']){
  h.choose(locale);
  assert.equal(h.city.textContent,{ro:'Bucuresti',it:'Bucarest',ja:'ブカレスト',en:'Bucharest'}[locale]);
  assert.equal(h.nav.hidden,false);assert.equal(h.menu.getAttribute('aria-expanded'),'true');
  assert.strictEqual(h.doc.activeElement,h.picker);assert.equal(h.draft.value,draft);
  assert.equal(JSON.stringify(city),before);assert.equal(h.requests.length,requestCount);
 }
 assert.equal(cityLabel({id:'683506',name:'Canonical city name',countryCode:'US'}),'Canonical city name','an unrelated country cannot receive the Romanian alias');
 assert.equal(cityLabel({id:'1850147',name:'東京',countryCode:'JP'}),'東京','unsupported city aliases preserve the original script');
 const stored=h.writes.length;
 h.select({city:{...city,id:null},estimated:true,restored:false});assert.equal(h.city.textContent,'Bucuresti');
 h.select({city:null});assert.equal(h.city.textContent,'Bucuresti');
 assert.equal(h.writes.length,stored);assert.deepEqual(h.requests,[]);assert.equal(JSON.stringify(city),before);
 assert.equal(h.original.textContent,'Controlled publisher original');
});

test('a language change preserves the current disclosure and Escape still closes it with focus restored',t=>{
 const h=harness(t);h.menu.click();h.picker.focus();h.choose('ro');
 assert.equal(h.label.textContent,'Închide');assert.equal(h.menu.getAttribute('aria-label'),'Închide meniul');
 assert.equal(h.account.textContent,'Contul meu');assert.equal(h.nav.getAttribute('aria-label'),'Setări și cont');
 const escape=new Event('keydown',{cancelable:true});Object.defineProperty(escape,'key',{value:'Escape'});h.doc.dispatchEvent(escape);
 assert.equal(escape.defaultPrevented,true);assert.equal(h.nav.hidden,true);assert.equal(h.menu.getAttribute('aria-expanded'),'false');
 assert.equal(h.label.textContent,'Meniu');assert.equal(h.menu.getAttribute('aria-label'),'Deschide meniul');assert.strictEqual(h.doc.activeElement,h.menu);
 h.doc.dispatchEvent(new CustomEventFixture('dlkt:entry-view',{detail:{view:'start'}}));
 assert.equal(h.label.textContent,'Meniu');assert.equal(h.account.textContent,'Contul meu');assert.deepEqual(h.requests,[]);
});

// Replay the real menu/Escape path that precedes native mobile acceptance.
// The continuation uses the shipped function and the measured run515 geometry;
// these bounded DOM checks prove focus ownership, not the500-story live target.
async function closedMenuContinuation(t,{asset,duplicate=false,deferred=false,before='menu',during=null}){
 const h=harness(t),script=readFileSync(asset,'utf8'),start=script.indexOf('async function showNewsPage(focus)'),end=script.indexOf("required('#discovery').addEventListener('click'",start);
 assert.ok(start>=0&&end>start);
 h.menu.click();
 const escape=new Event('keydown',{cancelable:true});Object.defineProperty(escape,'key',{value:'Escape'});h.doc.dispatchEvent(escape);
 assert.strictEqual(h.doc.activeElement,h.menu);assert.equal(h.nav.hidden,true);assert.equal(h.menu.getAttribute('aria-expanded'),'false');
 if(before==='body')h.doc.activeElement=h.doc.body;
 if(before==='input')h.draft.focus();
 if(before==='select')h.picker.focus();
 const reveals=[],old={dataset:{newsStreamKey:'old'},isConnected:true,getBoundingClientRect:()=>({top:-1166,bottom:-602.671875})};
 const added={dataset:{newsStreamKey:'new'},isConnected:true,getBoundingClientRect:()=>({top:-1095.671875,bottom:-602.71875}),scrollIntoView:options=>reveals.push(['news',options.block,options.behavior])};
 let nodes=[old],rendered=false,calls=0,state={loading:false,error:null,canContinue:true,limitReached:false,manualContinuation:false,page:{nextCursor:'before'},items:[old]};
 h.doc.visibilityState='visible';h.win.scrollY=182944;h.win.innerHeight=844;h.doc.defaultView=h.win;
 h.doc.scrollingElement={get scrollHeight(){return h.win.scrollY+h.win.innerHeight;}};
 const controls={hidden:false,getBoundingClientRect:()=>({top:rendered?-590.71875:-590.671875,bottom:rendered?-513.71875:-513.671875}),scrollIntoView:options=>reveals.push(['controls',options.block,options.behavior])};
 const target={ownerDocument:h.doc,dataset:{newsroomReadings:deferred?'pending':'ready'},querySelectorAll:()=>nodes,contains:node=>nodes.includes(node)};
 const getById=h.doc.getElementById;h.doc.getElementById=id=>id==='home-more-controls'?controls:id==='discovery-cards'?target:getById(id);
 const changeFocus=()=>{
  if(during==='input')h.draft.focus();
  if(during==='menu')h.menu.focus();
  if(during==='open-menu'){h.menu.click();h.menu.focus();}
  if(during==='visible-navigation')h.nav.hidden=false;
  if(during==='dialog')h.doc.body.append(element('dialog',{open:''}));
 };
 const context={document:h.doc,newsSourceScope:'all',newsFilter:'all',newsPeriod:'recent',newsInteractionRevision:0,contextualCity:null,contextualCountry:'US',focusAfterNewsroomPresentation:null,getLocale:()=> 'en',
  newsContinuation:{view:()=>state,next:async()=>{calls++;h.win.scrollY+=duplicate?0:595;state={...state,manualContinuation:duplicate,page:{nextCursor:'after'},items:duplicate?[old]:[old,added]};if(!deferred)changeFocus();}},
  required:()=>target,renderDiscovery:()=>{if(!deferred){nodes=[...state.items];rendered=true;}}};
 runInNewContext(script.slice(start,end)+'\nthis.automatic=showNewsPage(false);',context);await context.automatic;
 if(deferred){assert.equal(reveals.length,0);nodes=[...state.items];rendered=true;target.dataset.newsroomReadings='ready';changeFocus();context.focusAfterNewsroomPresentation?.();}
 assert.equal(calls,1,'presentation recovery does not initiate another continuation');assert.deepEqual(h.requests,[]);
 assert.strictEqual(state.items[0],old,'the displayed prefix is retained');
 if(before==='menu'&&during===null)assert.strictEqual(h.doc.activeElement,h.menu,'recovery does not take keyboard focus');
 return reveals;
}

for(const asset of ['.build/src/iceo/browser.js','public/iceo.js']){
 for(const duplicate of [false,true])for(const deferred of [false,true]){
  test(`${asset}: closed-menu focus permits ${duplicate?'duplicate-only boundary':'appended-tail'} recovery ${deferred?'after deferred presentation':'immediately'}`,async t=>{
   assert.deepEqual(await closedMenuContinuation(t,{asset,duplicate,deferred}),[[duplicate?'controls':'news',duplicate?'end':'start','instant']]);
  });
 }
 for(const options of [{before:'input'},{before:'select'},{during:'input'},{before:'body',during:'menu'},{during:'open-menu'},{during:'visible-navigation'},{during:'dialog'}]){
  test(`${asset}: continuation preserves external interaction ${JSON.stringify(options)}`,async t=>{
   assert.deepEqual(await closedMenuContinuation(t,{asset,deferred:true,...options}),[]);
  });
 }
}
