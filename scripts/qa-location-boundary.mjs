import assert from 'node:assert/strict';

/** Controlled positions and loopback requests only; no device or external geolocation service. */
export async function locationBoundaryFixture(){
 const {findCity}=await import('../source/.build/src/local/cities.js');
 const cities=[findCity('683506'),findCity('2643743')];
 assert.ok(cities.every(Boolean));
 const pending=new Map(),records=[],searches=[];
 let active=false,serial=0,localRequests=0;
 const stop=()=>{active=false;for(const {res}of pending.values())res.destroy();pending.clear();};
 const json=(res,status,value)=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.writeHead(status).end(JSON.stringify(value));};
 return {
  cities,
  get records(){return records.map(record=>({...record,body:record.body?{...record.body}:null}));},
  get searches(){return searches.slice();},
  get localRequests(){return localRequests;},
  start(){stop();records.splice(0);searches.splice(0);serial=0;localRequests=0;active=true;},
  stop,
  handle(req,res,url){
   if(!active)return false;
   if(req.method==='GET'&&url.pathname==='/api/places'&&url.searchParams.has('q')){
    assert.ok(searches.length<12,'bounded manual searches');
    const q=url.searchParams.get('q')??'';searches.push(q);
    json(res,200,{cities:cities.filter(city=>city.name.toLowerCase().includes(q.toLowerCase())),cityAliases:[]});return true;
   }
   if(req.method==='GET'&&url.pathname==='/api/local'){
    assert.ok(++localRequests<=4,'bounded local fail-closed fixture');
    json(res,503,{error:'CONTROLLED_LOCAL_UNAVAILABLE'});return true;
   }
   if(req.method!=='POST'||url.pathname!=='/api/places')return false;
   assert.equal(url.search,'','coordinates never enter the URL');
   assert.equal(req.headers['x-dlkt-info-request'],'local-place-1');
   assert.ok(records.length<10,'bounded coordinate attempts including failures');
   const record={id:++serial,body:null,responseSent:false,closedBeforeResponse:false,status:null};
   records.push(record);pending.set(record.id,{res,record});
   res.once('close',()=>{if(!record.responseSent){record.closedBeforeResponse=true;pending.delete(record.id);}});
   let body='';
   req.on('data',part=>{body+=part;assert.ok(body.length<=512,'actual coordinate body remains bounded');});
   req.on('end',()=>{record.body=JSON.parse(body);assert.deepEqual(Object.keys(record.body).sort(),['accuracy','lat','lon','timestamp']);});
   return true;
  },
  respond(id,{status=200,cityId=cities[0].id}={}){
   const item=pending.get(id);assert.ok(item,'controlled coordinate response is pending');
   const city=cities.find(city=>city.id===cityId);assert.ok(city);
   item.record.responseSent=true;item.record.status=status;
   json(item.res,status,status===200?{nearby:[{city,distanceKm:1}],estimated:true,scope:'Controlled nearby city centre; no device accuracy claim.'}:{error:'CONTROLLED_PLACES_UNAVAILABLE'});
   pending.delete(id);
  },
 };
}

function browserInstrumentation(){
 const qa=window.__dlktLocationBoundaryQa={positions:[],requests:[],settled:0,cities:[],ignoreNextAbort:false,preciseWrites:[],uninspectableWrites:[]};
 const observeWrite=(kind,value)=>{let text;try{text=typeof value==='string'?value:JSON.stringify(value);}catch{qa.uninspectableWrites.push(kind);return;}if(text?.includes('44.4349')||text?.includes('26.1049'))qa.preciseWrites.push(kind);};
 const store=Storage.prototype.setItem;
 Storage.prototype.setItem=function(key,value){observeWrite('web-storage',[key,value]);return store.call(this,key,value);};
 for(const name of ['add','put']){const write=IDBObjectStore.prototype[name];IDBObjectStore.prototype[name]=function(...args){observeWrite('indexeddb-'+name,args);return write.apply(this,args);};}
 const pending=new Map();
 document.addEventListener('dlkt:location-settled',()=>{qa.settled++;});
 document.addEventListener('dlkt:city-selected',event=>qa.cities.push(event.detail.city.id));
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
  getCurrentPosition(success,error,options){
   if(qa.positions.length>=12)throw Error('CONTROLLED_POSITION_LIMIT');
   const id=qa.positions.length+1;qa.positions.push({id,options});pending.set(id,{success,error});
  },
 }});
 qa.deliver=(id,coords)=>{
  const callback=pending.get(id);if(!callback)throw Error('CONTROLLED_POSITION_MISSING');
  pending.delete(id);callback.success({coords:{latitude:coords.lat,longitude:coords.lon,accuracy:coords.accuracy},timestamp:Date.now()});return true;
 };
 qa.deny=id=>{
  const callback=pending.get(id);if(!callback)throw Error('CONTROLLED_POSITION_MISSING');
  pending.delete(id);callback.error({code:1,message:'Controlled permission denial'});return true;
 };
 const nativeFetch=window.fetch.bind(window);
 window.fetch=(input,init={})=>{
  const url=new URL(typeof input==='string'?input:input.url,location.href);
  if(url.origin!==location.origin||url.pathname!=='/api/places'||init.method!=='POST')return nativeFetch(input,init);
  const record={id:qa.requests.length+1,hasSignal:Boolean(init.signal),aborted:init.signal?.aborted??false,
   ignoredAbort:qa.ignoreNextAbort,status:null,bodyRead:false,rejected:null};
  qa.ignoreNextAbort=false;qa.requests.push(record);
  init.signal?.addEventListener('abort',()=>{record.aborted=true;},{once:true});
  const options=record.ignoredAbort?{...init,signal:undefined,cache:'no-store'}:init;
  return nativeFetch(input,options).then(response=>{
   record.status=response.status;const read=response.text.bind(response);
   response.text=()=>read().then(value=>{record.bodyRead=true;return value;});return response;
  },error=>{record.rejected=error.name;throw error;});
 };
}

export async function verifyLocationBoundary({transport,openIsolated,origin,fixture,evaluate,loaded,focusSelector,keyboard,pause}){
 const country=fixture.countryHint,observations=[];
 await fixture.observedBrowse.activate();country.configure('RO');transport.start();
 const isolated=await openIsolated(),call=isolated.call;
 const inspect=()=>evaluate(call,'(()=>{const q=window.__dlktLocationBoundaryQa;return {positions:q.positions,requests:q.requests,settled:q.settled,cities:q.cities,preciseWrites:q.preciseWrites,uninspectableWrites:q.uninspectableWrites,locale:document.documentElement.lang,open:document.querySelector("#place-dialog").open,message:document.querySelector("#place-message").textContent,results:[...document.querySelectorAll("#place-results button")].map(b=>b.dataset.cityId),city:document.querySelector("#glance-city-label").textContent};})()');
 const view=state=>({locale:state.locale,open:state.open,message:state.message,results:state.results,city:state.city,cities:state.cities});
 const barrier=()=>evaluate(call,'new Promise(resolve=>setTimeout(()=>resolve(true),0))');
 async function waitFor(test,label){let state;for(let i=0;i<100;i++){state=await inspect();if(test(state))return state;await pause(50);}throw Error('DLKT_LOCATION_BOUNDARY_TIMEOUT_'+label+'_'+JSON.stringify({state,requests:transport.records}));}
 async function open(){
  if((await inspect()).open)return;
  await focusSelector(call,'#glance-city');await keyboard(call,'Enter');
  assert.equal((await inspect()).open,true);
 }
 async function locate({ignoreAbort=false}={}){
  await open();const before=(await inspect()).positions.length;
  if(ignoreAbort)assert.equal(await evaluate(call,'(()=>{window.__dlktLocationBoundaryQa.ignoreNextAbort=true;return true;})()'),true);
  await focusSelector(call,'#locate-place');await keyboard(call,'Enter');
  const state=await waitFor(state=>state.positions.length===before+1,'device-request');
  assert.deepEqual(state.positions.at(-1).options,{maximumAge:0,timeout:10000,enableHighAccuracy:false});
  assert.equal(state.locale,'ro');return state.positions.at(-1).id;
 }
 async function deliver(id,accuracy=42){
  return evaluate(call,'window.__dlktLocationBoundaryQa.deliver('+id+','+JSON.stringify({lat:44.4349,lon:26.1049,accuracy})+')');
 }
 async function post(id){
  const before=transport.records.length;assert.equal(await deliver(id),true);
  const state=await waitFor(state=>transport.records.length===before+1&&transport.records.at(-1)?.body!==null&&state.requests.length===before+1,'coordinate-post');
  const record=transport.records.at(-1);
  assert.equal(state.requests.at(-1).hasSignal,true);
  assert.deepEqual(Object.keys(record.body).sort(),['accuracy','lat','lon','timestamp']);
  assert.equal(record.body.lat,44.43);assert.equal(record.body.lon,26.10);assert.equal(record.body.accuracy,1140);
  assert.equal(Number.isFinite(record.body.timestamp),true);
  return record.id;
 }
 async function manual(city){
  await open();await focusSelector(call,'#place-query');
  assert.equal(await evaluate(call,'(()=>{document.querySelector("#place-query").select();return true;})()'),true);
  await call('Input.insertText',{text:city.name});
  return waitFor(state=>state.results.length===1&&state.results[0]===city.id,'manual-results');
 }
 async function drain(id){
  await waitFor(state=>{const r=state.requests.find(r=>r.id===id);return Boolean(r)&&r.status!==null&&(r.status!==200||r.bodyRead);},'retired-post-consumed');
  assert.equal(await barrier(),true);return inspect();
 }
 async function close(){
  await focusSelector(call,'#close-place');await keyboard(call,'Enter');
  await waitFor(state=>!state.open,'dialog-close');
 }
 try{
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true,scale:1});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'('+browserInstrumentation.toString()+')();'});
  await call('Page.navigate',{url:origin+'/?lang=ro'});await loaded(call);
  await waitFor(state=>state.settled===1,'country-only-startup');
  const [a,b]=transport.cities;
  const denied=await locate();
  assert.equal(await evaluate(call,'window.__dlktLocationBoundaryQa.deny('+denied+')'),true);
  assert.equal((await inspect()).message,'Accesul la locație a fost refuzat. Caută orașul manual.');
  await manual(b);assert.equal(transport.records.length,0);
  observations.push({case:'permission-denial-keeps-manual-city-search',locale:'ro',candidate:b.id,coordinateRequests:0});

  const imprecise=await locate();assert.equal(await deliver(imprecise,4990),true);assert.equal(await barrier(),true);
  const rejected=await inspect();assert.equal(rejected.message,'Poziția este veche sau prea imprecisă. Alege orașul manual.');assert.equal(rejected.requests.length,0);assert.equal(transport.records.length,0);
  observations.push({case:'rounding-crosses-5000m-limit-without-post',inputAccuracy:4990,coordinateRequests:0});

  const native=await post(await locate());await manual(a);
  await waitFor(state=>state.requests.find(r=>r.id===native)?.aborted&&transport.records.find(r=>r.id===native)?.closedBeforeResponse,'native-post-aborted');
  observations.push({case:'manual-search-closes-native-coordinate-post',request:native,body:transport.records.find(r=>r.id===native).body,closedBeforeResponse:true});

  const oldFailure=await post(await locate({ignoreAbort:true}));const stable=await manual(b);
  assert.equal((await inspect()).requests.find(r=>r.id===oldFailure).aborted,true);
  transport.respond(oldFailure,{status:503});const afterFailure=await drain(oldFailure);
  assert.deepEqual(view(afterFailure),view(stable));
  observations.push({case:'late-coordinate-failure-cannot-replace-manual-results',request:oldFailure,candidate:b.id});

  const oldSuccess=await post(await locate({ignoreAbort:true})),current=await post(await locate());
  assert.equal((await inspect()).requests.find(r=>r.id===oldSuccess).aborted,true);
  const pending=await inspect();transport.respond(oldSuccess,{cityId:b.id});
  assert.deepEqual(view(await drain(oldSuccess)),view(pending));
  transport.respond(current,{cityId:a.id});
  const accepted=await waitFor(state=>state.results.length===1&&state.results[0]===a.id,'current-nearby-results');
  assert.equal(accepted.message,'Alege un oraș din apropiere. Distanța nu îți stabilește adresa.');
  observations.push({case:'late-success-cannot-replace-new-location',old:oldSuccess,current,accepted:a.id});

  const external=await post(await locate({ignoreAbort:true}));
  assert.equal(await evaluate(call,'(()=>{document.dispatchEvent(new CustomEvent("dlkt:city-request",{detail:'+JSON.stringify(b)+'}));return true;})()'),true);
  const selected=await waitFor(state=>state.city===b.name&&state.requests.find(r=>r.id===external)?.aborted,'explicit-city-supersedes-coordinate-post');
  transport.respond(external,{status:503});assert.deepEqual(view(await drain(external)),view(selected));
  observations.push({case:'explicit-city-request-invalidates-coordinate-callback',request:external,selected:b.id});

  const closing=await post(await locate());await close();
  await waitFor(state=>state.requests.find(r=>r.id===closing)?.aborted&&transport.records.find(r=>r.id===closing)?.closedBeforeResponse,'closed-dialog-aborts-post');
  observations.push({case:'dialog-close-cancels-native-post',request:closing,closedBeforeResponse:true});

  const lateDevice=await locate();await close();const beforeLate=await inspect();
  assert.equal(await deliver(lateDevice),true);assert.equal(await barrier(),true);
  const afterLate=await inspect();assert.deepEqual(view(afterLate),view(beforeLate));assert.equal(afterLate.requests.length,6);
  observations.push({case:'late-device-position-after-close-does-not-send',position:lateDevice,coordinateRequests:6});

  await open();const searchCount=transport.searches.length;
  assert.equal(await evaluate(call,'(()=>{const input=document.querySelector("#place-query");input.value="London";input.dispatchEvent(new Event("input",{bubbles:true}));document.querySelector("#place-dialog").close();return true;})()'),true);
  await pause(180);assert.equal(await barrier(),true);
  assert.equal(transport.searches.length,searchCount,'closing synchronously invalidates the queued 100ms search');
  assert.equal((await inspect()).open,false);assert.equal((await inspect()).locale,'ro');
  observations.push({case:'dialog-close-cancels-queued-search',newSearchRequests:0});

  const final=await inspect();assert.equal(transport.records.length,6);assert.equal(final.positions.length,9);
  assert.deepEqual(final.preciseWrites,[],'no exact synthetic coordinate enters observed persistence writes');assert.deepEqual(final.uninspectableWrites,[],'all observed persistence writes were inspectable');
  return {status:'LOCATION_BOUNDARY_BROWSER_PASS',viewport:390,observations,requests:transport.records,manualSearches:transport.searches.length,positions:9,persistence:{status:'NO_SYNTHETIC_PRECISE_COORDINATE_WRITE',observed:['Storage.setItem','IDBObjectStore.add','IDBObjectStore.put'],matchingWrites:0,uninspectableWrites:0},
   scope:'Actual compiled public reader and city dialog with explicitly synthetic device callbacks and loopback HTTP. No device precision, real visitor IP accuracy, external coverage or translation quality is established.'};
 }finally{transport.stop();country.reset();await isolated.close();}
}
