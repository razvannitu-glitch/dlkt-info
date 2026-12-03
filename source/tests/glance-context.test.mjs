import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {currentCountryHint} from '../.build/src/local/startup.js';
import {quoteCurrency,glanceReferenceDate,glanceForecastPeriod,glanceCalendarDate,localDay,currentLocalCards} from '../.build/src/glance/presentation.js';

test('automatic currencies follow only supported country mappings and never reader language',()=>{
 for(const [country,code] of [['RO','RON'],['US','USD'],['GB','GBP'],['CH','CHF'],['LI','CHF'],['JP','JPY'],['CA','CAD'],['AU','AUD'],['CZ','CZK'],['PL','PLN'],['HU','HUF'],['SE','SEK'],['NO','NOK'],['DK','DKK']])assert.equal(quoteCurrency(country),code);
 for(const country of [undefined,'','ES','FR','ZA','ZZ','ro','en','constructor','__proto__'])assert.equal(quoteCurrency(country),null,String(country));
});

test('reference calendar dates stay on the publisher day while city calendars follow their timezone',()=>{
 const instant=Date.parse('2026-12-03T00:30:00Z');
 assert.equal(localDay(instant,'America/New_York'),'2026-12-02');
 assert.equal(localDay(instant,'Europe/Bucharest'),'2026-12-03');
 assert.equal(glanceReferenceDate('2026-12-03','en-US'),'Dec 3, 2026');
 assert.equal(glanceReferenceDate('2026-12-03','en-US',true),'Dec 3');
 assert.match(glanceReferenceDate('2026-12-03','ro'),/^3 dec\. 2026$/u);
 assert.match(glanceCalendarDate(instant,'America/New_York','en-US'),/^Wednesday, December 2, 2026$/u);
 assert.match(glanceCalendarDate(instant,'Europe/Bucharest','ro'),/^Joi, 3 decembrie 2026$/u);
 for(const invalid of ['2026-02-29','2026-12-03T00:00:00Z','2026-13-01',''])assert.throws(()=>glanceReferenceDate(invalid,'en-US'),/GLANCE_REFERENCE_DATE_INVALID/u);
});

test('forecast period displays the selected city hours and includes both dates at midnight',()=>{
 const from='2026-12-02T21:00:00Z',to='2026-12-03T03:00:00Z';
 assert.equal(glanceForecastPeriod(from,to,'Europe/Bucharest','en-GB'),'2 Dec, 23:00–3 Dec, 05:00');
 assert.equal(glanceForecastPeriod(from,to,'America/New_York','en-GB'),'16:00–22:00');
 assert.throws(()=>glanceForecastPeriod(to,from,'UTC','en'),/GLANCE_FORECAST_PERIOD_INVALID/u);
 assert.throws(()=>glanceForecastPeriod('invalid',to,'UTC','en'),/GLANCE_FORECAST_PERIOD_INVALID/u);
});

test('a same-ID snapshot cannot lend weather to different coordinates, country or timezone',()=>{
 const now=Date.parse('2026-12-02T12:00:00Z');
 const city={id:'5128581',name:'New York',countryCode:'US',country:'United States',region:'New York',lat:40.71427,lon:-74.00597,timezone:'America/New_York'};
 const card={kind:'forecast',checkedAt:new Date(now).toISOString(),validTo:new Date(now+3600000).toISOString()};
 const snapshot={city,checkedAt:new Date(now).toISOString(),cards:[card]},before=JSON.stringify(snapshot);
 assert.deepEqual(currentLocalCards(snapshot,city,now),[card]);
 for(const changed of [{...city,lat:40.8},{...city,lon:-73.9},{...city,countryCode:'CA'},{...city,timezone:'Europe/Bucharest'}])assert.deepEqual(currentLocalCards(snapshot,changed,now),[]);
 assert.deepEqual(currentLocalCards(snapshot,city,now+3600000),[]);
 assert.equal(JSON.stringify(snapshot),before);
});

function countryListener(path,environment){
 const code=readFileSync(new URL(path,import.meta.url),'utf8'),start=code.indexOf("document.addEventListener('dlkt:country-detected'");
 const end=code.indexOf("document.addEventListener('dlkt:city-selected'",start);
 assert.ok(start>=0&&end>start,'compiled runtime country listener exists before the existing city listener');
 const listeners=new Map(),storageCalls=[];
 class EventFixture {constructor(detail){this.detail=detail;}}
 Object.assign(environment,{currentCountryHint,CustomEvent:EventFixture,
  document:{documentElement:{lang:'ro'},addEventListener:(name,listener)=>listeners.set(name,listener)},
  localStorage:{getItem:key=>{storageCalls.push(['get',key]);throw Error('UNEXPECTED_STORAGE');},setItem:(key,value)=>{storageCalls.push(['set',key,value]);throw Error('UNEXPECTED_STORAGE');}}});
 runInNewContext(code.slice(start,end),environment);
 return{send:detail=>listeners.get('dlkt:country-detected')(new EventFixture(detail)),storageCalls};
}

test('actual homepage listener defers country-only startup and a chosen city rejects late hints',()=>{
 const renders=[],environment={contextualCity:null,contextualCityExplicit:false,contextualCountry:null,contextualLocationPending:true};
 environment.renderDiscovery=()=>renders.push(environment.contextualCountry);
 const h=countryListener('../.build/src/iceo/browser.js',environment);
 h.send({countryCode:'RO',estimated:true});assert.equal(environment.contextualCountry,'RO');
 assert.deepEqual(renders,[],'the current city lookup settles before any country-only fetch');
 environment.contextualLocationPending=false;
 h.send({countryCode:'DE',estimated:true});assert.equal(environment.contextualCountry,'DE');assert.deepEqual(renders,['DE']);
 environment.contextualCity={id:'2643743',countryCode:'GB'};environment.contextualCountry='GB';environment.contextualCityExplicit=true;
 h.send({countryCode:'RO',estimated:true});assert.equal(environment.contextualCountry,'GB');assert.deepEqual(renders,['DE']);
 assert.equal(environment.document.documentElement.lang,'ro');assert.deepEqual(h.storageCalls,[]);
});

test('actual Glance listener uses country-only context without inventing city weather or timezone',()=>{
 const renders=[],environment={city:null,estimatedCountry:null,local:null,browserZone:'America/New_York'};
 environment.render=()=>renders.push(environment.estimatedCountry);
 const h=countryListener('../.build/src/glance/browser.js',environment);
 h.send({countryCode:'RO',estimated:true});assert.equal(environment.estimatedCountry,'RO');assert.deepEqual(renders,['RO']);
 assert.equal(environment.city,null);assert.equal(environment.local,null);assert.equal(environment.browserZone,'America/New_York');
 assert.equal(quoteCurrency(environment.estimatedCountry),'RON');
 h.send({countryCode:'RO',estimated:true});h.send({countryCode:'ZZ',estimated:true});assert.deepEqual(renders,['RO']);
 environment.city={id:'2643743',countryCode:'GB'};
 h.send({countryCode:'DE',estimated:true});assert.deepEqual(renders,['RO']);
 assert.equal(quoteCurrency(environment.city.countryCode),'GBP');
 assert.equal(environment.document.documentElement.lang,'ro');assert.deepEqual(h.storageCalls,[]);
});
