import test from 'node:test';
import assert from 'node:assert/strict';
import {setupGlance} from '../.build/src/glance/browser.js';
import {keyThing,currentLocalCards,forecastRange} from '../.build/src/glance/presentation.js';
import {GLANCE_VERSION,eligiblePublication,validGlance,validFx} from '../.build/src/glance/contracts.js';
import {sourceLanguage} from '../.build/src/iceo/news-sources.js';
import {findCity} from '../.build/src/local/cities.js';
import {currentLocalSnapshot} from '../.build/src/local/contracts.js';
import {newsFeedsFor} from '../.build/src/local/news-policy.js';
import {parseLocalNews} from '../.build/src/local/news-service.js';
import {newsCard} from '../.build/src/local/service.js';
import {weatherCard} from '../.build/src/local/weather.js';

const now=Date.parse('2026-11-22T12:00:00.000Z'),checkedAt=new Date(now).toISOString(),city=findCity('683506');
const displayedCity={ro:'Bucuresti',en:'Bucharest',it:'Bucarest'};
const originalTitle='Bucuresti: Metrorex publica programul magistralei 6';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
function localFixture(temperatures=Array.from({length:7},()=>7)){
 const source=newsFeedsFor(city).find(feed=>feed.id==='bucharest-b365');
 const xml='<rss><channel><title>B365</title><link>https://b365.ro/</link><item><title>'+originalTitle+'</title><link>https://b365.ro/ticker-language-control-123456/</link><pubDate>'+new Date(now-3600000).toUTCString()+'</pubDate></item></channel></rss>';
 const parsed=parseLocalNews(xml,source.id,city,checkedAt,now);assert.equal(parsed.rejected,0);assert.equal(parsed.articles.length,1);
 const start=Math.ceil(now/3600000)*3600000;
 const payload={type:'Feature',geometry:{coordinates:[city.lon,city.lat]},properties:{meta:{updated_at:checkedAt,units:{air_temperature:'celsius',wind_speed:'m/s',precipitation_amount:'mm'}},timeseries:Array.from({length:7},(_,index)=>({time:new Date(start+index*3600000).toISOString(),data:{instant:{details:{air_temperature:temperatures[index],wind_speed:1}},next_1_hours:{details:{precipitation_amount:0}}}}))}};
 const forecast=weatherCard(payload,city,checkedAt,now);
 const snapshot=freeze({version:'dlkt-local-1',city,checkedAt,state:'partial',weatherState:'ready',transportState:'not-covered',
  cards:[forecast,...parsed.articles.map(article=>newsCard(article,city))],
  newsSources:newsFeedsFor(city).map(feed=>({sourceId:feed.id,publisher:feed.publisher,feedUrl:feed.endpoint,termsUrl:feed.termsUrl,state:'ready',checkedAt,count:parsed.articles.filter(article=>article.sourceId===feed.id).length,rejected:0,error:null}))});
 assert.equal(currentLocalSnapshot(snapshot,city,now),true);return snapshot;
}
function officialPublications(){
 return freeze([
  ['nasa-news','NASA','science','https://www.nasa.gov/news-release/ticker-language-fixture/'],
  ['usgs-news','U.S. Geological Survey','environment','https://www.usgs.gov/news/national-news-release/ticker-language-fixture'],
  ['fda-news','U.S. Food and Drug Administration','health','https://www.fda.gov/news-events/press-announcements/ticker-language-fixture'],
  ['govuk-news','UK Government','public-affairs','https://www.gov.uk/government/news/ticker-language-fixture'],
 ].map(([sourceId,publisher,topic,sourceUrl],index)=>({
  id:(index+1).toString(16).padStart(24,'0'),identity:'glance-language:'+sourceId,title:publisher+' controlled publication',
  topic,kind:'publication',sourceUrl,publisher,sourceIds:[sourceId],date:new Date(now-3600000).toISOString(),dateLabel:'Published',
  observedAt:checkedAt,contentHash:(index+1).toString(16).padStart(64,'0'),boundary:'Controlled publisher fixture.',
  deadline:null,version:null,attribution:publisher,sourceState:'verified',
 })));
}

test('legacy local publication selection retains original news across reading languages without renewing evidence',()=>{
 const local=localFixture(),before=JSON.stringify(local),original=local.cards.find(card=>card.kind==='local-news');
 assert.equal(newsFeedsFor(city).find(feed=>feed.id===original.news.sourceId).language,'ro');
 for(const language of ['ro','ro-RO','en','fr','ja','ar']){
  const selected=keyThing([],local,city,[],now,city.timezone,language);
  assert.equal(selected.kind,'local-news');assert.strictEqual(selected.news,original);assert.equal(selected.title,originalTitle);
  assert.equal(selected.news.sourceUrl,original.news.url);assert.equal(selected.news.news.publishedAt,original.news.publishedAt);
  assert.equal(keyThing([],local,city,[],now+300000,city.timezone,language),null,'reading language cannot renew source validity');
 }
 const forecast=currentLocalCards(local,city,now).find(card=>card.kind==='forecast');assert.ok(forecastRange(forecast));
 assert.equal(original.checkedAt,checkedAt);assert.equal(original.news.checkedAt,checkedAt);assert.equal(JSON.stringify(local),before);
});

test('eligible global originals remain available across reading languages without inventing language provenance',()=>{
 const records=officialPublications(),before=JSON.stringify(records);
 for(const record of records){
  assert.equal(eligiblePublication(record,now),true,record.publisher);
  assert.equal(sourceLanguage(record),null,record.publisher);
  assert.strictEqual(keyThing([record],null,null,[record.topic],now,'UTC').publication,record);
  for(const language of ['en','ro','ja','ar']){
   const selected=keyThing([record],null,null,[record.topic],now,'UTC',language);
   assert.strictEqual(selected.publication,record,record.publisher+' / '+language);
   assert.equal(selected.title,record.title);assert.equal(selected.publication.sourceUrl,record.sourceUrl);
   assert.equal(sourceLanguage(selected.publication),null,'selection never assumes English or a translated edition');
   for(const changed of [
    {...record,date:new Date(now-7*86400000-1).toISOString()},
    {...record,observedAt:new Date(now-6*3600000-1).toISOString()},
    {...record,date:new Date(now+300001).toISOString()},
    {...record,sourceState:'stale'},
    {...record,publisher:'Unverified publisher'},
   ])assert.equal(keyThing([changed],null,null,[record.topic],now,'UTC',language),null,'source validity remains mandatory');
  }
  assert.equal(keyThing([record],null,city,[],now,city.timezone,'ro'),null,'known city still needs explicit global interests');
  const unrelated=record.topic==='science'?'environment':'science';
  assert.equal(keyThing([record],null,city,[unrelated],now,city.timezone,'ro'),null,'language cannot bypass selected topic relevance');
  if(['health','public-affairs'].includes(record.topic))assert.equal(keyThing([record],null,null,[],now,'UTC','ro'),null,'country-sensitive topics keep their geography or explicit-interest gate');
 }
 assert.strictEqual(keyThing(records,null,city,['science','environment','health','public-affairs'],now,city.timezone,'ro').publication,records[0]);
 const malformed={...records[0],sourceUrl:undefined};assert.equal(eligiblePublication(malformed,now),false);
 assert.equal(keyThing([malformed],null,null,['science'],now,'UTC','en'),null,'invalid evidence is rejected in every reading language');
 assert.equal(JSON.stringify(records),before);
});

// Narrow DOM/event fixture for the real static utility controller and drawer. It performs no visual QA.
class TextFixture {
 constructor(value){this.textContent=String(value);this.parentElement=null;}
 matches(){return false;}
 querySelectorAll(){return [];}
 contains(target){return this===target;}
 cloneNode(){return new TextFixture(this.textContent);}
}
class ElementFixture extends EventTarget {
 constructor(tag='div'){super();this.tagName=tag.toUpperCase();this.id='';this.className='';this.dataset={};this.attributes=new Map();this.children=[];this.parentElement=null;this.copy='';this.value='';this.checked=false;this.hidden=false;this.disabled=false;this.open=false;this.clientWidth=320;}
 get textContent(){return this.copy+this.children.map(child=>child.textContent).join('');}
 set textContent(value){this.copy=String(value);for(const child of this.children)child.parentElement=null;this.children=[];}
 get childElementCount(){return this.children.length;}
 get classList(){return {add:(name)=>{this.className=(this.className+' '+name).trim();}};}
 get isConnected(){return this===document.body||this===document.documentElement||Boolean(this.parentElement?.isConnected);}
 append(...nodes){for(const child of nodes){child.parentElement=this;this.children.push(child);}}
 replaceChildren(...nodes){this.textContent='';this.append(...nodes);}
 setAttribute(name,value){this.attributes.set(name,String(value));if(name==='class')this.className=String(value);}
 getAttribute(name){return this.attributes.get(name)??null;}
 matches(selector){if(selector==='dialog[open]')return this.tagName==='DIALOG'&&this.open;if(selector.startsWith('.'))return this.className.split(/\s+/u).includes(selector.slice(1));if(selector===':focus-visible')return false;return this.tagName.toLowerCase()===selector;}
 querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
 contains(target){return this===target||this.children.some(child=>child.contains(target));}
 cloneNode(deep=false){const node=new ElementFixture(this.tagName);node.className=this.className;node.copy=this.copy;node.dataset={...this.dataset};if(deep)node.append(...this.children.map(child=>child.cloneNode(true)));return node;}
 getBoundingClientRect(){return{top:0,bottom:100,width:500,height:100};}
 getClientRects(){return[this.getBoundingClientRect()];}
 animate(){return{currentTime:0,pause(){},play(){},cancel(){}};}
 focus(){document.activeElement=this;}
 click(){this.dispatchEvent(new Event('click'));}
 showModal(){this.open=true;}
 close(){this.open=false;this.dispatchEvent(new Event('close'));}
}
class CustomEventFixture extends Event {constructor(type,options={}){super(type,options);this.detail=options.detail;}}
async function harness(t){
 const previous=new Map();
 const install=(name,value)=>{previous.set(name,Object.getOwnPropertyDescriptor(globalThis,name));Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});};
 const doc=new EventTarget();doc.documentElement=new ElementFixture('html');doc.body=new ElementFixture('body');doc.documentElement.append(doc.body);doc.body.dataset.entryView='start';doc.visibilityState='hidden';
 const names=['today-glance','glance-customize','glance-detail','glance-detail-body','glance-status','glance-refresh','glance-list','glance-read','glance-read-label','glance-weather','glance-forex','glance-key','glance-headsup','glance-detail-title','glance-title','glance-date','glance-zone','glance-city','glance-city-label','glance-locate','glance-weather-quick','glance-forex-quick','glance-weather-value','glance-weather-note','glance-forex-value','glance-forex-note','glance-key-value','glance-key-note','glance-empty','glance-show-weather','glance-show-forex','glance-show-key','glance-currency','glance-save-status','glance-customize-open','glance-customize-close','glance-detail-close','glance-list-close','glance-preferences','entry-show-city','choose-place','glance-ribbon','glance-news-sources','glance-ticker-viewport','glance-ticker-track','glance-screen-summary'];
 const dialogs=new Set(['glance-customize','glance-detail','glance-list']),ids=new Map(names.map(id=>{const node=new ElementFixture(dialogs.has(id)?'dialog':'div');node.id=id;doc.body.append(node);return[id,node];}));
 doc.getElementById=id=>ids.get(id)??null;doc.createTextNode=value=>new TextFixture(value);doc.createElement=tag=>new ElementFixture(tag);doc.createElementNS=(_namespace,tag)=>new ElementFixture(tag);
 doc.querySelectorAll=selector=>doc.body.querySelectorAll(selector);doc.querySelector=selector=>doc.querySelectorAll(selector)[0]??null;
 const win=new EventTarget();win.location=new URL('https://www.dlkt.info/?lang=ro');
 const requests=[],writes=[];
 const fx=freeze({checkedAt,date:'2026-11-20',previousDate:'2026-11-19',rates:{USD:1.1,RON:5.2},previousRates:{USD:1.09,RON:5.19}});
 const publicSnapshot=freeze({version:GLANCE_VERSION,generatedAt:checkedAt,forex:fx,publications:officialPublications()});
 assert.equal(validGlance(publicSnapshot,now),true);
 const fetch=async(url,options)=>{requests.push({url,options});assert.equal(url,'/api/glance');return{ok:true,text:async()=>JSON.stringify(publicSnapshot)};};
 const storage={getItem:()=>null,setItem:(...args)=>writes.push(['set',...args]),removeItem:(...args)=>writes.push(['remove',...args])};
 class OptionFixture extends ElementFixture {constructor(text,value){super('option');this.textContent=text;this.value=value;}}
 for(const [name,value] of Object.entries({document:doc,window:win,navigator:{languages:['en-GB'],language:'en-GB'},localStorage:storage,fetch,
  HTMLElement:ElementFixture,Element:ElementFixture,Node:ElementFixture,CustomEvent:CustomEventFixture,Option:OptionFixture,innerHeight:800,
  matchMedia:()=>({matches:false,addEventListener(){}}),ResizeObserver:class{observe(){}},MutationObserver:class{observe(){}},
  requestAnimationFrame:()=>0,cancelAnimationFrame:()=>{}}))install(name,value);
 const originalNow=Date.now;let clock=now;Date.now=()=>clock;
 t.after(async()=>{win.dispatchEvent(new Event('pagehide'));await tick();Date.now=originalNow;for(const [name,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}});
 setupGlance();await tick();
 return{doc,win,ids,requests,writes,forex:fx,setTime(value){clock=value;},
  selectLocal(snapshot,selectedCity=city){doc.dispatchEvent(new CustomEventFixture('dlkt:city-selected',{detail:{city:selectedCity,restored:false,estimated:true}}));doc.dispatchEvent(new CustomEventFixture('dlkt:local-snapshot',{detail:{city:selectedCity,snapshot}}));},
  language(locale){win.location.searchParams.set('lang',locale);doc.dispatchEvent(new CustomEventFixture('dlkt:language-changed',{detail:{locale}}));}};
}

test('static context retains original source links across reading languages without repeating news in a moving ribbon',async t=>{
 const h=await harness(t),local=localFixture(),before=JSON.stringify(local);
 assert.equal(h.requests.length,1);assert.equal(h.requests[0].options.credentials,'omit');
 assert.equal(h.ids.get('glance-weather-quick').hidden,true,'no unchecked forecast appears on the main surface');
 h.selectLocal(local);
 const value=id=>h.ids.get(id).textContent;
 const assertGlobalOriginals=()=>{
  for(const original of officialPublications()){
   const links=h.ids.get('glance-news-sources').children.filter(anchor=>anchor.href===original.sourceUrl);
   assert.equal(links.length,1);assert.equal(links[0].textContent,original.title);
   assert.equal(links[0].getAttribute('aria-label'),original.publisher+': '+original.title);
   assert.equal(sourceLanguage(original),null,'available originals keep unknown language provenance');
  }
 };
 assertGlobalOriginals();
 assert.equal(h.ids.get('glance-weather-quick').hidden,false);assert.equal(h.ids.get('glance-forex-quick').hidden,false);
 assert.equal(value('glance-city-label'),'Bucuresti');assert.equal(h.ids.get('glance-date').dateTime,'2026-11-22');
  assert.match(h.ids.get('glance-city').getAttribute('aria-label'),/Bucuresti/u);assert.match(value('glance-weather-note'),/Bucuresti/u);
 assert.ok(value('glance-news-sources').includes(originalTitle));
 assert.equal(h.ids.get('glance-news-sources').hidden,false);
 assert.ok(h.ids.get('glance-news-sources').children.some(anchor=>anchor.href===local.cards.find(card=>card.kind==='local-news').sourceUrl));
 assert.ok(!value('glance-screen-summary').includes(originalTitle));
 assert.equal(h.ids.get('glance-ribbon').hidden,true);
 assert.equal(h.ids.get('glance-ribbon').getAttribute('aria-hidden'),'true');
 assert.equal(h.ids.get('glance-ticker-track').children.length,0);
 const weather=value('glance-weather-value'),currency=value('glance-forex-value');assert.notEqual(weather,'Unavailable');assert.match(currency,/RON/u);
 h.ids.get('glance-weather-quick').focus();h.ids.get('glance-weather-quick').click();
 assert.equal(h.ids.get('glance-detail').open,true);assert.equal(value('glance-detail-title'),'Vremea in Bucuresti');assert.ok(!value('glance-detail-body').includes(originalTitle));
 h.language('en');await tick();
 assert.equal(value('glance-detail-title'),'Weather in Bucharest');
  assert.equal(value('glance-city-label'),'Bucharest');assert.match(h.ids.get('glance-city').getAttribute('aria-label'),/Bucharest/u);
 assert.equal(h.ids.get('glance-detail').open,true);assert.equal(value('glance-weather-value'),weather);assert.equal(value('glance-forex-value'),'1 EUR = 5.2\u00a0RON','only the number presentation changes with locale');assert.equal(currency,'1 EUR = 5,2\u00a0RON');
 assert.ok(!value('glance-detail-body').includes(originalTitle));
 const original=local.cards.find(card=>card.kind==='local-news'),links=h.ids.get('glance-news-sources').children.filter(anchor=>anchor.href===original.sourceUrl);
 assert.equal(h.ids.get('glance-news-sources').hidden,false);assert.equal(links.length,1,'language changes retain one link to the same original');
 assert.equal(links[0].textContent,originalTitle,'an original source link is not relabelled as a translation');
 assert.equal(links[0].getAttribute('aria-label'),original.publisher+': '+originalTitle);
 assert.equal(original.checkedAt,checkedAt);assert.equal(original.news.checkedAt,checkedAt);assertGlobalOriginals();
 assert.equal(h.ids.get('glance-ribbon').hidden,true);assert.equal(h.ids.get('glance-ticker-track').children.length,0);
 h.language('ro');await tick();
 assert.equal(value('glance-weather-value'),weather);assert.equal(value('glance-forex-value'),currency);assertGlobalOriginals();
 h.ids.get('glance-detail').close();assert.strictEqual(h.doc.activeElement,h.ids.get('glance-weather-quick'),'closing a static signal restores its invoking control');
 h.selectLocal(null);assert.equal(h.ids.get('glance-weather-quick').hidden,true,'failed local verification removes the main forecast command');assert.equal(h.ids.get('glance-forex-quick').hidden,false);
 assert.strictEqual(h.doc.activeElement,h.ids.get('glance-city'),'unavailable evidence returns focus to visible city control');
 assert.equal(h.ids.get('glance-ticker-track').children.length,0,'currency remains a static source-backed control');
 assert.equal(h.ids.get('glance-ribbon').hidden,true);
 assert.ok(!value('glance-news-sources').includes(originalTitle),'expired local evidence is removed');assert.equal(h.requests.length,1,'language and city evidence changes only reproject the existing currency response');
 assert.deepEqual(h.writes,[]);assert.equal(JSON.stringify(local),before);
});

test('expired utility controls transfer focus before hiding and never take it from another control',async t=>{
 for(const choice of ['weather','forex','elsewhere'])await t.test(choice,async sub=>{
  const h=await harness(sub),local=localFixture(),before=JSON.stringify(local);h.selectLocal(local);
  const weather=h.ids.get('glance-weather-quick'),forex=h.ids.get('glance-forex-quick');
  const utility=choice==='forex'?forex:weather;
  assert.equal(utility.hidden,false);
  const elsewhere=h.ids.get('glance-city'),target=choice==='elsewhere'?elsewhere:utility;target.focus();
  let hidden=utility.hidden;
  Object.defineProperty(utility,'hidden',{configurable:true,get(){return hidden;},set(value){
   if(value&&!hidden)assert.notStrictEqual(h.doc.activeElement,utility,'focus must leave the expiring command before it becomes hidden');
   hidden=value;
  }});
  const expiry=choice==='forex'?now+8*86400000:Date.parse(local.cards.find(card=>card.kind==='forecast').validTo);
  if(choice==='forex')assert.equal(validFx(h.forex,expiry),false,'the existing currency evidence is expired');
  h.setTime(expiry);h.win.dispatchEvent(new Event('pageshow'));
  assert.equal(utility.hidden,true);
  assert.strictEqual(h.doc.activeElement,choice==='elsewhere'?elsewhere:h.ids.get('glance-city'));
  h.ids.get('glance-read').click();assert.equal(h.ids.get('glance-list').open,true,'details stay available when references expire');
  assert.equal(h.requests.length,1,'expiry rendering does not start another acquisition');
  assert.deepEqual(h.writes,[]);assert.equal(JSON.stringify(local),before);
 });
});

test('negative forecast and currency stay grouped while language changes only their presentation',async t=>{
 const h=await harness(t),local=localFixture([-4.8,-3.8,-4.1,-4.2,-4.4,-4.5,-4]),before=JSON.stringify(local);
 h.selectLocal(local);
 const weather=h.ids.get('glance-weather-quick'),forex=h.ids.get('glance-forex-quick');
 const temperatures=()=>weather.querySelectorAll('.glance-temperature').map(node=>node.textContent);
 assert.deepEqual(temperatures(),['−4,8\u00a0°C','−3,8\u00a0°C']);
 assert.equal(h.ids.get('glance-weather-value').textContent,'−4,8\u00a0°C … −3,8\u00a0°C');
 assert.equal(weather.querySelector('.glance-range-end').textContent,' … −3,8\u00a0°C');
 assert.equal(forex.querySelector('.glance-currency').textContent,'5,2\u00a0RON');
 assert.match(weather.getAttribute('aria-label'),/^Vreme −4,8\u00a0°C … −3,8\u00a0°C · Prognoza/u);
 assert.equal(h.ids.get('glance-date').textContent,'Duminică, 22 noiembrie 2026');
 weather.focus();weather.click();
 assert.equal(h.ids.get('glance-detail').open,true);
 const detailTemperatures=()=>h.ids.get('glance-detail-body').querySelectorAll('.local-temperature-value').map(node=>node.textContent);
 assert.deepEqual(detailTemperatures(),['−4,8\u00a0°C','−3,8\u00a0°C']);
 assert.ok(h.ids.get('glance-detail-body').textContent.includes('fara rafale'));
 h.language('en');await tick();
 assert.deepEqual(temperatures(),['−4.8\u00a0°C','−3.8\u00a0°C']);
 assert.deepEqual(detailTemperatures(),['−4.8\u00a0°C','−3.8\u00a0°C']);
 assert.ok(h.ids.get('glance-detail-body').textContent.includes('not gusts'));
 assert.equal(h.ids.get('glance-weather-value').textContent,'−4.8\u00a0°C … −3.8\u00a0°C');
 assert.equal(forex.querySelector('.glance-currency').textContent,'5.2\u00a0RON');
 h.language('ro');await tick();
 assert.deepEqual(temperatures(),['−4,8\u00a0°C','−3,8\u00a0°C']);
 assert.equal(h.ids.get('glance-date').dateTime,'2026-11-22');
 assert.equal(h.requests.length,1,'locale changes never renew weather or forex evidence');
 assert.deepEqual(h.writes,[]);assert.equal(JSON.stringify(local),before);
});

test('city context keeps dated ECB provenance, actual timezone and explicit location precision',async t=>{
 const h=await harness(t);h.selectLocal(localFixture());
 const root=h.ids.get('today-glance'),calendar=h.ids.get('glance-date'),forex=h.ids.get('glance-forex-quick');
 assert.equal(root.dataset.locationBasis,'estimated-city');assert.match(h.ids.get('glance-zone').textContent,/aproximativ/u);
 const ny={id:'5128581',name:'New York',countryCode:'US',country:'United States',region:'New York',lat:40.71427,lon:-74.00597,timezone:'America/New_York'};
 h.doc.body.dataset.entryView='daily';
 h.doc.dispatchEvent(new CustomEventFixture('dlkt:local-snapshot',{detail:{city:ny,snapshot:null,origin:'daily'}}));
 assert.equal(root.dataset.locationBasis,'selected-city','a new saved briefing city does not inherit the previous approximate-IP marker');
 assert.equal(calendar.dataset.timezone,'America/New_York');assert.doesNotMatch(h.ids.get('glance-zone').textContent,/aproximativ/u);
 assert.equal(h.ids.get('glance-city-label').textContent,'New York');
 assert.equal(forex.querySelector('.glance-currency').textContent,'1,1\u00a0USD');
 h.language('en');await tick();
 assert.match(h.ids.get('glance-forex-note').textContent,/Nov 20, 2026/u,'ECB calendar date does not shift to Nov 19 in New York');
 forex.click();
 assert.match(h.ids.get('glance-detail-body').textContent,/Reference date Nov 20, 2026/u);
 assert.equal(calendar.dataset.timezone,'America/New_York','changing reading language does not choose another timezone');
 assert.equal(forex.querySelector('.glance-currency').textContent,'1.1\u00a0USD');
 assert.equal(h.requests.length,1);assert.deepEqual(h.writes,[]);
});

test('unsupported and unresolved cities never masquerade as an automatic USD preference',async t=>{
 const h=await harness(t),forex=h.ids.get('glance-forex-quick');
 assert.equal(forex.hidden,true,'no city means no inferred local quote');
 assert.equal(h.ids.get('today-glance').dataset.locationBasis,'unresolved');
 const unsupported={id:'3369157',name:'Cape Town',countryCode:'ZA',country:'South Africa',region:'Western Cape',lat:-33.92584,lon:18.42322,timezone:'Africa/Johannesburg'};
 h.doc.dispatchEvent(new CustomEventFixture('dlkt:city-selected',{detail:{city:unsupported,restored:false,estimated:false}}));
 h.doc.dispatchEvent(new CustomEventFixture('dlkt:local-snapshot',{detail:{city:unsupported,snapshot:null}}));
 assert.equal(forex.hidden,false,'a selected unsupported local currency has an explicit explanation');
 assert.match(forex.textContent,/Curs local indisponibil/u);assert.equal(forex.querySelector('.glance-currency'),null);
 forex.click();assert.match(h.ids.get('glance-detail-body').textContent,/Nu exista un curs conectat pentru moneda locala/u);
 h.ids.get('glance-detail').close();h.ids.get('glance-customize-open').click();
 h.ids.get('glance-currency').value='USD';h.ids.get('glance-preferences').dispatchEvent(new Event('submit',{cancelable:true}));
 assert.equal(forex.querySelector('.glance-currency').textContent,'1,1\u00a0USD','an explicit currency preference remains available in any location');
 assert.equal(h.writes.length,1);assert.equal(h.requests.length,1);
});

test('ordinary snapshots cannot change the selected geography or clear its verified weather',async t=>{
 const h=await harness(t),local=localFixture();h.selectLocal(local);
 const readContext=()=>({
  city:h.ids.get('glance-city-label').textContent,zone:h.ids.get('glance-zone').textContent,
  timezone:h.ids.get('glance-date').dataset.timezone,day:h.ids.get('glance-date').dateTime,date:h.ids.get('glance-date').textContent,
  weather:h.ids.get('glance-weather-quick').textContent,weatherHidden:h.ids.get('glance-weather-quick').hidden,
  weatherNote:h.ids.get('glance-weather-note').textContent,forex:h.ids.get('glance-forex-quick').textContent,
  locationBasis:h.ids.get('today-glance').dataset.locationBasis,
 });
 const before=readContext();assert.equal(before.weatherHidden,false);
 const mismatches=[
  ['id',{...city,id:'5128581'}],
  ['latitude',{...city,lat:city.lat+0.1}],
  ['longitude',{...city,lon:city.lon+0.1}],
  ['country',{...city,countryCode:'US',country:'United States'}],
  ['timezone',{...city,timezone:'America/New_York'}],
 ];
 for(const [view,origin] of [['start',undefined],['start','daily'],['daily',undefined]]){
  h.doc.body.dataset.entryView=view;
  for(const [field,changed] of mismatches){
   h.doc.dispatchEvent(new CustomEventFixture('dlkt:local-snapshot',{detail:{city:{...changed,name:'Unexpected replacement'},snapshot:null,origin}}));
   assert.deepEqual(readContext(),before,field+' cannot replace the city in '+view+' with origin '+String(origin));
  }
 }
 assert.equal(h.requests.length,1);assert.deepEqual(h.writes,[]);
});

test('explicit city selection replaces geography before accepting its own verified snapshot',async t=>{
 const h=await harness(t);h.selectLocal(localFixture());
 const next={id:'5128581',name:'New York',countryCode:'US',country:'United States',region:'New York',lat:40.71427,lon:-74.00597,timezone:'America/New_York'};
 const weather=h.ids.get('glance-weather-quick'),previousWeather=weather.textContent,calendar=h.ids.get('glance-date');
 h.doc.dispatchEvent(new CustomEventFixture('dlkt:city-selected',{detail:{city:next,restored:false,estimated:false}}));
 assert.equal(h.ids.get('glance-city-label').textContent,'New York');
 assert.equal(calendar.dataset.timezone,'America/New_York');
 assert.equal(h.ids.get('today-glance').dataset.locationBasis,'selected-city');
 assert.equal(weather.hidden,true,'the preceding city forecast disappears while the selected city loads');
 const start=Math.ceil(now/3600000)*3600000;
 const payload={type:'Feature',geometry:{coordinates:[next.lon,next.lat]},properties:{meta:{updated_at:checkedAt,units:{air_temperature:'celsius',wind_speed:'m/s',precipitation_amount:'mm'}},timeseries:Array.from({length:7},(_,index)=>({time:new Date(start+index*3600000).toISOString(),data:{instant:{details:{air_temperature:11+index,wind_speed:1}},next_1_hours:{details:{precipitation_amount:0}}}}))}};
 const forecast=weatherCard(payload,next,checkedAt,now);
 const snapshot=freeze({version:'dlkt-local-1',city:next,checkedAt,state:'ready',weatherState:'ready',transportState:'not-covered',cards:[forecast]});
 assert.equal(currentLocalSnapshot(snapshot,next,now),true);
 h.doc.dispatchEvent(new CustomEventFixture('dlkt:local-snapshot',{detail:{city:next,snapshot}}));
 assert.equal(weather.hidden,false);assert.notEqual(weather.textContent,previousWeather);
 assert.equal(h.ids.get('glance-weather-value').textContent,forecastRange(forecast,'ro'));
 assert.match(h.ids.get('glance-weather-note').textContent,/New York/u);
 assert.equal(calendar.dataset.timezone,'America/New_York');
 assert.equal(h.ids.get('glance-forex-quick').querySelector('.glance-currency').textContent,'1,1\u00a0USD');
 assert.equal(h.requests.length,1);assert.deepEqual(h.writes,[]);
});

// Observe setter calls on the two live regions without changing their text behavior.
function countTextWrites(element){
 const descriptor=Object.getOwnPropertyDescriptor(ElementFixture.prototype,'textContent');
 assert.equal(typeof descriptor?.get,'function');assert.equal(typeof descriptor?.set,'function');
 let writes=0;
 Object.defineProperty(element,'textContent',{
  configurable:true,
  get(){return descriptor.get.call(this);},
  set(value){writes++;descriptor.set.call(this,value);},
 });
 return()=>writes;
}

test('Glance request status follows language changes before and after the current response without new work',async t=>{
 const expected={
  ro:{loading:'Se verifica sursele conectate…',missing:'Cursul valutar este indisponibil. Deschide detaliile sau reimprospateaza.',failed:'Sursele nu au putut fi verificate. Reimprospateaza pentru a reincerca.'},
  en:{loading:'Checking the connected sources…',missing:'The currency reference is unavailable. Open details or refresh to try again.',failed:'Sources could not be checked. Refresh to try again.'},
  it:{loading:'Verifica delle fonti collegate…',missing:'Il riferimento valutario non è disponibile. Apri i dettagli o aggiorna.',failed:'Impossibile verificare le fonti. Aggiorna per riprovare.'},
 };
 for(const outcome of ['success','missing','failed'])await t.test(outcome,async sub=>{
  const h=await harness(sub),local=localFixture(),before=JSON.stringify(local),status=h.ids.get('glance-status'),refresh=h.ids.get('glance-refresh');
  const sourceWrites=countTextWrites(status),saveWrites=countTextWrites(h.ids.get('glance-save-status'));
  let resolveResponse;
  globalThis.fetch=(url,options)=>{
   h.requests.push({url,options});assert.equal(url,'/api/glance');assert.equal(options.credentials,'omit');
   return new Promise(resolve=>{resolveResponse=resolve;});
  };
  // No city is selected at click time, so this refresh has one pending currency request.
  refresh.click();assert.equal(h.requests.length,2);assert.equal(typeof resolveResponse,'function');
  assert.equal(status.textContent,expected.ro.loading);assert.equal(refresh.disabled,true);
  h.selectLocal(local);
  h.ids.get('glance-customize-open').click();
  const currency=h.ids.get('glance-currency'),weather=h.ids.get('glance-show-weather'),forex=h.ids.get('glance-show-forex');
  currency.value='USD';weather.checked=false;currency.focus();
  const geography={
   timezone:h.ids.get('glance-date').dataset.timezone,
   day:h.ids.get('glance-date').dateTime,
   basis:h.ids.get('today-glance').dataset.locationBasis,
  };
  const unchanged=()=>{
   assert.strictEqual(h.doc.activeElement,currency);assert.equal(h.ids.get('glance-customize').open,true);
   assert.equal(currency.value,'USD');assert.equal(weather.checked,false);assert.equal(forex.checked,true);
   assert.equal(h.ids.get('glance-city-label').textContent,displayedCity[h.win.location.searchParams.get('lang')]);
   assert.equal(h.ids.get('glance-date').dataset.timezone,geography.timezone);
   assert.equal(h.ids.get('glance-date').dateTime,geography.day);
   assert.equal(h.ids.get('today-glance').dataset.locationBasis,geography.basis);
   assert.equal(h.requests.length,2);assert.deepEqual(h.writes,[]);assert.equal(JSON.stringify(local),before);
  };
  for(const locale of ['en','it']){
   h.language(locale);assert.equal(status.textContent,expected[locale].loading);assert.equal(refresh.disabled,true);
   const expectedRate=new Intl.NumberFormat(locale,{maximumFractionDigits:4}).format(h.forex.rates.RON);
   assert.equal(h.ids.get('glance-forex-value').textContent,'1 EUR = '+expectedRate+'\u00a0RON','an unsaved currency draft does not change the displayed reference');
   unchanged();
  }
  const response=freeze({version:GLANCE_VERSION,generatedAt:checkedAt,forex:outcome==='missing'?null:h.forex,publications:officialPublications()});
  assert.equal(validGlance(response,now),true);
  resolveResponse({ok:outcome!=='failed',text:async()=>JSON.stringify(response)});await tick();
  assert.equal(status.textContent,outcome==='success'?'':expected.it[outcome],'the response uses the language selected while it was pending');
  assert.equal(refresh.disabled,false);unchanged();
  for(const locale of ['en','ro']){
   h.language(locale);assert.equal(status.textContent,outcome==='success'?'':expected[locale][outcome]);
   assert.equal(h.ids.get('glance-save-status').textContent,'','no preference confirmation is invented');unchanged();
  }
  const writeCounts=[sourceWrites(),saveWrites()];h.language('ro');h.win.dispatchEvent(new Event('pageshow'));
  assert.deepEqual([sourceWrites(),saveWrites()],writeCounts,'same-locale renders do not rewrite either live region');unchanged();
 });
});

test('Glance preference confirmations reproject without saving again or replacing an open form draft',async t=>{
 const expected={
  ro:{saved:'Salvat in acest browser.',visitOnly:'Aplicat pentru aceasta vizita. Stocarea in browser este indisponibila.'},
  en:{saved:'Saved in this browser.',visitOnly:'Applied for this visit. Browser storage is unavailable.'},
  it:{saved:'Salvato in questo browser.',visitOnly:'Applicato per questa visita. La memoria del browser non è disponibile.'},
 };
 for(const storageState of ['saved','visitOnly'])await t.test(storageState,async sub=>{
  const h=await harness(sub),local=localFixture(),before=JSON.stringify(local);h.selectLocal(local);
  h.ids.get('glance-customize-open').click();
  const currency=h.ids.get('glance-currency'),weather=h.ids.get('glance-show-weather'),forex=h.ids.get('glance-show-forex'),status=h.ids.get('glance-save-status');
  const sourceWrites=countTextWrites(h.ids.get('glance-status')),saveWrites=countTextWrites(status);
  currency.value='USD';weather.checked=false;currency.focus();
  let failedWrites=0;
  if(storageState==='visitOnly')globalThis.localStorage.setItem=()=>{failedWrites++;throw Error('CONTROLLED_STORAGE_UNAVAILABLE');};
  h.ids.get('glance-preferences').dispatchEvent(new Event('submit',{cancelable:true}));
  assert.equal(status.textContent,expected.ro[storageState]);
  assert.equal(h.writes.length,storageState==='saved'?1:0);assert.equal(failedWrites,storageState==='visitOnly'?1:0);
  const writes=JSON.stringify(h.writes),requestCount=h.requests.length;
  // Keep a new, unsaved draft while the displayed reference still uses the saved USD choice.
  currency.value='RON';weather.checked=true;
  for(const locale of ['en','it','ro']){
   h.language(locale);assert.equal(status.textContent,expected[locale][storageState]);
   assert.strictEqual(h.doc.activeElement,currency);assert.equal(h.ids.get('glance-customize').open,true);
   assert.equal(currency.value,'RON');assert.equal(weather.checked,true);assert.equal(forex.checked,true);
   const expectedRate=new Intl.NumberFormat(locale,{maximumFractionDigits:4}).format(h.forex.rates.USD);
   assert.equal(h.ids.get('glance-forex-value').textContent,'1 EUR = '+expectedRate+'\u00a0USD');
   assert.equal(h.ids.get('glance-weather-quick').hidden,true,'unsaved form edits remain unapplied');
   assert.equal(h.ids.get('glance-city-label').textContent,displayedCity[locale]);
   assert.equal(h.ids.get('glance-date').dataset.timezone,city.timezone);
   assert.equal(h.requests.length,requestCount);assert.equal(JSON.stringify(h.writes),writes);
   assert.equal(failedWrites,storageState==='visitOnly'?1:0);assert.equal(JSON.stringify(local),before);
  }
  const writeCounts=[sourceWrites(),saveWrites()];h.language('ro');h.win.dispatchEvent(new Event('pageshow'));
  assert.deepEqual([sourceWrites(),saveWrites()],writeCounts,'same-locale renders do not repeat the preference announcement');
  h.ids.get('glance-customize').close();h.ids.get('glance-customize-open').click();
  assert.equal(currency.value,'USD');assert.equal(weather.checked,false);assert.equal(status.textContent,'');
  h.language('en');assert.equal(status.textContent,'','reopening cleared the confirmation state, not only its old text');
  assert.equal(h.requests.length,requestCount);assert.equal(JSON.stringify(h.writes),writes);
  assert.equal(failedWrites,storageState==='visitOnly'?1:0);
 });
});


test('the selected language updates the source menu and the open currency details in every reading language',async t=>{
 const {LOCALES}=await import('../.build/src/i18n/catalog.js');
 const {glanceMessages}=await import('../.build/src/glance/messages.js');
 const h=await harness(t);
 h.selectLocal(localFixture());
 h.ids.get('glance-forex-quick').click();
 for(const {code} of LOCALES){
  h.language(code);
  const copy=glanceMessages[code];
  assert.equal(h.ids.get('glance-read-label').textContent,copy.sourcesPreferences,code);
  assert.equal(h.ids.get('glance-read').getAttribute('aria-label'),copy.infoSettings,code);
  assert.equal(h.ids.get('glance-detail-title').textContent,copy.forex,code);
  assert.ok(h.ids.get('glance-detail-body').textContent.includes(copy.fxBoundary),code);
  assert.ok(h.ids.get('glance-weather-quick').textContent.includes(copy.weather),code);
  assert.ok(h.ids.get('glance-forex-quick').textContent.includes('RON'),code);
  assert.equal(h.ids.get('glance-detail').open,true,code);
  if(code!=='en')assert.notEqual(copy.fxBoundary,glanceMessages.en.fxBoundary,code);
 }
 assert.equal(h.requests.length,1,'changing the reading language reuses the same reference values');
});

test('the open TIB notice retains the original notice and applies every reading language to DLKT wording',async t=>{
 const {LOCALES}=await import('../.build/src/i18n/catalog.js');
 const {parseTransport}=await import('../.build/src/local/publications.js');
 const {localReading,transportNoticeBoundary,transportNoticeReason}=await import('../.build/src/local/presentation.js');
 const {glanceReferenceDate}=await import('../.build/src/glance/presentation.js');
 const palma=findCity('2512989'),h=await harness(t);
 const title='22 de noviembre: Desviaciones en Palma',quote='Cambios en el itinerario hasta las 17:30 h.';
 const listing={title,url:'https://www.tib.org/es/w/desviaciones-palma'};
 const html='<div class="avisos-container"><span class="avisos-container-date">20-11-2026</span><h1 class="avisos-container-title">'+title+'</h1><div class="avisos-container-content-body"><p>'+quote+'</p></div><ul class="avisos-container-lines-body"><li>L108</li></ul></div>';
 const card=freeze(parseTransport({body:html,checkedAt},listing,now));assert.ok(card);
 const snapshot=cards=>({version:'dlkt-local-1',city:palma,checkedAt,state:'partial',weatherState:'unavailable',transportState:'not-covered',cards});
 assert.ok(currentLocalSnapshot(snapshot([card]),palma,now));
 h.selectLocal(snapshot([card]),palma);
 const notice=h.ids.get('glance-headsup'),dialog=h.ids.get('glance-detail'),body=h.ids.get('glance-detail-body');
 assert.equal(notice.hidden,false);notice.click();assert.equal(dialog.open,true);
 for(const {code} of LOCALES){
  h.language(code);
  const reading=localReading(card,palma,now,code),content=body.textContent;
  for(const value of [quote,title,'L108',reading.period,reading.nextStep,glanceReferenceDate(card.context.sourceDate,code),transportNoticeBoundary(card,code),transportNoticeReason(card.context.why,code)])
   assert.ok(content.includes(value),code+' '+value);
  assert.ok(body.children.some(el=>el.href===listing.url),code);
  assert.ok(content.includes('EMT'),code);
  if(code!=='en')for(const generated of [card.boundary,card.context.when,card.context.why,card.text,card.context.action])assert.ok(!content.includes(generated),code+' '+generated);
 }
 h.language('fr');
 const other={...card,text:'Nouvelle précision de la source.',boundary:'Périmètre particulier.',context:{...card.context,when:'À la fin de la manifestation.',why:'Des précisions du réseau.',action:'Suivre la déviation indiquée.'}};
 h.selectLocal(snapshot([other]),palma);
 for(const value of [other.text,other.boundary,other.context.when,other.context.why,other.context.action,quote])
  assert.ok(body.textContent.includes(value),value);
});
