import assert from 'node:assert/strict';

/** Loopback transport only; never reads an external IP, publisher or location API. */
export function countryHintFixture(city){
 let active=false,code=null,hold=false,pending=null,serial=0;
 const pages=[],hints=[],attempts=[];
 const release=()=>{hold=false;const resolve=pending;pending=null;resolve?.();};
 return {
  get active(){return active;},
  get pages(){return [...pages];},
  get hints(){return [...hints];},
  get attempts(){return [...attempts];},
  configure(countryCode,{pendingHint=false}={}){
   release();active=true;code=countryCode;hold=pendingHint;pages.splice(0);hints.splice(0);attempts.splice(0);
  },
  reset(){release();active=false;code=null;pages.splice(0);hints.splice(0);attempts.splice(0);},
  release,
  async hint(){
   assert.equal(active,true);
   const countryCode=code;
   hints.push({countryCode,held:hold});
   if(hold)await new Promise(resolve=>{pending=resolve;});
   return {city:null,countryCode,estimated:true};
  },
  attempt(url){
   if(!active)return null;
   assert.ok(attempts.length<60,'country-context QA counts failed requests too');
   const attempt={sequence:++serial,query:Object.fromEntries(url.searchParams)};attempts.push(attempt);return attempt;
  },
  record(url,page,attempt){
   if(!active||!attempt||!attempts.includes(attempt))return;
   assert.ok(pages.length<60,'country-context QA has a finite request allowance');
   pages.push({
    sequence:pages.length+1,attempt:attempt.sequence,query:Object.fromEntries(url.searchParams),language:page.language,cityId:page.cityId,countryCode:page.countryCode,
    coverage:page.coverage,selection:page.selection??'browse',day:page.day,
    ids:page.items?.map(item=>item.card.id)??[],
   });
  },
  candidates(url){
   return active&&url.searchParams.get('q')?.toLowerCase().includes('buch')
    ?{cities:[city],cityAliases:[]}:null;
  },
 };
}

export async function verifyCountryContext({openIsolated,origin,fixture,evaluate,loaded,focusSelector,keyboard,pause}){
 const transport=fixture.countryHint,observations=[];
 await fixture.observedBrowse.activate();
 const inspect=call=>evaluate(call,String.raw`(() => {
  const root=document.querySelector('#discovery-cards'),glance=document.querySelector('#today-glance');
  const weather=document.querySelector('#glance-weather-quick');
  return {
   locale:document.documentElement.lang,stored:localStorage.getItem('dlkt-reader-language-v1'),
   locationSettled:window.__dlktCountryQa?.settled??0,countryEvents:window.__dlktCountryQa?.countries??[],
   basis:glance?.dataset.locationBasis,city:document.querySelector('#glance-city-label')?.textContent,
   zone:document.querySelector('#glance-zone')?.textContent,weatherVisible:Boolean(weather&&!weather.hidden&&weather.getClientRects().length),
   busy:root?.getAttribute('aria-busy'),sourceScope:root?.dataset.sourceScope,selection:root?.dataset.newsSelection,
   ids:[...document.querySelectorAll('#discovery-cards article[data-news-stream-key]:not([data-knowledge-id])')].map(node=>node.dataset.cardId),
   localCount:document.querySelectorAll('#home-local-cards article[data-local-id]').length,
  };
 })()`);
 async function wait(call,{countryCode,cityId=null,locale='ro',basis='estimated-country',after=0}){
  let state,last;
  for(let attempt=0;attempt<80;attempt++){
   state=await inspect(call);
   last=transport.pages.at(-1);
   if(last&&last.attempt>after&&last.language===locale&&last.cityId===cityId&&last.countryCode===countryCode
    &&state.locale===locale&&state.basis===basis&&state.busy==='false'
    &&last.ids.length>0&&state.ids.length===last.ids.length&&last.ids.every(id=>state.ids.includes(id)))return {state,page:last};
   await pause(100);
  }
  throw Error('DLKT_COUNTRY_CONTEXT_TIMEOUT_'+JSON.stringify({countryCode,cityId,locale,basis,state,last,pages:transport.pages}));
 }
 async function settleHint(call){
  for(let attempt=0;attempt<80;attempt++){
   if((await inspect(call)).locationSettled===1){
    // Observe after the actual startup promise and every synchronous country/location listener finished.
    assert.equal(await evaluate(call,'new Promise(resolve=>setTimeout(()=>resolve(true),0))'),true);return;
   }
   await pause(50);
  }
  throw Error('DLKT_COUNTRY_HINT_NOT_SETTLED');
 }
 async function chooseLanguage(call,locale){
  await focusSelector(call,'#reader-language');
  assert.equal(await evaluate(call,'(()=>{const picker=document.querySelector("#reader-language");if(!picker)return false;picker.value='+JSON.stringify(locale)+';picker.dispatchEvent(new Event("change",{bubbles:true}));return true;})()'),true);
  await keyboard(call,'Escape');
 }
 async function session(countryCode,work,{pendingHint=false}={}){
  transport.configure(countryCode,{pendingHint});
  const isolated=await openIsolated(),call=isolated.call;
  try{
   await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true,scale:1});
   await call('Page.addScriptToEvaluateOnNewDocument',{source:'window.__dlktCountryQa={settled:0,countries:[]};document.addEventListener("dlkt:country-detected",event=>window.__dlktCountryQa.countries.push(event.detail?.countryCode));document.addEventListener("dlkt:location-settled",()=>window.__dlktCountryQa.settled++);'});
   await call('Page.navigate',{url:origin+'/?lang=ro'});
   await loaded(call);
   return await work(call);
  }finally{transport.release();await isolated.close();}
 }
 try{
  await session('RO',async call=>{
   await settleHint(call);
   const initial=await wait(call,{countryCode:'RO'});
   assert.equal(initial.page.query.country,'RO');assert.equal(initial.page.query.city,undefined);
   assert.equal(initial.page.cityId,null);assert.equal(initial.page.coverage.local,0);
   assert.ok(initial.page.coverage.national>0,'registered Romanian publisher evidence survives a country-only hint');
   assert.equal(initial.state.localCount,0);assert.equal(initial.state.weatherVisible,false);
   assert.equal(initial.state.sourceScope,'all');assert.equal(initial.state.selection,'browse');
   assert.notEqual(initial.state.city,fixture.city.name,'unknown IP city is not replaced with the fixture city');
    assert.notEqual(initial.state.city,'Bucuresti','a country-only hint cannot invent the localized city either');
   assert.ok(initial.state.zone.includes('aproximativ'));
   const beforeEnglish=transport.attempts.at(-1)?.sequence??0;
   await chooseLanguage(call,'en');
   const english=await wait(call,{countryCode:'RO',locale:'en',after:beforeEnglish});
   assert.deepEqual(english.page.ids,initial.page.ids,'language choice preserves source eligibility and the country selection');
   assert.equal(english.state.stored,'en');
   const beforeRomanian=transport.attempts.at(-1)?.sequence??0;
   await chooseLanguage(call,'ro');
   const romanian=await wait(call,{countryCode:'RO',after:beforeRomanian});
   assert.deepEqual(romanian.page.ids,initial.page.ids);assert.equal(romanian.state.stored,'ro');
   const before=await evaluate(call,'performance.timeOrigin'),beforeReload=transport.attempts.at(-1)?.sequence??0;
   await call('Page.reload',{ignoreCache:true});await loaded(call);await settleHint(call);
   const reloaded=await wait(call,{countryCode:'RO',after:beforeReload});
   assert.notEqual(await evaluate(call,'performance.timeOrigin'),before);
   assert.equal(reloaded.state.stored,'ro');assert.equal(reloaded.state.weatherVisible,false);
   observations.push({case:'country-only-and-language-reload',initial,english,reloaded,hints:transport.hints.length});
  });
  await session('FR',async call=>{
   for(let i=0;i<60&&!transport.hints.length;i++)await pause(100);
   assert.equal(transport.hints.length,1,'one controlled connection hint is pending');
   await chooseLanguage(call,'ro');
   await focusSelector(call,'#glance-city');await keyboard(call,'Enter');
   assert.equal(await evaluate(call,'document.querySelector("#place-dialog").open'),true);
   await focusSelector(call,'#place-query');await call('Input.insertText',{text:'Bucharest'});
   const selector='#place-results button[data-city-id="'+fixture.city.id+'"]';
   for(let i=0;i<60;i++){
    if(await evaluate(call,'Boolean(document.querySelector('+JSON.stringify(selector)+'))'))break;
    if(i===59)throw Error('DLKT_COUNTRY_CONTEXT_CITY_RESULT_MISSING');
    await pause(100);
   }
   await focusSelector(call,selector);await keyboard(call,'Enter');
   const selected=await wait(call,{countryCode:'RO',cityId:fixture.city.id,basis:'selected-city'});
   transport.release();await settleHint(call);
   const settled=await wait(call,{countryCode:'RO',cityId:fixture.city.id,basis:'selected-city'});
   assert.equal(settled.state.city,'Bucuresti');assert.equal(settled.state.stored,'ro');
   assert.deepEqual(settled.state.countryEvents,['FR'],'the delayed actual hint reached the browser listeners');
   assert.equal(settled.state.locationSettled,1);
   assert.equal(transport.attempts.some(attempt=>attempt.query.country==='FR'),false,'late IP country cannot issue even a rejected conflicting request');
   assert.equal(transport.pages.some(page=>page.countryCode==='FR'),false,'late IP country cannot replace the explicitly selected city');
   observations.push({case:'manual-city-before-late-country',selected,settled});
  },{pendingHint:true});
  await session('ZZ',async call=>{
   await settleHint(call);
   const unknown=await wait(call,{countryCode:null,basis:'unresolved'});
   assert.equal(unknown.page.query.country,undefined);assert.equal(unknown.page.query.city,undefined);
   assert.equal(unknown.page.coverage.national,0);assert.equal(unknown.page.coverage.local,0);
   assert.equal(unknown.state.weatherVisible,false);assert.equal(unknown.state.localCount,0);
   assert.equal(unknown.state.locationSettled,1);assert.deepEqual(unknown.state.countryEvents,['ZZ']);
   assert.equal(transport.attempts.some(attempt=>attempt.query.country!==undefined),false,'invalid country cannot issue any country-scoped request');
   observations.push({case:'unknown-country-remains-unresolved',...unknown});
  });
  return {status:'COUNTRY_CONTEXT_BROWSER_PASS',viewport:390,observations,
   scope:'Actual compiled public reader and NewsPageService with controlled loopback IP-hint responses; no actual visitor IP, worldwide source coverage or provider translation is verified.'};
 }finally{transport.reset();fixture.updates.reset();}
}
