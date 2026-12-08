import test from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
import{findCity,searchCities,nearbyCities,suggestCity}from'../.build/src/local/cities.js';
import{weatherCard,weatherUrl}from'../.build/src/local/weather.js';
import{transportCards}from'../.build/src/local/transport.js';
import{LocalSourceCache}from'../.build/src/local/source-cache.js';
import{LocalBriefingService}from'../.build/src/local/service.js';
import{validCity,currentLocalSnapshot,validLocalSnapshot}from'../.build/src/local/contracts.js';
import{compareLocal,validMemory}from'../.build/src/local/memory.js';
const now=Date.parse('2026-11-14T19:51:00Z'),check=new Date(now).toISOString(),city=findCity('683506'),london=findCity('2643743');
function forecast(){return{type:'Feature',geometry:{type:'Point',coordinates:[city.lon,city.lat,80]},properties:{meta:{updated_at:'2026-11-14T19:00:00Z',units:{air_temperature:'celsius',wind_speed:'m/s',precipitation_amount:'mm'}},timeseries:Array.from({length:8},(_,i)=>({time:new Date(Date.parse('2026-11-14T20:00:00Z')+i*3600000).toISOString(),data:{instant:{details:{air_temperature:4+i,wind_speed:2}},next_1_hours:{details:{precipitation_amount:i===0?1:0}}}}))}};}
const card=()=>weatherCard(forecast(),city,check,now);
const snap=()=>({version:'dlkt-local-1',city,checkedAt:check,state:'ready',weatherState:'ready',transportState:'not-covered',cards:[card()]});
const tube=()=>[{id:'central',name:'Central',modeName:'tube',lineStatuses:[{statusSeverity:6,statusSeverityDescription:'Severe Delays',reason:'Central Line: Severe delays.',validityPeriods:[]}]}];
function json(value,headers={}){return new Response(JSON.stringify(value),{headers:{'content-type':'application/json',...headers}});}
test('city catalog canonical IDs, countries and IANA zones are separate',()=>{assert.equal(city.name,'Bucharest');assert.equal(city.countryCode,'RO');assert.equal(london.timezone,'Europe/London');assert.equal(findCity('00000000000'),null);});
test('first-letter candidates start with requested primary name and are bounded',()=>{const list=searchCities('B');assert.equal(list.length,8);assert.ok(list.every(c=>c.name.toLowerCase().startsWith('b')));});
test('local and international aliases resolve without selecting automatically',()=>{assert.equal(searchCities('București')[0].id,city.id);assert.equal(searchCities('Bucuresti')[0].id,city.id);assert.ok(searchCities('London').some(c=>c.countryCode==='CA'));});
test('homonymous city can be disambiguated with region',()=>{assert.equal(searchCities('Paris Texas')[0].id,'4717560');assert.equal(searchCities('Paris')[0].countryCode,'FR');});
test('empty, malformed and excessively long queries never guess a place',()=>{assert.deepEqual(searchCities(''),[]);assert.deepEqual(searchCities('<script>maliciousz983</script>'),[]);assert.throws(()=>searchCities('a'.repeat(101)));});
test('a cold IP lookup indexes only its country aliases and reuses them on later visits',async()=>{
 const cold=await import('../.build/src/local/cities.js?cold-hint');
 const {cityJson}=await import('../.build/src/local/city-data.js');
 const aliasCount=JSON.parse(cityJson).rows.filter(row=>row[2]==='RO').reduce((count,row)=>count+1+row[9].length,0);
 const normalize=String.prototype.normalize;
 let normalizations=0;
 String.prototype.normalize=function(form){normalizations++;return normalize.call(this,form);};
 try{
  assert.ok(cold.listCountries().some(country=>country.code==='RO'));
  assert.equal(cold.findCity('1850147').countryCode,'JP');
  assert.equal(normalizations,0,'reference geography does not require the worldwide text-search index');
  assert.equal(cold.suggestCity('București','RO')?.id,city.id);
  assert.ok(normalizations<=aliasCount+1,'IP matching processes only the country aliases and the query');
  const first=normalizations;
  assert.equal(cold.suggestCity('Bucharest','RO')?.id,city.id);
  assert.equal(normalizations-first,1,'a repeated country lookup normalizes only its new query');
 }finally{String.prototype.normalize=normalize;}
});
test('IP suggestion requires an exact unambiguous city and country',()=>{assert.equal(suggestCity('Bucharest','RO').id,city.id);assert.equal(suggestCity('London','US'),null);assert.equal(suggestCity('Unknown','GB'),null);});
test('city hints preserve written distinctions across scripts and support every catalog city by id',async()=>{
 const {cityJson}=await import('../.build/src/local/city-data.js');
 const {rows}=JSON.parse(cityJson);
 const expected=new Map();
 // Build an independent index with canonically equivalent, accent-insensitive Latin spellings.
 const key=(cc,name)=>cc+'|'+name.normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu,'$1')
  .normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
 for(const [id,name,cc,,,,,,,aliases] of rows)for(const spelling of [name,...aliases]){
  const lookup=key(cc,spelling);
  if(!expected.has(lookup))expected.set(lookup,id);
  else if(expected.get(lookup)!==id)expected.set(lookup,null);
 }
 for(const [id,name,cc] of rows){
  assert.equal(findCity(id)?.countryCode,cc);
  assert.equal(suggestCity(name,cc)?.id??null,expected.get(key(cc,name)),cc+' '+name);
 }
 for(const [name,cc,canonical] of [['मैसूर','IN','Mysuru'],['மதுரை','IN','Madurai'],['Сучжоў','CN','Suzhou'],['كرج','IR','Karaj'],
  ['תֵּל אָבִיב','IL','Tel Aviv'],['الرِّيَاض','SA','Riyadh'],['الْقَاهِرَة','EG','Cairo']]){
  assert.equal(suggestCity(name,cc)?.name,canonical);
 }
});
test('nearby results are candidates, not containment; distant oceans yield no city',()=>{const near=nearbyCities(city.lat,city.lon);assert.equal(near[0].city.id,city.id);assert.equal(near[0].distanceKm,0);assert.deepEqual(nearbyCities(-55,-130),[]);assert.throws(()=>nearbyCities(NaN,12));});
test('timezone poisoning and invalid coordinates are rejected',()=>{assert.equal(validCity({...city,timezone:'not/a/zone'}),false);assert.equal(validCity({...city,lat:200}),false);});
test('weather aggregates six consecutive precipitation hours, seven instantaneous samples',()=>{const c=card();assert.equal(c.validFrom,'2026-11-14T20:00:00.000Z');assert.equal(c.validTo,'2026-11-15T02:00:00.000Z');assert.match(c.text,/4–10 °C/);assert.match(c.text,/1 mm/);assert.match(c.text,/7.2 km\/h \(not gusts\)/);assert.equal(c.facts.length,6);});
test('weather belongs to city-centre coordinates not arbitrary user payload',()=>{const d=forecast();d.geometry.coordinates[0]=0;assert.throws(()=>weatherCard(d,city,check,now),/IDENTITY/);d.geometry.coordinates[0]='not-a-number';assert.throws(()=>weatherCard(d,city,check,now),/IDENTITY/);});
test('missing hourly period, precipitation or wrong units block the forecast',()=>{for(const mutate of [d=>d.properties.timeseries.splice(2,1),d=>delete d.properties.timeseries[0].data.next_1_hours,d=>d.properties.meta.units.wind_speed='km/h']){const d=forecast();mutate(d);assert.throws(()=>weatherCard(d,city,check,now));}});
test('future or old forecast metadata cannot look fresh',()=>{for(const time of ['2026-12-01T00:00:00Z','2026-11-12T00:00:00Z']){const d=forecast();d.properties.meta.updated_at=time;assert.throws(()=>weatherCard(d,city,check,now),/AGE/);}});
test('foreign or duplicate Tube identities cannot enter another city briefing',()=>{assert.throws(()=>transportCards([...tube(),...tube()],check,now),/IDENTITY/);const d=tube();d[0].modeName='bus';assert.throws(()=>transportCards(d,check,now),/IDENTITY/);});
test('Tube status uses retrieval time not bogus line creation timestamp',()=>{const d=tube();d[0].modified='2000-01-01T00:00:00Z';const c=transportCards(d,check,now)[0];assert.equal(c.sourceUpdatedAt,null);assert.equal(c.checkedAt,check);assert.ok(c.facts[0].includes(d[0].lineStatuses[0].reason));});
test('future status periods do not become current notices',()=>{const d=tube();d[0].lineStatuses[0].validityPeriods=[{fromDate:'2026-11-15T00:00:00Z',toDate:'2026-11-16T00:00:00Z'}];assert.throws(()=>transportCards(d,check,now),/NO_CURRENT/);});
test('empty source differs from good service status',()=>{assert.throws(()=>transportCards([],check,now));const d=tube();d[0].lineStatuses[0].statusSeverity=10;d[0].lineStatuses[0].statusSeverityDescription='Good Service';assert.match(transportCards(d,check,now)[0].title,/TfL reports good service/);});
test('local response identity, temporal validity and origins are verified again in browser contract',()=>{assert.ok(currentLocalSnapshot(snap(),city,now));assert.equal(currentLocalSnapshot(snap(),london,now),false);for(const mutate of [s=>s.city.timezone='fake',s=>s.cards[0].sourceUrl='https://evil.test',s=>s.cards[0].sourceUrl=weatherUrl(london),s=>s.checkedAt='2020-01-01T00:00:00Z',s=>s.cards.push(s.cards[0]),s=>s.transportState='ready']){const s=snap();mutate(s);assert.equal(currentLocalSnapshot(s,city,now),false);}});
test('unchanged readings produce zero changes even with new verification timestamp',()=>{const a=snap(),b=structuredClone(a);b.checkedAt='2026-11-14T19:52:00Z';b.cards[0].checkedAt=b.checkedAt;assert.deepEqual(compareLocal(a,b),[]);});
test('comparison checks same forecast hour not a moving horizon',()=>{const a=snap(),b=structuredClone(a);b.cards[0].facts=b.cards[0].facts.slice(1).concat('2026-11-15T02:00:00Z | new hour');assert.deepEqual(compareLocal(a,b),[]);b.cards[0].facts[0]+=' changed';assert.equal(compareLocal(a,b).length,1);});
test('missing incident and different city never imply resolution',()=>{const a={...snap(),city:london,transportState:'ready',cards:transportCards(tube(),check,now)};assert.deepEqual(compareLocal(a,{...a,cards:[]}),[]);assert.deepEqual(compareLocal(a,snap()),[]);});
test('source cache coalesces concurrent requests and preserves original check time',async()=>{let calls=0;const cache=new LocalSourceCache(async()=>{calls++;return json({a:1},{Expires:new Date(now+3600000).toUTCString()});},()=>now);const [a,b]=await Promise.all([cache.read(weatherUrl(city),120000),cache.read(weatherUrl(city),120000)]);assert.equal(calls,1);assert.deepEqual(a,b);});
test('cache respects Expires and exact If-Modified-Since then revalidates 304',async()=>{let clock=now,calls=0;const modified='Sat, 14 Nov 2026 19:00:00 GMT';const cache=new LocalSourceCache(async(_u,i)=>{calls++;if(calls===1)return json({a:1},{Expires:new Date(now+300000).toUTCString(),'Last-Modified':modified});assert.equal(i.headers['If-Modified-Since'],modified);return new Response(null,{status:304});},()=>clock);await cache.read(weatherUrl(city),120000);clock+=240000;await cache.read(weatherUrl(city),120000);assert.equal(calls,1);clock+=61000;const r=await cache.read(weatherUrl(city),120000);assert.equal(calls,2);assert.equal(r.checkedAt,new Date(clock).toISOString());});
test('upstream failure cannot recycle expired data as new',async()=>{let clock=now,calls=0;const cache=new LocalSourceCache(async()=>{calls++;if(calls===1)return json({a:1});throw Error('DOWN');},()=>clock);await cache.read(weatherUrl(city),120000);clock+=120001;await assert.rejects(cache.read(weatherUrl(city),120000));await assert.rejects(cache.read(weatherUrl(city),120000),/BACKOFF/);assert.equal(calls,2);});
test('429 honors Retry-After without repeated traffic',async()=>{let calls=0;const cache=new LocalSourceCache(async()=>{calls++;return new Response('',{status:429,headers:{'Retry-After':'600'}});},()=>now);await assert.rejects(cache.read(weatherUrl(city),120000),/BACKOFF/);await assert.rejects(cache.read(weatherUrl(london),120000),/BACKOFF/);assert.equal(calls,1);});
test('arbitrary URLs, malformed JSON and oversized sources are rejected',async()=>{const cache=new LocalSourceCache(async()=>new Response('{',{headers:{'content-type':'application/json'}}),()=>now);await assert.rejects(cache.read('https://127.0.0.1/',0),/FORBIDDEN/);await assert.rejects(cache.read(weatherUrl(city),0));const big=new LocalSourceCache(async()=>new Response('x'.repeat(1_048_577),{headers:{'content-type':'application/json'}}),()=>now);await assert.rejects(big.read(weatherUrl(city),0),/TOO_LARGE/);});
test('one failed source does not erase an independently validated source',async()=>{const londonData=forecast();londonData.geometry.coordinates=[london.lon,london.lat,0];const good=new LocalSourceCache(async()=>json(londonData),()=>now),bad=new LocalSourceCache(async()=>{throw Error('DOWN');},()=>now);const s=await new LocalBriefingService(good,bad,()=>now).snapshot(london);assert.equal(s.state,'partial');assert.equal(s.weatherState,'ready');assert.equal(s.transportState,'unavailable');assert.equal(s.cards.length,1);});
test('unconnected local sources and source failures are different states',async()=>{const bad=new LocalSourceCache(async()=>{throw Error('DOWN');},()=>now);const s=await new LocalBriefingService(bad,bad,()=>now,{snapshot:async()=>({cards:[],coverage:[]})}).snapshot(city);assert.equal(s.state,'unavailable');assert.equal(s.transportState,'not-covered');assert.equal(s.cards.length,0);});
test('local UI avoids tracking and keeps provenance and explicit storage',()=>{const code=readFileSync('public/local-browser.js','utf8');assert.doesNotMatch(code,/innerHTML|watchPosition|setInterval|document\.cookie|localStorage|sessionStorage/);assert.match(code,/getCurrentPosition/);assert.match(code,/writeLocalMemory/);const h=readFileSync('public/iceo.html','utf8');assert.match(h,/not these local cards/);assert.match(h,/GeoNames/);});
test('multiple line statuses stay in one city card without losing notices',()=>{const d=tube();d[0].lineStatuses.push({statusSeverity:4,statusSeverityDescription:'Part Closure',reason:'No trains between A and B.',validityPeriods:[]});const c=transportCards(d,check,now);assert.equal(c.length,1);assert.match(c[0].title,/1 of 1/);assert.match(c[0].facts[0],/Severe Delays \/ Part Closure/);assert.match(c[0].facts[0],/No trains between A and B/);});
test('the operator returning good service is an explicit report change, not a missing-entry inference',()=>{const a={...snap(),city:london,transportState:'ready',cards:transportCards(tube(),check,now)};const d=tube();d[0].lineStatuses=[{statusSeverity:10,statusSeverityDescription:'Good Service',validityPeriods:[]}];const b={...a,cards:transportCards(d,check,now)};assert.equal(compareLocal(a,b).length,1);assert.match(compareLocal(a,b)[0],/TfL reports good service/);});
test('non-Latin first characters and complete local names search reviewed aliases',()=>{assert.ok(searchCities('東').some(c=>c.id==='1850147'));assert.equal(searchCities('東京')[0].id,'1850147');});
