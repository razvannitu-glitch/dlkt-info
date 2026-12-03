import test from 'node:test';
import assert from 'node:assert/strict';
import {setupLocal} from '../.build/src/local/browser.js';
import {findCity} from '../.build/src/local/cities.js';
import {weatherCard} from '../.build/src/local/weather.js';
import {currentLocalSnapshot} from '../.build/src/local/contracts.js';
import {getLocale} from '../.build/src/i18n/browser.js';

const now=Date.parse('2026-12-03T10:00:00.000Z'),checkedAt=new Date(now).toISOString();
const bucharest=findCity('683506'),tokyo=findCity('1850147');
assert.ok(bucharest&&tokyo);
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});return{promise,resolve,reject};};

function snapshot(city,temperature=4){
 const forecast={type:'Feature',geometry:{type:'Point',coordinates:[city.lon,city.lat,80]},properties:{
  meta:{updated_at:new Date(now-3600000).toISOString(),units:{air_temperature:'celsius',wind_speed:'m/s',precipitation_amount:'mm'}},
  timeseries:Array.from({length:8},(_,index)=>({time:new Date(now+(index+1)*3600000).toISOString(),
   data:{instant:{details:{air_temperature:temperature+index,wind_speed:2}},next_1_hours:{details:{precipitation_amount:0}}}})),
 }};
 const value={version:'dlkt-local-1',city,checkedAt,state:'ready',weatherState:'ready',transportState:'not-covered',
  cards:[weatherCard(forecast,city,checkedAt,now)]};
 assert.equal(currentLocalSnapshot(value,city,now),true,'test input uses the real local snapshot contract');
 return value;
}

// Minimal DOM boundary, following the existing local-presentation test fixture.
// setupLocal, its transport, validation, event handlers and renderers are the
// actual compiled implementation. No load or cancellation helper is copied.
class TextFixture{
 constructor(value){this.textContent=String(value);this.parentElement=null;}
 remove(){if(this.parentElement){const children=this.parentElement.children;children.splice(children.indexOf(this),1);this.parentElement=null;}}
}
class ElementFixture extends EventTarget{
 constructor(tag){
  super();this.tagName=tag.toUpperCase();this.children=[];this.parentElement=null;this.dataset={};this.attributes={};
  this.className='';this.hidden=false;this.disabled=false;this.open=false;this.value='';this.complete=false;this.naturalWidth=960;
  this.style={setProperty:()=>{}};this.classList={contains:name=>this.className.split(/\s+/).includes(name),
   add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ');}};
 }
 get textContent(){return this.children.map(child=>child.textContent).join('');}
 set textContent(value){this.replaceChildren();if(value)this.append(new TextFixture(value));}
 append(...nodes){for(const value of nodes){const node=typeof value==='string'?new TextFixture(value):value;node.remove();node.parentElement=this;this.children.push(node);}}
 replaceChildren(...nodes){for(const child of this.children)child.parentElement=null;this.children=[];this.append(...nodes);}
 remove(){if(this.parentElement){const children=this.parentElement.children;children.splice(children.indexOf(this),1);this.parentElement=null;}}
 setAttribute(name,value){this.attributes[name]=String(value);}
 getAttribute(name){return this.attributes[name]??null;}
 matches(selector){if(selector.startsWith('.'))return this.classList.contains(selector.slice(1));return this.tagName.toLowerCase()===selector;}
 querySelectorAll(selector){const matches=[];for(const child of this.children){if(!(child instanceof ElementFixture))continue;if(child.matches(selector))matches.push(child);matches.push(...child.querySelectorAll(selector));}return matches;}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
 closest(selector){for(let element=this;element;element=element.parentElement)if(element.matches(selector))return element;return null;}
 focus(){}
 showModal(){this.open=true;}
 close(){this.open=false;this.dispatchEvent(new Event('close'));}
}

async function harness(t){
 const previous=new Map(),timers=new Set(),requests=[],unexpected=[],events=[],selections=[];
 const install=(key,value)=>{previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,value});};
 const elements=new Map(),get=id=>{if(!elements.has(id)){const element=new ElementFixture(id==='place-dialog'?'dialog':'div');element.id=id;elements.set(id,element);}return elements.get(id);};
 const document=new EventTarget();document.body=new ElementFixture('body');document.body.dataset.entryView='local';
 document.documentElement=new ElementFixture('html');document.documentElement.lang='ro';document.visibilityState='visible';
 document.createElement=tag=>new ElementFixture(tag);document.createElementNS=(_namespace,tag)=>new ElementFixture(tag);
 document.createTextNode=value=>new TextFixture(value);document.getElementById=id=>id==='glance-locate'?null:get(id);
 document.querySelectorAll=selector=>document.body.querySelectorAll(selector);
 const window=new EventTarget();window.confirm=()=>false;window.location={href:'https://www.dlkt.info/?lang=ro'};
 const realSetTimeout=globalThis.setTimeout;
 install('document',document);install('window',window);install('Element',ElementFixture);
 install('indexedDB',{open:()=>{throw new DOMException('Controlled unavailable storage','SecurityError');}});
 install('matchMedia',()=>({matches:true,addEventListener:()=>{}}));
 install('MutationObserver',class{observe(){}disconnect(){}});
 install('setTimeout',(...args)=>{const timer=realSetTimeout(...args);timer.unref?.();timers.add(timer);return timer;});
 install('fetch',(url,init={})=>{
  const parsed=new URL(url,'https://www.dlkt.info');
  if(parsed.pathname!=='/api/local'){unexpected.push(parsed.pathname);return Promise.reject(Error('UNEXPECTED_TEST_TRANSPORT'));}
  const pending=deferred(),request={url,init,resolve:pending.resolve,reject:pending.reject,aborts:0};requests.push(request);
  assert.ok(init.signal instanceof AbortSignal,'the real JSON transport supplies a bounded signal');
  init.signal.addEventListener('abort',()=>{request.aborts++;},{once:true});
  // Deliberately ignore cancellation, as a response may already be buffered or
  // a transport may be noncooperative. The sequence guard must still protect B.
  return pending.promise;
 });
 t.mock.method(Date,'now',()=>now);
 document.addEventListener('dlkt:local-snapshot',event=>events.push(structuredClone(event.detail)));
 document.addEventListener('dlkt:city-selected',event=>selections.push(structuredClone(event.detail)));
 t.after(()=>{
  for(const timer of timers)clearTimeout(timer);
  for(const [key,descriptor]of previous)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
  assert.deepEqual(unexpected,[],'the controlled local reader never requests another endpoint or provider');
 });
 setupLocal();await settle();
 return{
  get,document,window,requests,events,selections,
  select:city=>document.dispatchEvent(new CustomEvent('dlkt:city-request',{detail:city})),
  refresh:()=>get('refresh-local').dispatchEvent(new Event('click')),
  reply:async(request,value)=>{request.resolve(new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));await settle();},
  fail:async request=>{request.reject(Error('CONTROLLED_NETWORK_FAILURE'));await settle();},
  state:()=>({locale:getLocale(),title:get('local-title').textContent,location:get('choose-place').textContent,
   cards:get('local-cards').textContent,cardIds:get('local-cards').querySelectorAll('article').map(card=>card.dataset.localId),
   status:get('local-status').textContent,context:get('local-city-context').textContent,feedback:get('local-feedback').textContent,
   refreshDisabled:get('refresh-local').disabled,followDisabled:get('follow-place').disabled,
   events:structuredClone(events),selections:structuredClone(selections)}),
 };
}

for(const outcome of ['success','failure'])for(const order of ['before-current','after-current']){
 test('switching cities aborts the old transport and ignores late '+outcome+' '+order,async t=>{
  const h=await harness(t),old=snapshot(bucharest),current=snapshot(tokyo);
  h.select(bucharest);h.select(tokyo);
  assert.equal(h.requests.length,2);
  const [a,b]=h.requests;
  assert.equal(new URL(a.url,'https://www.dlkt.info').searchParams.get('city'),bucharest.id);
  assert.equal(new URL(b.url,'https://www.dlkt.info').searchParams.get('city'),tokyo.id);
  assert.equal(a.init.credentials,'omit');assert.equal(b.init.credentials,'omit');
  assert.equal(a.init.signal.aborted,true);assert.equal(a.aborts,1);assert.equal(b.init.signal.aborted,false);
  const finishOld=()=>outcome==='success'?h.reply(a,old):h.fail(a);
  if(order==='before-current'){
   const pending=h.state();assert.equal(pending.refreshDisabled,true);assert.deepEqual(pending.cardIds,[]);
   await finishOld();assert.deepEqual(h.state(),pending,'old success, failure and finally cannot change the pending current city');
  }
  await h.reply(b,current);
  const accepted=h.state();
  assert.equal(accepted.locale,'ro','a manual city change preserves the selected reading language');assert.equal(accepted.title,'For '+tokyo.name);assert.deepEqual(accepted.cardIds,[current.cards[0].id]);
  assert.equal(accepted.refreshDisabled,false);assert.equal(h.events.length,1);
  assert.deepEqual(h.events[0],{city:tokyo,snapshot:current});
  if(order==='after-current'){await finishOld();assert.deepEqual(h.state(),accepted,'a late old reply cannot clear or replace accepted current data');}
  await settle();assert.equal(h.requests.length,2,'settlement does not schedule another source request');
 });
}

test('an explicit same-city refresh aborts its predecessor and stale finally cannot release the current busy state',async t=>{
 const h=await harness(t),old=snapshot(bucharest,4),current=snapshot(bucharest,24);
 h.select(bucharest);
 // Deliver the actual refresh handler, including when repeated physical clicks
 // are disabled. The handler itself must retain a single current request owner.
 h.refresh();assert.equal(h.requests.length,2);
 const [a,b]=h.requests;assert.equal(a.url,b.url);assert.equal(a.init.signal.aborted,true);assert.equal(a.aborts,1);
 const pending=h.state();await h.reply(a,old);assert.deepEqual(h.state(),pending);assert.equal(h.get('refresh-local').disabled,true);
 await h.reply(b,current);assert.equal(h.get('refresh-local').disabled,false);
 assert.equal(h.events.length,1);assert.deepEqual(h.events[0].snapshot,current);
 assert.ok(h.get('local-cards').textContent.includes(current.cards[0].facts[0]));
 h.refresh();assert.equal(h.requests.length,3);assert.equal(b.init.signal.aborted,false,'completed ownership is cleared without aborting a finished request');
 await h.reply(h.requests[2],current);assert.equal(h.events.length,2);
});

test('refresh and page-resume events without a city issue no local request',async t=>{
 const h=await harness(t);h.refresh();h.document.dispatchEvent(new Event('visibilitychange'));
 const pageshow=new Event('pageshow');Object.defineProperty(pageshow,'persisted',{value:true});h.window.dispatchEvent(pageshow);
 await settle();assert.equal(h.requests.length,0);assert.deepEqual(h.events,[]);assert.deepEqual(h.selections,[]);
});

for(const outcome of ['wrong-city','invalid','network']){
 test('a current '+outcome+' response still clears unverified local cards and reports failure',async t=>{
  const h=await harness(t),current=snapshot(bucharest);
  h.select(bucharest);await h.reply(h.requests[0],current);
  assert.deepEqual(h.state().cardIds,[current.cards[0].id]);h.refresh();
  assert.equal(h.requests.length,2);const active=h.requests[1];
  if(outcome==='network')await h.fail(active);
  else await h.reply(active,outcome==='wrong-city'?snapshot(tokyo):{...current,version:'invalid'});
  assert.deepEqual(h.state().cardIds,[]);assert.equal(h.get('refresh-local').disabled,false);
  assert.equal(h.get('follow-place').disabled,true);assert.match(h.get('local-status').textContent,/could not be verified.*does not mean/u);
  assert.equal(h.events.length,2);assert.deepEqual(h.events[1],{city:bucharest,snapshot:null});
  await settle();assert.equal(h.requests.length,2,'a current failure has no automatic retry');
 });
}
