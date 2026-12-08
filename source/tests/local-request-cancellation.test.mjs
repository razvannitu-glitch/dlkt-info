import test from 'node:test';
import assert from 'node:assert/strict';
import {setupLocal} from '../.build/src/local/browser.js';
import {findCity} from '../.build/src/local/cities.js';
import {weatherCard} from '../.build/src/local/weather.js';
import {currentLocalSnapshot} from '../.build/src/local/contracts.js';
import {getLocale} from '../.build/src/i18n/browser.js';
import {LOCALES,t as translate} from '../.build/src/i18n/locale.js';

const now=Date.parse('2026-12-03T10:00:00.000Z'),checkedAt=new Date(now).toISOString();
const bucharest=findCity('683506'),tokyo=findCity('1850147');
assert.ok(bucharest&&tokyo);
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});return{promise,resolve,reject};};

function snapshot(city,temperature=4){
 const forecast={type:'Feature',geometry:{type:'Point',coordinates:[city.lon,city.lat,80]},properties:{
  meta:{updated_at:new Date(now-3600000).toISOString(),units:{air_temperature:'celsius',wind_speed:'m/s',precipitation_amount:'mm'}},
  timeseries:Array.from({length:8},(_,index)=>({time:new Date(now+index*3600000).toISOString(),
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

async function harness(t,{places=false}={}){
 const previous=new Map(),timers=new Set(),requests=[],connectionHints=[],unexpected=[],events=[],selections=[],positions=[],waiters=new Set();
 const install=(key,value)=>{previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,value});};
 const elements=new Map(),get=id=>{if(!elements.has(id)){const element=new ElementFixture(id==='place-dialog'?'dialog':'div');element.id=id;elements.set(id,element);}return elements.get(id);};
 const document=new EventTarget();document.body=new ElementFixture('body');document.body.dataset.entryView='local';
 document.documentElement=new ElementFixture('html');document.documentElement.lang='ro';document.visibilityState='visible';
 document.createElement=tag=>new ElementFixture(tag);document.createElementNS=(_namespace,tag)=>new ElementFixture(tag);
 document.createTextNode=value=>new TextFixture(value);document.getElementById=id=>id==='glance-locate'?null:get(id);
 document.querySelectorAll=selector=>document.body.querySelectorAll(selector);
 const window=new EventTarget();window.confirm=()=>false;window.location={href:'https://www.dlkt.info/?lang=ro'};
 const realSetTimeout=globalThis.setTimeout;
 const nextRequest=(matches,action)=>new Promise((resolve,reject)=>{
  const waiter={matches,resolve,timer:null};waiters.add(waiter);
  waiter.timer=realSetTimeout(()=>{waiters.delete(waiter);reject(Error('EXPECTED_CONTROLLED_REQUEST_MISSING'));},2000);
  try{action();}catch(error){clearTimeout(waiter.timer);waiters.delete(waiter);reject(error);}
 });
 install('document',document);install('window',window);install('Element',ElementFixture);
 install('indexedDB',{open:()=>{throw new DOMException('Controlled unavailable storage','SecurityError');}});
 install('matchMedia',()=>({matches:true,addEventListener:()=>{}}));
 install('MutationObserver',class{observe(){}disconnect(){}});
 if(places)install('navigator',{language:'en',languages:['en'],geolocation:{getCurrentPosition:(success,failure,options)=>positions.push({success,failure,options})}});
 install('setTimeout',(...args)=>{const timer=realSetTimeout(...args);timer.unref?.();timers.add(timer);return timer;});
 install('fetch',(url,init={})=>{
  const parsed=new URL(url,'https://www.dlkt.info');
  const method=init.method??'GET';
  if(parsed.origin==='https://www.dlkt.info'&&parsed.pathname==='/api/places'&&parsed.search==='?hint=1'&&method==='GET'){
   connectionHints.push(parsed.href);
   assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');
   assert.ok(init.signal instanceof AbortSignal);
   return Promise.resolve(Response.json({countryCode:'RO',estimated:true}));
  }
  const placeRequest=places&&parsed.pathname==='/api/places'&&(method==='POST'&&!parsed.search||method==='GET'&&parsed.searchParams.has('q'));
  if(parsed.pathname!=='/api/local'&&!placeRequest){unexpected.push(parsed.pathname);return Promise.reject(Error('UNEXPECTED_TEST_TRANSPORT'));}
  const pending=deferred(),request={url,init,resolve:pending.resolve,reject:pending.reject,aborts:0};requests.push(request);
  assert.ok(init.signal instanceof AbortSignal,'the real JSON transport supplies a bounded signal');
  init.signal.addEventListener('abort',()=>{request.aborts++;},{once:true});
  for(const waiter of [...waiters])if(waiter.matches(request)){clearTimeout(waiter.timer);waiters.delete(waiter);waiter.resolve(request);}
  // Deliberately ignore cancellation, as a response may already be buffered or
  // a transport may be noncooperative. The sequence guard must still protect B.
  return pending.promise;
 });
 t.mock.method(Date,'now',()=>now);
 document.addEventListener('dlkt:local-snapshot',event=>events.push(structuredClone(event.detail)));
 document.addEventListener('dlkt:city-selected',event=>selections.push(structuredClone(event.detail)));
 t.after(()=>{
  for(const timer of timers)clearTimeout(timer);
  for(const waiter of waiters)clearTimeout(waiter.timer);
  for(const [key,descriptor]of previous)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
  assert.equal(connectionHints.length,1,'each entry resolves its anonymous IP hint once, independently of city selection');
  assert.deepEqual(unexpected,[],'the controlled reader never requests an endpoint outside this test or a provider');
  assert.equal(waiters.size,0,'every awaited controlled request settled within its test');
 });
 setupLocal();await settle();
 return{
  get,document,window,requests,events,selections,positions,
  open:()=>get('choose-place').dispatchEvent(new Event('click')),
  locate:()=>{get('locate-place').dispatchEvent(new Event('click'));return positions.at(-1);},
  queueSearch:value=>{get('place-query').value=value;get('place-query').dispatchEvent(new Event('input'));},
  search:(value,cityQuery=value)=>nextRequest(request=>new URL(request.url,'https://www.dlkt.info').searchParams.get('q')===cityQuery,()=>{get('place-query').value=value;get('place-query').dispatchEvent(new Event('input'));}),
  debounceTurn:()=>new Promise(resolve=>realSetTimeout(resolve,125)),
  select:city=>document.dispatchEvent(new CustomEvent('dlkt:city-request',{detail:city})),
  refresh:()=>get('refresh-local').dispatchEvent(new Event('click')),
  reply:async(request,value)=>{request.resolve(new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));await settle();},
  fail:async request=>{request.reject(Error('CONTROLLED_NETWORK_FAILURE'));await settle();},
  state:()=>({locale:getLocale(),chooserOpen:get('place-dialog').open,message:get('place-message').textContent,
   candidates:get('place-results').querySelectorAll('button').map(button=>button.dataset.cityId),title:get('local-title').textContent,location:get('choose-place').textContent,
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
 assert.ok(h.get('local-cards').textContent.includes(checkedAt+' | 24 °C | Precipitații în următoarea oră · 0 mm | Vânt · 7,2 km/h'));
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


const position=(coords={},timestamp=now)=>({coords:{latitude:44.43234567,longitude:26.10634567,accuracy:75,...coords},timestamp});
const nearby=city=>({nearby:[{city,distanceKm:1}],estimated:true,scope:'Nearby city centres, not proof that you are inside a city.'});

test('choosing a neighborhood binds it to the selected city for this visit only',async t=>{
 const h=await harness(t,{places:true});h.open();
 const request=await h.search('Drumul Taberei','Bucuresti');
 await h.reply(request,{cities:[tokyo,bucharest]});
 assert.deepEqual(h.state().candidates,[bucharest.id]);
 const choice=h.get('place-results').querySelector('button');
 assert.match(choice.textContent,/Drumul Taberei/u);
 assert.deepEqual(h.selections,[]);
 choice.dispatchEvent(new Event('click'));
 assert.deepEqual(h.selections[0],{city:bucharest,restored:false,estimated:false,neighborhood:'Drumul Taberei'});
 h.open();
 const other=await h.search('Tokyo / Shibuya','Tokyo');
 await h.reply(other,{cities:[tokyo]});
 h.get('place-results').querySelector('button').dispatchEvent(new Event('click'));
 assert.equal(h.selections.at(-1).neighborhood,'Shibuya');
 h.open();
 const parent=await h.search('Bucharest / Bucuresti','Bucharest');
 await h.reply(parent,{cities:[bucharest]});
 const sameCity=h.get('place-results').querySelector('button');
 assert.equal(sameCity.textContent,translate('ro','bucharestName')+' · România');
 sameCity.dispatchEvent(new Event('click'));
 assert.deepEqual(h.selections.at(-1),{city:bucharest,restored:false,estimated:false});
 h.select(bucharest);
 assert.equal(h.selections.at(-1).neighborhood,undefined);
});

test('device permission denial leaves manual city search usable and preserves the reading language',async t=>{
 const h=await harness(t,{places:true});h.open();assert.equal(h.positions.length,0);
 const device=h.locate();assert.equal(h.positions.length,1);
 assert.deepEqual(device.options,{maximumAge:0,timeout:10000,enableHighAccuracy:false});
 device.failure({code:1});await settle();assert.match(h.get('place-message').textContent,/Accesul la locație a fost refuzat/u);
 assert.equal(h.requests.length,0);assert.equal(h.get('place-query').disabled,false);
 const search=await h.search('Tokyo');assert.equal(search.init.credentials,'omit');
 await h.reply(search,{cities:[tokyo]});assert.deepEqual(h.state().candidates,[tokyo.id]);
 h.get('place-results').querySelector('button').dispatchEvent(new Event('click'));
 assert.equal(h.requests.length,2);await h.reply(h.requests[1],snapshot(tokyo));
 assert.equal(h.state().locale,'ro');assert.equal(h.state().title,'For '+tokyo.name);
 assert.equal(h.state().chooserOpen,false);assert.equal(h.selections.length,1);assert.equal(h.events.length,1);
 assert.deepEqual(h.events[0],{city:tokyo,snapshot:snapshot(tokyo)});
});

test('invalid or effectively imprecise device positions never send a coordinate POST',async t=>{
 const h=await harness(t,{places:true});h.open();
 const invalid=[position({latitude:44.4349,longitude:26.1049,accuracy:4990}),position({accuracy:-1}),
  position({latitude:91}),position({longitude:181}),position({accuracy:NaN}),position({},now-120001),position({},now+5001)];
 for(const fix of invalid){
  const device=h.locate();device.success(fix);await settle();
  assert.equal(h.requests.length,0);assert.match(h.get('place-message').textContent,/veche sau prea imprecisă/u);
 }
 const device=h.locate();device.success(position({latitude:44,longitude:26,accuracy:4990}));
 assert.equal(h.requests.length,1);const request=h.requests[0],body=JSON.parse(request.init.body);
 assert.deepEqual(body,{lat:44,lon:26,accuracy:4990,timestamp:now});
 assert.equal(request.url,'/api/places');assert.equal(request.init.method,'POST');assert.equal(request.init.credentials,'omit');
 assert.equal(request.init.headers['X-DLKT-Info-Request'],'local-place-1');
 await h.reply(request,nearby(bucharest));assert.deepEqual(h.state().candidates,[bucharest.id]);assert.equal(h.selections.length,0);
});

test('a valid device lookup sends only rounded coordinates and effective uncertainty after explicit action',async t=>{
 const h=await harness(t,{places:true});h.open();assert.equal(h.requests.length,0);assert.equal(h.positions.length,0);
 const device=h.locate();device.success(position());assert.equal(h.requests.length,1);
 const request=h.requests[0],body=JSON.parse(request.init.body);
 assert.deepEqual(Object.keys(body).sort(),['accuracy','lat','lon','timestamp']);
 assert.equal(body.lat,44.43);assert.equal(body.lon,26.11);assert.equal(body.timestamp,now);
 assert.ok(body.accuracy>75&&body.accuracy<=5000);assert.equal(Number.isInteger(body.accuracy),true);
 assert.equal(request.url,'/api/places');assert.equal(request.init.credentials,'omit');
 await h.reply(request,nearby(bucharest));assert.deepEqual(h.state().candidates,[bucharest.id]);
 assert.equal(h.state().locale,'ro');assert.deepEqual(h.selections,[]);
});

for(const outcome of ['success','failure'])for(const order of ['before-current','after-current']){
 test('a superseded coordinate POST ignores late '+outcome+' '+order+' and cannot release the current search owner',async t=>{
  const h=await harness(t,{places:true});h.open();h.locate().success(position());
  const old=h.requests[0],current=await h.search('Tokyo');
  assert.equal(old.init.signal.aborted,true);assert.equal(old.aborts,1);assert.equal(current.init.signal.aborted,false);
  const finishOld=()=>outcome==='success'?h.reply(old,nearby(bucharest)):h.fail(old);
  if(order==='after-current')await h.reply(current,{cities:[tokyo]});
  const retained=h.state();await finishOld();assert.deepEqual(h.state(),retained);
  const newest=await h.search('Bucharest');
  assert.equal(current.init.signal.aborted,order==='before-current','only a still-pending search is owned and aborted');
  assert.equal(newest.init.signal.aborted,false);
  if(order==='before-current'){const pending=h.state();await h.reply(current,{cities:[tokyo]});assert.deepEqual(h.state(),pending);}
  await h.reply(newest,{cities:[bucharest]});assert.deepEqual(h.state().candidates,[bucharest.id]);
  assert.equal(h.state().locale,'ro');assert.deepEqual(h.selections,[]);assert.equal(h.requests.length,3);
 });
}

for(const outcome of ['success','failure'])for(const action of ['close','manual-city','new-location']){
 test('coordinate POST '+outcome+' cannot survive '+action+' supersession',async t=>{
  const h=await harness(t,{places:true});h.open();h.locate().success(position());
  const old=h.requests[0];let device;
  if(action==='close')h.get('place-dialog').close();
  else if(action==='manual-city')h.select(tokyo);
  else device=h.locate();
  assert.equal(old.init.signal.aborted,true);assert.equal(old.aborts,1);
  const retained=h.state();
  if(outcome==='success')await h.reply(old,nearby(bucharest));else await h.fail(old);
  assert.deepEqual(h.state(),retained,'old POST success, catch and finally preserve the newer user action');
  if(action==='manual-city'){
   assert.equal(h.requests.length,2);await h.reply(h.requests[1],snapshot(tokyo));assert.equal(h.state().title,'For '+tokyo.name);
   assert.equal(h.state().chooserOpen,false);assert.equal(h.selections.length,1);
  }else if(action==='new-location'){
   device.success(position());assert.equal(h.requests.length,2);assert.equal(h.requests[1].init.signal.aborted,false);
   await h.reply(h.requests[1],nearby(tokyo));assert.deepEqual(h.state().candidates,[tokyo.id]);assert.deepEqual(h.selections,[]);
  }else{assert.equal(h.requests.length,1);assert.deepEqual(h.state().candidates,[]);assert.deepEqual(h.selections,[]);}
  assert.equal(h.state().locale,'ro');
 });
}

for(const outcome of ['success','failure'])for(const action of ['close','manual-search','manual-city']){
 test('a delayed device '+outcome+' callback is invalidated by '+action,async t=>{
  const h=await harness(t,{places:true});h.open();const old=h.locate();let current;
  if(action==='close')h.get('place-dialog').close();
  else if(action==='manual-search')current=await h.search('Tokyo');
  else h.select(tokyo);
  const retained=h.state(),count=h.requests.length;
  if(outcome==='success')old.success(position());else old.failure({code:1});
  await settle();assert.deepEqual(h.state(),retained);assert.equal(h.requests.length,count);
  assert.equal(h.requests.filter(request=>request.init.method==='POST').length,0);
  if(action==='manual-search'){await h.reply(current,{cities:[tokyo]});assert.deepEqual(h.state().candidates,[tokyo.id]);}
  else if(action==='manual-city')await h.reply(h.requests[0],snapshot(tokyo));
  assert.equal(h.state().locale,'ro');
 });
}

for(const action of ['close','manual-city','new-location']){
 test('pending city-search debounce is cancelled by '+action,async t=>{
  const h=await harness(t,{places:true});h.open();h.queueSearch('Tokyo');
  if(action==='close')h.get('place-dialog').close();
  else if(action==='manual-city')h.select(tokyo);
  else h.locate();
  await h.debounceTurn();
  assert.equal(h.requests.filter(request=>new URL(request.url,'https://www.dlkt.info').pathname==='/api/places').length,0);
  if(action==='manual-city')await h.reply(h.requests[0],snapshot(tokyo));
  else assert.equal(h.requests.length,0);
 });
}


test('the open city chooser keeps search, focusable options and permission state across all reading languages',async t=>{
 const h=await harness(t,{places:true});
 h.open();
 const request=await h.search('Bucuresti');
 await h.reply(request,{cities:[bucharest]});
 const option=h.get('place-results').querySelector('button');
 const placeholders=new Map(),privacy=new Set(),directories=new Set();
 for(const {code} of LOCALES){
  h.window.location.href='https://www.dlkt.info/?lang='+code;
  h.document.dispatchEvent(new CustomEvent('dlkt:language-changed',{detail:{locale:code}}));
  const input=h.get('place-query');
  assert.equal(input.value,'Bucuresti');
  assert.equal(h.get('place-results').querySelector('button'),option);
  assert.equal(option.dataset.cityId,bucharest.id);
  assert.equal(option.textContent,translate(code,'bucharestName')+' · '+new Intl.DisplayNames([code],{type:'region'}).of('RO'));
  assert.equal(h.state().message,translate(code,'chooseCity'));
  assert.ok(h.get('place-results').getAttribute('aria-label'));
  assert.ok(h.get('locate-place').textContent);
  assert.match(h.get('place-privacy').textContent,/DLKT/u);
  assert.match(h.get('place-directory').textContent,/GeoNames/u);
  placeholders.set(code,input.placeholder);
  privacy.add(h.get('place-privacy').textContent);
  directories.add(h.get('place-directory').textContent);
 }
 assert.equal(new Set(placeholders.values()).size,30);
 assert.equal(privacy.size,30);assert.equal(directories.size,30);
 assert.deepEqual(h.selections,[]);assert.equal(h.requests.length,1);
 const locate=h.locate();locate.failure({code:1});
 h.window.location.href='https://www.dlkt.info/?lang=it';
 h.document.dispatchEvent(new CustomEvent('dlkt:language-changed',{detail:{locale:'it'}}));
 assert.match(h.state().message,/Accesso alla posizione negato/u);
 assert.equal(h.positions.length,1);assert.equal(h.requests.length,1);
});
