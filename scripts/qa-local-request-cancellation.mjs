import assert from 'node:assert/strict';

/** Bounded loopback transport. It never contacts a location, weather or publisher service. */
export async function localCancellationFixture(){
 const [{findCity},{currentLocalSnapshot}]=await Promise.all([
  import('../source/.build/src/local/cities.js'),import('../source/.build/src/local/contracts.js'),
 ]);
 const cities=[findCity('683506'),findCity('2643743')];
 assert.ok(cities.every(Boolean),'both controlled cities exist in the actual catalog');
 let active=false,serial=0,lastStamp=0;
 const pending=new Map(),records=[];
 function snapshot(city,request){
  const now=Date.now(),checkedAt=new Date(lastStamp=Math.max(now,lastStamp+1)).toISOString(),hour=Math.floor(now/3600000)*3600000;
  const sourceUrl='https://api.met.no/weatherapi/locationforecast/2.0/compact?lat='+city.lat.toFixed(4)+'&lon='+city.lon.toFixed(4);
  const card={id:'weather:'+city.id,kind:'forecast',title:'Controlled local request '+request,
   text:'Hourly forecast temperatures -4.8–-3.8 °C. Total precipitation 0.8 mm over the six hourly periods. Highest hourly wind-speed forecast 12.6 km/h (not gusts).',
   publisher:'MET Norway',sourceUrl,sourceUpdatedAt:new Date(now-60000).toISOString(),checkedAt,
   validFrom:new Date(hour).toISOString(),validTo:new Date(hour+6*3600000).toISOString(),
   facts:['Controlled request '+request+'; no live weather check.'],boundary:'Synthetic city-centre forecast for transport cancellation QA.'};
  const value={version:'dlkt-local-1',city,checkedAt,state:'partial',weatherState:'ready',transportState:'not-covered',cards:[card]};
  assert.equal(currentLocalSnapshot(value,city,now),true,'controlled reply passes the actual identity/source/freshness validator');
  return value;
 }
 const stop=()=>{active=false;for(const {res}of pending.values())res.destroy();pending.clear();};
 return {
  cities,
  get records(){return records.map(({res,...record})=>({...record}));},
  start(){stop();records.splice(0);serial=0;active=true;},
  stop,
  handle(req,res,url){
   if(!active||req.method!=='GET')return false;
   if(url.pathname==='/api/places'&&url.searchParams.has('q')){
    const q=(url.searchParams.get('q')??'').toLowerCase();
    const found=cities.filter(city=>city.name.toLowerCase().includes(q));
    res.setHeader('Content-Type','application/json; charset=utf-8');res.writeHead(200).end(JSON.stringify({cities:found,cityAliases:[]}));return true;
   }
   if(url.pathname!=='/api/local')return false;
   assert.ok(records.length<18,'all local attempts count toward the finite native QA limit');
   const city=cities.find(city=>city.id===url.searchParams.get('city'));
   const record={id:++serial,cityId:city?.id??null,responseSent:false,closedBeforeResponse:false,status:null,checkedAt:null};
   records.push(record);pending.set(record.id,{res,record,city});
   res.once('close',()=>{if(!record.responseSent){record.closedBeforeResponse=true;pending.delete(record.id);}});
   return true;
  },
  respond(id,{status=200,cityId=null}={}){
   const item=pending.get(id);assert.ok(item,'the controlled local response is still pending');
   const city=cityId===null?item.city:cities.find(value=>value.id===cityId);
   assert.ok(city,'controlled response has a registered city');
   const value=status===200?snapshot(city,id):{error:'CONTROLLED_LOCAL_UNAVAILABLE'};
   item.record.responseSent=true;item.record.status=status;item.record.checkedAt=value.checkedAt??null;
   item.res.setHeader('Content-Type','application/json; charset=utf-8');item.res.writeHead(status).end(JSON.stringify(value));pending.delete(id);
   return {id,status,cityId:city.id,checkedAt:value.checkedAt??null};
  },
 };
}

function browserInstrumentation(){
 const qa=window.__dlktLocalCancelQa={requests:[],snapshots:[],cities:[],settled:0,ignoreNextAbort:false};
 document.addEventListener('dlkt:location-settled',()=>{qa.settled++;});
 document.addEventListener('dlkt:city-selected',event=>qa.cities.push(event.detail.city.id));
 document.addEventListener('dlkt:local-snapshot',event=>qa.snapshots.push({
  cityId:event.detail.city.id,snapshotCityId:event.detail.snapshot?.city.id??null,
  checkedAt:event.detail.snapshot?.checkedAt??null,ids:event.detail.snapshot?.cards.map(card=>card.id)??[],
 }));
 const nativeFetch=window.fetch.bind(window);
 window.fetch=(input,init={})=>{
  const url=new URL(typeof input==='string'?input:input.url,location.href);
  if(url.origin!==location.origin||url.pathname!=='/api/local')return nativeFetch(input,init);
  const record={id:qa.requests.length+1,cityId:url.searchParams.get('city'),hasSignal:Boolean(init.signal),
   ignoredAbort:qa.ignoreNextAbort,aborted:init.signal?.aborted??false,status:null,bodyRead:false,rejected:null};
  qa.ignoreNextAbort=false;qa.requests.push(record);
  init.signal?.addEventListener('abort',()=>{record.aborted=true;},{once:true});
  // Only the explicit noncooperative cases suppress abort in test transport, not in product code.
  const options=record.ignoredAbort?{...init,signal:undefined,cache:'no-store'}:init;
  return nativeFetch(input,options).then(response=>{
   record.status=response.status;
   const read=response.text.bind(response);
   response.text=()=>read().then(value=>{record.bodyRead=true;return value;});
   return response;
  },error=>{record.rejected=error.name;throw error;});
 };
}

export async function verifyLocalRequestCancellation({transport,openIsolated,origin,fixture,evaluate,loaded,focusSelector,keyboard,pause}){
 const observations=[],country=fixture.countryHint;
 await fixture.observedBrowse.activate();country.configure('RO');transport.start();
 const isolated=await openIsolated(),call=isolated.call;
 const inspect=()=>evaluate(call,'(()=>{const qa=window.__dlktLocalCancelQa;return {locale:document.documentElement.lang,settled:qa.settled,requests:qa.requests,snapshots:qa.snapshots,cities:qa.cities,refreshDisabled:document.querySelector("#refresh-local").disabled,followDisabled:document.querySelector("#follow-place").disabled,status:document.querySelector("#local-status").textContent,city:document.querySelector("#glance-city-label").textContent,cards:[...document.querySelectorAll("#local-cards article")].map(node=>node.textContent)};})()');
 async function waitFor(test,label){let state;for(let i=0;i<100;i++){state=await inspect();if(test(state))return state;await pause(50);}throw Error('DLKT_LOCAL_CANCEL_TIMEOUT_'+label+'_'+JSON.stringify({state,transport:transport.records}));}
 const barrier=()=>evaluate(call,'new Promise(resolve=>setTimeout(()=>resolve(true),0))');
 async function choose(city,{ignoreAbort=false}={}){
  const before=transport.records.length;
  if(ignoreAbort)assert.equal(await evaluate(call,'(()=>{window.__dlktLocalCancelQa.ignoreNextAbort=true;return true;})()'),true);
  await focusSelector(call,'#glance-city');await keyboard(call,'Enter');
  assert.equal(await evaluate(call,'document.querySelector("#place-dialog").open'),true);
  await focusSelector(call,'#place-query');
  assert.equal(await evaluate(call,'(()=>{document.querySelector("#place-query").select();return true;})()'),true);
  await call('Input.insertText',{text:city.name});
  const selector='#place-results button[data-city-id="'+city.id+'"]';
  for(let i=0;i<60;i++){
   if(await evaluate(call,'Boolean(document.querySelector('+JSON.stringify(selector)+'))'))break;
   if(i===59)throw Error('DLKT_LOCAL_CANCEL_CITY_RESULT_MISSING');
   await pause(50);
  }
  await focusSelector(call,selector);await keyboard(call,'Enter');
  const state=await waitFor(state=>transport.records.length===before+1&&state.requests.length===before+1&&state.refreshDisabled,'new-local-request');
  const record=transport.records.at(-1);assert.equal(record.cityId,city.id);assert.equal(state.locale,'ro');
  assert.equal(state.requests.at(-1).hasSignal,true,'the actual local fetch receives a cancellation signal');
  return record.id;
 }
 async function accepted(reply,before){
  const state=await waitFor(state=>state.snapshots.length===before+1&&state.snapshots.at(-1)?.checkedAt===reply.checkedAt&&!state.refreshDisabled,'accepted-local-response');
  assert.equal(state.snapshots.at(-1).cityId,reply.cityId);assert.equal(state.snapshots.at(-1).snapshotCityId,reply.cityId);
  assert.deepEqual(state.snapshots.at(-1).ids,['weather:'+reply.cityId]);assert.equal(state.cards.length,1);assert.equal(state.locale,'ro');
  return state;
 }
 async function drained(id){
  await waitFor(state=>{const request=state.requests.find(request=>request.id===id);return Boolean(request)&&request.status!==null&&(request.status!==200||request.bodyRead);},'retired-response-consumed');
  assert.equal(await barrier(),true);return inspect();
 }
 try{
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true,scale:1});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:'('+browserInstrumentation.toString()+')();'});
  await call('Page.navigate',{url:origin+'/?lang=ro'});await loaded(call);
  const initial=await waitFor(state=>state.settled===1,'country-only-startup');
  assert.equal(initial.requests.length,0);assert.equal(transport.records.length,0);
  observations.push({case:'no-city-no-local-request',requests:0,locale:initial.locale});
  const [a,b]=transport.cities;
  const old=await choose(a),current=await choose(b);
  await waitFor(state=>state.requests.find(request=>request.id===old)?.aborted&&transport.records.find(record=>record.id===old)?.closedBeforeResponse,'native-connection-aborted');
  const native=await accepted(transport.respond(current),initial.snapshots.length);
  assert.equal(native.city,b.name);
  observations.push({case:'city-change-closes-native-fetch',old,current,closedBeforeResponse:true,accepted:native.snapshots.at(-1)});

  let before=(await inspect()).snapshots.length;
  const oldSuccess=await choose(a,{ignoreAbort:true}),newSuccess=await choose(b);
  assert.equal((await inspect()).requests.find(request=>request.id===oldSuccess).aborted,true);
  transport.respond(oldSuccess);
  const pending=await drained(oldSuccess);
  assert.equal(pending.snapshots.length,before);assert.equal(pending.refreshDisabled,true);assert.equal(pending.followDisabled,true);assert.equal(pending.cards.length,0);
  const later=await accepted(transport.respond(newSuccess),before);
  observations.push({case:'ignored-abort-old-success-before-current',old:oldSuccess,current:newSuccess,accepted:later.snapshots.at(-1)});

  before=(await inspect()).snapshots.length;
  const oldFailure=await choose(a,{ignoreAbort:true}),newAfterFailure=await choose(b);
  const stable=await accepted(transport.respond(newAfterFailure),before);
  transport.respond(oldFailure,{status:503});
  const afterFailure=await drained(oldFailure);
  assert.deepEqual(afterFailure.snapshots,stable.snapshots);assert.deepEqual(afterFailure.cards,stable.cards);
  assert.equal(afterFailure.status,stable.status);assert.equal(afterFailure.refreshDisabled,false);assert.equal(afterFailure.city,b.name);
  observations.push({case:'ignored-abort-old-failure-after-current',old:oldFailure,current:newAfterFailure,accepted:afterFailure.snapshots.at(-1)});

  before=(await inspect()).snapshots.length;
  const sameOld=await choose(b,{ignoreAbort:true}),sameCurrent=await choose(b);
  assert.equal((await inspect()).requests.find(request=>request.id===sameOld).aborted,true);
  const sameAccepted=await accepted(transport.respond(sameCurrent),before);
  transport.respond(sameOld);
  const sameAfter=await drained(sameOld);
  assert.deepEqual(sameAfter.snapshots,sameAccepted.snapshots);assert.deepEqual(sameAfter.cards,sameAccepted.cards);
  assert.equal(sameAfter.refreshDisabled,false);
  observations.push({case:'same-city-late-success-is-ignored',old:sameOld,current:sameCurrent,accepted:sameAfter.snapshots.at(-1)});

  before=(await inspect()).snapshots.length;
  const wrong=await choose(a);transport.respond(wrong,{cityId:b.id});
  const rejected=await waitFor(state=>state.snapshots.length===before+1&&state.snapshots.at(-1)?.snapshotCityId===null&&!state.refreshDisabled,'wrong-city-rejected');
  assert.equal(rejected.snapshots.at(-1).cityId,a.id);assert.equal(rejected.cards.length,0);assert.equal(rejected.followDisabled,true);
  assert.ok(rejected.status.includes('could not be verified'));assert.equal(rejected.locale,'ro');
  observations.push({case:'wrong-city-current-response-rejected',request:wrong,snapshot:rejected.snapshots.at(-1)});

  before=rejected.snapshots.length;
  const failed=await choose(a);transport.respond(failed,{status:503});
  const unavailable=await waitFor(state=>state.snapshots.length===before+1&&state.snapshots.at(-1)?.snapshotCityId===null&&!state.refreshDisabled,'current-failure-visible');
  assert.equal(unavailable.cards.length,0);assert.equal(unavailable.followDisabled,true);
  assert.ok(unavailable.status.includes('does not mean there are no problems'));assert.equal(unavailable.locale,'ro');
  observations.push({case:'current-http-failure-remains-unavailable',request:failed,snapshot:unavailable.snapshots.at(-1)});
  assert.equal(transport.records.length,10,'the native scenario has exactly ten local attempts');
  return {status:'LOCAL_REQUEST_CANCELLATION_BROWSER_PASS',viewport:390,observations,requests:transport.records,
   scope:'Actual compiled public reader, real city dialog and loopback HTTP. Three explicit noncooperative cases suppress transport abort to exercise stale-settlement guards; no external location or forecast is verified.'};
 }finally{transport.stop();country.reset();await isolated.close();}
}
