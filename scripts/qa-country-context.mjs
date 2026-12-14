import assert from 'node:assert/strict';
import {finiteEditionKeys} from '../source/.build/src/iceo/news-edition-order.js';
import {newsSelectionIdentity,geographicPackageSlots} from '../source/.build/src/iceo/news-page-contracts.js';

/** Loopback transport only; never reads an external IP, publisher or location API. */
export function countryHintFixture(city){
 let active=false,code=null,hold=false,pending=null,serial=0,catalogLocale=null,catalogRequests=0,region=null,estimatedCity=null;
 const pages=[],hints=[],attempts=[];
 const release=()=>{hold=false;const resolve=pending;pending=null;resolve?.();};
 return {
  get active(){return active;},
  get pages(){return [...pages];},
  get hints(){return [...hints];},
  get attempts(){return [...attempts];},
  get catalogLocale(){return catalogLocale;},
  get catalogRequests(){return catalogRequests;},
  recordCatalog(reply){if(active){catalogRequests++;if(reply.status===200)catalogLocale=reply.value.locale;}},
  configure(countryCode,{pendingHint=false,languageRegion=null,includeCity=false}={}){
   release();active=true;catalogLocale=null;catalogRequests=0;code=countryCode;region=languageRegion;estimatedCity=includeCity?city:null;hold=pendingHint;pages.splice(0);hints.splice(0);attempts.splice(0);
  },
  reset(){release();active=false;code=null;pages.splice(0);hints.splice(0);attempts.splice(0);},
  release,
  async hint(){
   assert.equal(active,true);
   const countryCode=code,location=estimatedCity,languageRegion=region;
   hints.push({countryCode,held:hold,startedAt:performance.now()});
   if(hold)await new Promise(resolve=>{pending=resolve;});
   return {city:location,countryCode,estimated:true,...(languageRegion?{languageRegion}:{})};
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
    coverage:page.coverage,selection:page.selection??'browse',day:page.day,period:page.period,nextCursor:page.nextCursor,
    preparedEditorial:page.items.every(item=>Object.hasOwn(item,'editorialReading')&&(item.editorialReading===null||item.editorialReading?.locale===page.language)),
    total:page.total,startedAt:page.startedAt,geographicPackages:page.geographicPackages,
    identities:page.items.map(item=>newsSelectionIdentity(item)),
    published:page.items.map(item=>item.kind==='global'?item.card.date:item.card.news.publishedAt),
    ids:page.items?.map(item=>item.card.id)??[],
    sources:page.items?.map(item=>[item.card.sourceUrl,...(item.story?.related??[]).map(source=>source.card.sourceUrl)].sort())??[],
   });
  },
  candidates(url){
   return active&&url.searchParams.get('q')?.toLowerCase().match(/buch|bucur/u)
    ?{cities:[city],cityAliases:[]}:null;
  },
 };
}

export async function verifyCountryContext({openIsolated,origin,fixture,evaluate,loaded,focusSelector,keyboard,pause}){
 const transport=fixture.countryHint,observations=[];
 const reports=fixture.observedBrowse.activateGeography();
 const inspect=call=>evaluate(call,String.raw`(() => {
  const root=document.querySelector('#discovery-cards'),glance=document.querySelector('#today-glance');
  const weather=document.querySelector('#glance-weather-quick');
  return {
   locale:document.documentElement.lang,readingLocale:root?.dataset.newsLanguage,newsroom:root?.dataset.newsroomReadings,stored:localStorage.getItem('dlkt-reader-language-v1'),
   locationSettled:window.__dlktCountryQa?.settled??0,countryEvents:window.__dlktCountryQa?.countries??[],
   basis:glance?.dataset.locationBasis,city:document.querySelector('#glance-city-label')?.textContent,
   zone:document.querySelector('#glance-zone')?.textContent,weatherVisible:Boolean(weather&&!weather.hidden&&weather.getClientRects().length),
   period:document.querySelector('#home-news-period')?.value,category:document.querySelector('#home-news-category')?.value,
   more:Boolean(document.querySelector('#home-more-button')),busy:root?.getAttribute('aria-busy'),sourceScope:root?.dataset.sourceScope,selection:root?.dataset.newsSelection,
   ids:[...document.querySelectorAll('#discovery-cards article[data-news-stream-key]:not([data-knowledge-id])')].map(node=>node.dataset.cardId),
   localCount:document.querySelectorAll('#home-local-cards article[data-local-id]').length,
   pendingCardNodes:document.querySelectorAll('#discovery-cards article, #home-local-cards > *, #home-local-extras > *').length,
  };
 })()`);
 async function wait(call,{countryCode,cityId=null,locale='ro',basis='estimated-country',after=0,period='today',retainedPage=null,catalogRequests=0}){
  let state,last;
  for(let attempt=0;attempt<80;attempt++){
   state=await inspect(call);
   last=transport.pages.at(-1);
   if(retainedPage!==null){
    assert.strictEqual(last,retainedPage,'presentation language cannot replace the accepted geographic edition');
    assert.equal(transport.attempts.at(-1)?.sequence,retainedPage.attempt,'presentation language cannot issue even a failed replacement news request');
   }
   const transportLocale=retainedPage?.language??locale;
   if(last&&last.attempt>after&&last.language===transportLocale&&last.query.lang===transportLocale&&last.cityId===cityId&&last.countryCode===countryCode
    &&state.locale===locale&&state.readingLocale===locale&&state.basis===basis&&state.busy==='false'
    &&state.sourceScope==='all'&&last.query.sourceScope==='all'
    &&state.newsroom==='ready'&&last.preparedEditorial===true
    &&last.ids.length>0&&state.ids.length===last.ids.length&&last.ids.every(id=>state.ids.includes(id))){
    assert.deepEqual(state.ids,last.ids,'home renders the API selection in canonical order');
    const mode=period==='today'?'nf':'browse';
    assert.deepEqual([state.selection,state.period,state.category,last.selection,last.period,last.query.selection??'browse',last.query.period],
     [mode,period,'all',mode,period,mode,period]);
    assert.equal(last.query.readingFields,'2','the current reader negotiates prepared field receipts for every geography and language');
    assert.equal(transport.catalogRequests,catalogRequests,'only a selected locale absent from the retained page requests its matching catalog');
    if(locale!==transportLocale)assert.equal(transport.catalogLocale,locale,'the visible reading uses the selected-language catalog over the original transport edition');
    if(period==='today'){
     assert.equal(last.nextCursor,null);assert.equal(state.more,false,'the explicit finite calendar edition closes at its last eligible story');
     const keys=last.identities.flatMap(identity=>{assert.ok(identity);return [...new Set(finiteEditionKeys(identity))];});
     assert.equal(new Set(keys).size,keys.length,'no category, topic, publisher or canonical story is credited twice across the finite opening');
     assert.ok(last.published.every(value=>Date.parse(last.day.start)<=Date.parse(value)&&Date.parse(value)<Date.parse(last.day.end)),'every original is inside the selected edition day');
    }else{
     assert.equal(last.day,null,'rolling reading cannot mislabel prior-day news as Today');
     assert.equal(state.more,last.nextCursor!==null,'the continuation control reflects actual remaining inventory');
     const started=Date.parse(last.startedAt);
     assert.ok(Number.isFinite(started)&&last.published.every(value=>Date.parse(value)>started-86_400_000&&Date.parse(value)<=started),'each rolling original is within its verified 24-hour window');
     const stories=last.identities.map(identity=>{assert.ok(identity);return identity.story;});
     assert.equal(new Set(stories).size,stories.length,'a canonical event appears only once');
     const urls=last.sources.flat();
     assert.equal(new Set(urls).size,urls.length,'original sources are never duplicated across cards');
     assert.ok(last.geographicPackages,'the rolling homepage carries geographic round evidence');
     const slots=[...geographicPackageSlots(last.geographicPackages)];
     assert.equal(slots.length,last.total,'geographic slots describe the complete inventory');
     const rounds=new Map();
     for(const [index,identity] of last.identities.entries()){
      const slot=slots[index];assert.ok(slot);
      const used=rounds.get(slot.round)??new Set();
      for(const key of new Set(finiteEditionKeys(identity))){
       assert.ok(!used.has(key),'each rolling round keeps category, topic, source and story diversity');
       used.add(key);
      }
      rounds.set(slot.round,used);
     }
    }
    return {state,page:last,catalogRequests:transport.catalogRequests};
   }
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
 async function pendingHint(){
  for(let i=0;i<60&&!transport.hints.length;i++)await pause(100);
  assert.equal(transport.hints.length,1,'each visit starts one connection hint');
  assert.equal(transport.hints[0].held,true);
  return transport.hints[0];
 }
 async function expectPendingGeography(call,locale,stored){
  const state=await inspect(call);
  assert.equal(state.locationSettled,0);
  assert.equal(state.locale,locale,'the reading choice applies immediately to the interface');
  assert.equal(state.stored,stored);
  assert.equal(state.pendingCardNodes,0,'a reading preference cannot display an edition without its geography');
  assert.equal(transport.attempts.length,0,'no global first page or cursor before the geographic hint');
  assert.equal(transport.catalogLocale,null);assert.equal(transport.catalogRequests,0);
  return state;
 }
 async function chooseLanguage(call,locale){
  await focusSelector(call,'#reader-language');
  assert.equal(await evaluate(call,'(()=>{const picker=document.querySelector("#reader-language");if(!picker)return false;picker.value='+JSON.stringify(locale)+';picker.dispatchEvent(new Event("change",{bubbles:true}));return true;})()'),true);
  await keyboard(call,'Escape');
 }
 async function chooseReadingLanguage(call,locale,selection){
  const retainedPage=transport.pages.at(-1);assert.ok(retainedPage);
  const before=await inspect(call),attempts=transport.attempts.length;
  const catalogRequests=transport.catalogRequests+(locale===before.locale||locale===retainedPage.language?0:1);
  await chooseLanguage(call,locale);
  const reading=await wait(call,{...selection,locale,retainedPage,catalogRequests});
  assert.equal(transport.attempts.length,attempts,'a locale-only action preserves the exact source request history');
  assert.deepEqual(reading.page.ids,retainedPage.ids);assert.deepEqual(reading.page.sources,retainedPage.sources);
  return reading;
 }
 async function chooseCity(call,text='Bucharest'){
  await focusSelector(call,'#glance-city');await keyboard(call,'Enter');
  assert.equal(await evaluate(call,'document.querySelector("#place-dialog").open'),true);
  await focusSelector(call,'#place-query');
  assert.equal(await evaluate(call,'(()=>{document.querySelector("#place-query").select();return true;})()'),true);
  await call('Input.insertText',{text});
  const selector='#place-results button[data-city-id="'+fixture.city.id+'"]';
  for(let i=0;i<60;i++){
   if(await evaluate(call,'Boolean(document.querySelector('+JSON.stringify(selector)+'))'))break;
   if(i===59)throw Error('DLKT_COUNTRY_CONTEXT_CITY_RESULT_MISSING');
   await pause(100);
  }
  await focusSelector(call,selector);await keyboard(call,'Enter');
 }
 async function session(countryCode,work,{pendingHint=false,path='/?lang=ro',languageRegion=null,watchCards=false,period='today'}={}){
  transport.configure(countryCode,{pendingHint,languageRegion});
  const isolated=await openIsolated(),call=isolated.call;
  try{
   await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true,scale:1});
   const userAgent=await evaluate(call,'navigator.userAgent');
   await call('Network.setUserAgentOverride',{userAgent,acceptLanguage:'en-US,en;q=0.9'});
   await call('Page.addScriptToEvaluateOnNewDocument',{source:'window.__dlktCountryQa={settled:0,countries:[]};document.addEventListener("dlkt:country-detected",event=>window.__dlktCountryQa.countries.push(event.detail?.countryCode));document.addEventListener("dlkt:location-settled",()=>window.__dlktCountryQa.settled++);'});
   if(watchCards)await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.__dlktEarlyCards=false;
    const watched=new MutationObserver(()=>{
     if(document.querySelector('#discovery-cards article, #home-local-cards > *, #home-local-extras > *')){
      window.__dlktEarlyCards=true;watched.disconnect();
     }
    });
    watched.observe(document,{childList:true,subtree:true});
    document.addEventListener('dlkt:location-settled',()=>watched.disconnect(),{once:true});
   `});
   const destination=period==='today'?path+(path.includes('?')?'&':'?')+'period=today':path;
   await call('Page.navigate',{url:origin+destination});
   await loaded(call);
   return await work(call);
  }finally{transport.release();await isolated.close();}
 }
 try{
  await session('RO',async call=>{
   await settleHint(call);
   const initial=await wait(call,{countryCode:'RO',period:'recent'});
   assert.equal(initial.state.stored,null);
   assert.equal(initial.page.query.city,undefined);
   assert.equal(initial.page.query.country,'RO');
   assert.equal(initial.page.nextCursor,null,'the small controlled inventory fits on one page');
   assert.equal(initial.page.ids.length,initial.page.total);
   assert.ok(initial.page.ids.includes(reports.cityId)&&initial.page.ids.includes(reports.nationalId),'distinct reports survive rolling selection');
   await chooseCity(call,'Drumul Taberei');
   const district=await wait(call,{countryCode:'RO',cityId:fixture.city.id,basis:'selected-city',period:'recent',after:initial.page.attempt});
   assert.equal(district.page.query.neighborhood,'Drumul Taberei');
   assert.equal(district.page.coverage.neighborhood,1);
   assert.equal(district.page.ids[0],reports.cityId);
   assert.ok(district.page.ids.includes(reports.nationalId),'a distinct national report is deferred, not discarded for sharing a source/category');
   const slots=[...geographicPackageSlots(district.page.geographicPackages)];
   const citySlot=slots[district.page.ids.indexOf(reports.cityId)],nationalSlot=slots[district.page.ids.indexOf(reports.nationalId)];
   assert.equal(citySlot.scope,'neighborhood');assert.equal(nationalSlot.scope,'national');
   assert.ok(nationalSlot.round>citySlot.round,'shared identities occupy different geographic rounds');
   const english=await chooseReadingLanguage(call,'en',{countryCode:'RO',cityId:fixture.city.id,basis:'selected-city',period:'recent'});
   assert.deepEqual(english.page.ids,district.page.ids);
   assert.deepEqual(english.page.sources,district.page.sources);
   assert.deepEqual(english.page.geographicPackages,district.page.geographicPackages);
   observations.push({case:'bare-rolling-home-country-district-language',initial,district,english});
  },{path:'/',period:'recent'});
  await session('RO',async call=>{
   await settleHint(call);
   const initial=await wait(call,{countryCode:'RO'});
   assert.equal(initial.state.stored,null,'the country chooses the initial card language without storing a manual preference');
   assert.ok(transport.attempts.length>0);
   assert.ok(transport.attempts.every(attempt=>attempt.query.lang==='ro'&&attempt.query.country==='RO'),'the first and subsequent automatic news requests match the detected IP context');
   assert.equal(initial.page.query.country,'RO');assert.equal(initial.page.query.city,undefined);
   assert.equal(initial.page.cityId,null);assert.equal(initial.page.coverage.local,0);
   assert.equal(initial.page.coverage.national,1,'only the event explicitly located in Romania enters the national package');
   assert.equal(initial.page.ids[0],reports.nationalId);
   assert.ok(initial.page.ids.length>=4,'multiple eligible publishers, subjects and categories exercise the finite selector');
   assert.equal(initial.state.localCount,0);assert.equal(initial.state.weatherVisible,false);
   assert.equal(initial.state.sourceScope,'all');assert.equal(initial.state.selection,'nf');
   assert.notEqual(initial.state.city,fixture.city.name,'unknown IP city is not replaced with the fixture city');
    assert.notEqual(initial.state.city,'Bucuresti','a country-only hint cannot invent the localized city either');
   assert.ok(initial.state.zone.includes('aproximativ'));
   const english=await chooseReadingLanguage(call,'en',{countryCode:'RO'});
   assert.deepEqual(english.page.ids,initial.page.ids,'language choice preserves source eligibility and the country selection');
   assert.equal(english.state.stored,'en');
   const romanian=await chooseReadingLanguage(call,'ro',{countryCode:'RO'});
   assert.deepEqual(romanian.page.ids,initial.page.ids);assert.equal(romanian.state.stored,'ro');
   const before=await evaluate(call,'performance.timeOrigin'),beforeReload=transport.attempts.at(-1)?.sequence??0;
   await call('Page.reload',{ignoreCache:true});await loaded(call);await settleHint(call);
   const reloaded=await wait(call,{countryCode:'RO',after:beforeReload,catalogRequests:romanian.catalogRequests});
   assert.notEqual(await evaluate(call,'performance.timeOrigin'),before);
   assert.equal(reloaded.state.stored,'ro');assert.equal(reloaded.state.weatherVisible,false);
   const offered=await evaluate(call,"Array.from(document.querySelector('#reader-language').options, option=>option.value)");
   assert.equal(new Set(offered).size,30);
   const selected=[];
   for(const locale of offered){
    if(locale==='ro'){selected.push(locale);continue;}
    const actual=await chooseReadingLanguage(call,locale,{countryCode:'RO'});
    assert.equal(actual.state.stored,locale);
    assert.equal(actual.page.query.lang,reloaded.page.query.lang,'all thirty presentation locales share the original signed source transport');
    assert.deepEqual(actual.page.ids,initial.page.ids,locale+' retains the edition order');
    assert.deepEqual(actual.page.sources,initial.page.sources,locale+' retains all original URLs');
    selected.push(locale);
   }
   observations.push({case:'country-only-and-language-reload',initial,english,reloaded,hints:transport.hints.length,selected});
  },{path:'/'});
  await session('CA',async call=>{
   await settleHint(call);
   const reading=await wait(call,{countryCode:'CA',locale:'fr'});
   assert.equal(reading.state.stored,null);
   assert.equal(reading.page.query.lang,'fr');
   observations.push({case:'regional-reading-language',country:'CA',region:'QC',locale:'fr'});
  },{path:'/',languageRegion:'QC'});
  await session('FR',async call=>{
   await pendingHint();
   assert.equal(transport.attempts.length,0,'automatic reading must resolve the IP hint before requesting news');
   assert.equal(transport.catalogLocale,null,'no speculative catalog for the browser language');
   const pending=await inspect(call);
   assert.equal(pending.ids.length,0,'no news card appears in a speculative reading language');
   await chooseLanguage(call,'ro');
   await expectPendingGeography(call,'ro','ro');
   await chooseCity(call);
   const selected=await wait(call,{countryCode:'RO',cityId:fixture.city.id,basis:'selected-city'});
   assert.equal(selected.state.locationSettled,0,'an explicit city and reading language are sufficient while the hint is pending');
   assert.ok(transport.attempts.every(attempt=>attempt.query.city===fixture.city.id&&attempt.query.country==='RO'&&attempt.query.lang==='ro'));
   transport.release();await settleHint(call);
   const settled=await wait(call,{countryCode:'RO',cityId:fixture.city.id,basis:'selected-city'});
   assert.equal(settled.state.city,'Bucuresti');assert.equal(settled.state.stored,'ro');
   assert.deepEqual(settled.state.countryEvents,['FR'],'the delayed actual hint reached the browser listeners');
   assert.equal(settled.state.locationSettled,1);
   assert.equal(transport.attempts.some(attempt=>attempt.query.country==='FR'),false,'late IP country cannot issue even a rejected conflicting request');
   assert.equal(transport.pages.some(page=>page.countryCode==='FR'),false,'late IP country cannot replace the explicitly selected city');
   observations.push({case:'manual-city-before-late-country',selected,settled});
  },{pendingHint:true,path:'/'});
  await session('FR',async call=>{
   await chooseCity(call);
   const pending=await inspect(call);
   assert.equal(pending.basis,'selected-city');
   assert.equal(pending.stored,null);
   assert.equal(pending.locationSettled,0,'the explicit content city precedes the actual connection hint');
   assert.equal(pending.pendingCardNodes,0,'the entire home stream, local support and extras await an automatic reading language');
   assert.equal(transport.attempts.length,0);
   assert.equal(transport.catalogLocale,null);assert.equal(transport.catalogRequests,0);
   transport.release();await settleHint(call);
   const reading=await wait(call,{countryCode:'RO',cityId:fixture.city.id,locale:'fr',basis:'selected-city'});
   assert.deepEqual(reading.state.countryEvents,['FR']);
   assert.ok(transport.attempts.every(attempt=>attempt.query.lang==='fr'&&attempt.query.country==='RO'));
   await chooseCity(call,'Drumul Taberei');
   const district=await wait(call,{countryCode:'RO',cityId:fixture.city.id,locale:'fr',basis:'selected-city',after:reading.page.attempt});
   assert.equal(district.page.query.neighborhood,'Drumul Taberei');
   assert.equal(district.page.coverage.neighborhood,1);
   assert.equal(district.state.ids[0],reports.cityId);
   assert.equal(district.page.day.timeZone,'Europe/Bucharest');
   assert.ok(!district.page.ids.includes(reports.nationalId),'the local report wins the shared publisher and category');
   const switched=await chooseReadingLanguage(call,'ro',{countryCode:'RO',cityId:fixture.city.id,basis:'selected-city'});
   assert.equal(switched.page.query.neighborhood,'Drumul Taberei');
   assert.deepEqual(switched.page.ids,district.page.ids);
   await chooseCity(call);
   const cityOnly=await wait(call,{countryCode:'RO',cityId:fixture.city.id,locale:'ro',basis:'selected-city',after:switched.page.attempt,catalogRequests:switched.catalogRequests});
   assert.equal(cityOnly.page.query.neighborhood,undefined);
   assert.equal(cityOnly.page.coverage.neighborhood,undefined);
   observations.push({case:'manual-content-city-pending-automatic-language',pending,reading});
  },{pendingHint:true,path:'/'});
  await session('FR',async call=>{
   const hint=await pendingHint(),holdMs=6000,deadline=hint.startedAt+holdMs;
   // A Node timer may wake just before its requested deadline. Measure the actual hold before releasing the hint.
   while(performance.now()<deadline)await pause(Math.max(1,Math.ceil(deadline-performance.now())));
   const heldMs=Math.floor(performance.now()-hint.startedAt),pending=await inspect(call);
   assert.ok(heldMs>=holdMs,'the controlled response crosses the former five-second abort');
   assert.equal(pending.locationSettled,0,'a slow connection hint is still pending after five seconds');
   assert.equal(pending.pendingCardNodes,0);
   assert.equal(await evaluate(call,'window.__dlktEarlyCards'),false,'no article, local item or extra appeared during the entire wait');
   assert.equal(transport.attempts.length,0,'the browser language never started a speculative edition');
   assert.equal(transport.catalogLocale,null);assert.equal(transport.catalogRequests,0);
   transport.release();await settleHint(call);
   const automatic=await wait(call,{countryCode:'FR',locale:'fr'});
   assert.equal(transport.hints.length,1);
   assert.equal(automatic.state.stored,null);
   assert.ok(transport.attempts.every(attempt=>attempt.query.lang==='fr'&&attempt.query.country==='FR'));
   await chooseReadingLanguage(call,'ro',{countryCode:'FR'});

   transport.configure('RO',{pendingHint:true,includeCity:true});
   await call('Page.navigate',{url:origin+'/?period=today'});await loaded(call);await pendingHint();
   const saved=await expectPendingGeography(call,'ro','ro');
   assert.equal(await evaluate(call,'window.__dlktEarlyCards'),false);
   transport.release();await settleHint(call);
   const bucharest=await wait(call,{countryCode:'RO',cityId:fixture.city.id,locale:'ro',basis:'estimated-city'});
   assert.equal(transport.hints.length,1);
   assert.ok(transport.attempts.every(attempt=>attempt.query.lang==='ro'&&attempt.query.city===fixture.city.id&&attempt.query.country==='RO'));
   assert.equal(transport.attempts[0].query.cursor,undefined);
   assert.equal(bucharest.page.ids[0],reports.cityId,'the saved-language arrival starts with the event located in the resolved city');
   transport.configure('JP',{pendingHint:true});
   await call('Page.navigate',{url:origin+'/?period=today'});await loaded(call);await pendingHint();
   await expectPendingGeography(call,'ro','ro');
   transport.release();await settleHint(call);
   const travel=await wait(call,{countryCode:'JP',locale:'ro'});
   assert.equal(transport.hints.length,1);
   assert.ok(transport.attempts.every(attempt=>attempt.query.lang==='ro'&&attempt.query.country==='JP'));
   observations.push({case:'slow-first-connection-and-saved-language-on-travel',heldMs,automatic,saved,bucharest,travel});
  },{pendingHint:true,path:'/',watchCards:true});
  await session('JP',async call=>{
   await pendingHint();await expectPendingGeography(call,'it',null);
   transport.release();await settleHint(call);
   const explicit=await wait(call,{countryCode:'JP',locale:'it'});
   assert.equal(explicit.state.stored,null);
   assert.ok(transport.attempts.every(attempt=>attempt.query.lang==='it'&&attempt.query.country==='JP'));
   observations.push({case:'entry-language-awaits-edition-geography',explicit});
  },{pendingHint:true,path:'/?lang=it',watchCards:true});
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
