import{test,before,after}from'node:test';import assert from'node:assert/strict';import{createServer}from'node:http';import{once}from'node:events';
import{coarseLocationRequest}from'../.build/src/local/startup.js';
import{handlePlaces}from'../.build/api/places.js';import{handleLocal}from'../.build/api/local.js';
import{LOCALES,resolveLocale,localeFromPreference}from'../.build/src/i18n/locale.js';
import{listCountries,findCity,suggestCity}from'../.build/src/local/cities.js';
import{initializeCurrentCity,currentCountryHint}from'../.build/src/local/startup.js';
import{newsEditionSession,newsEditionPageQuery,matchesNewsEditionContext}from'../.build/src/iceo/news-edition-context.js';
let server,base,calls=0;
before(async()=>{server=createServer(async(req,res)=>{try{if(req.url.startsWith('/api/places'))await handlePlaces(req,res);else await handleLocal(req,res,{snapshot:async city=>{calls++;return{version:'dlkt-local-1',city,checkedAt:new Date().toISOString(),state:'unavailable',weatherState:'unavailable',transportState:'not-covered',cards:[]};}});}catch{res.statusCode=500;res.end('unexpected');}}).listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;});
after(()=>new Promise(resolve=>server.close(resolve)));
const post=data=>fetch(base+'/api/places',{method:'POST',headers:{Origin:base,'Content-Type':'application/json','X-DLKT-Info-Request':'local-place-1'},body:JSON.stringify(data)});
test('city search returns canonical labelled candidates and no-cache hint',async()=>{const r=await fetch(base+'/api/places?q=B');const d=await r.json();assert.equal(r.status,200);assert.ok(d.cities.length>0&&d.cities.length<=8);assert.ok(d.cities.every(c=>c.country&&c.region&&c.id));assert.match(r.headers.get('cache-control'),/private, no-store/);});
test('malformed or duplicate query parameters cannot trigger arbitrary lookup',async()=>{for(const q of ['?q=B&q=C','?url=https://evil.test','?q='+('a'.repeat(101)),'?city=683506&x=1','']){assert.equal((await fetch(base+'/api/places'+q)).status,400);}});
test('unknown canonical city returns 404 rather than changing cities',async()=>{assert.equal((await fetch(base+'/api/places?id=000000000')).status,404);const prior=calls;assert.equal((await fetch(base+'/api/local?city=000000000')).status,404);assert.equal(calls,prior);});
test('location hint is only an estimate even when platform headers match',async()=>{const r=await fetch(base+'/api/places?hint=1',{headers:{'x-vercel-ip-city':'Bucharest','x-vercel-ip-country':'RO'}});const d=await r.json();assert.equal(d.city.id,'683506');assert.equal(d.estimated,true);assert.match(r.headers.get('cache-control'),/no-store/);});
test('malformed location hint does not break manual city search',async()=>{const r=await fetch(base+'/api/places?hint=1',{headers:{'x-vercel-ip-city':'%ZZ','x-vercel-ip-country':'RO'}});assert.equal(r.status,200);assert.equal((await r.json()).city,null);});
test('coarse current coordinates give suggestions without storing or returning coordinates of the user',async()=>{const r=await post({lat:44.43,lon:26.11,accuracy:100,timestamp:Date.now()});const d=await r.json();assert.equal(r.status,200);assert.ok(d.nearby.some(r=>r.city.id==='683506'));assert.equal(d.estimated,true);assert.equal(d.lat,undefined);assert.equal(r.headers.get('set-cookie'),null);});
test('location POST requires same origin and explicit request marker',async()=>{for(const headers of [{Origin:'https://evil.test','X-DLKT-Info-Request':'local-place-1'},{Origin:base}]){const r=await fetch(base+'/api/places',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:'{}'});assert.equal(r.status,403);}});
test('old, future, inaccurate, out-of-range and extra location fields are rejected',async()=>{const source={lat:44.43,lon:26.11,accuracy:100,timestamp:Date.now()};for(const change of [{timestamp:Date.now()-130000},{timestamp:Date.now()+60000},{accuracy:6000},{lat:100},{url:'https://evil.test'},{lon:null}])assert.equal((await post({...source,...change})).status,400);});
test('local forecast endpoint accepts only canonical city and never arbitrary lat/lon or source URLs',async()=>{const before=calls;for(const q of ['?lat=44&lon=26','?city=683506&city=2643743','?url=https://api.met.no','?city=683506&lat=44',''])assert.equal((await fetch(base+'/api/local'+q)).status,400);assert.equal(calls,before);});
test('unsupported methods are denied before reading or collecting data',async()=>{for(const path of ['/api/local?city=683506','/api/places?q=B'])assert.equal((await fetch(base+path,{method:'DELETE'})).status,405);});
test('source failure remains explicit and retry cache is short',async()=>{const r=await fetch(base+'/api/local?city=683506');const d=await r.json();assert.equal(r.status,200);assert.equal(d.state,'unavailable');assert.equal(d.cards.length,0);assert.match(r.headers.get('cache-control'),/s-maxage=15/);});


test('Explore country catalog and native city aliases are public bounded reference metadata',async()=>{
 const countryResponse=await fetch(base+'/api/places?countries=1');const catalog=await countryResponse.json();
 assert.equal(countryResponse.status,200);assert.equal(countryResponse.headers.get('set-cookie'),null);
 assert.ok(catalog.countries.length>150&&catalog.countries.length<=300);
 assert.ok(catalog.countries.some(country=>country.code==='JP'&&country.name==='Japan'));
 assert.equal(new Set(catalog.countries.map(country=>country.code)).size,catalog.countries.length);
 const place=await fetch(base+'/api/places?id=2988507');const value=await place.json();
 assert.equal(value.cities[0].id,'2988507');assert.ok(value.cityAliases.length<=32);assert.ok(value.cityAliases.includes('パリ'));assert.equal(value.cityAliases.includes('ハリ'),false);
 assert.equal((await fetch(base+'/api/places?countries=1&country=JP')).status,400);
});

test('an approximate country can choose the language even when no catalog city matches',async()=>{
 const r=await fetch(base+'/api/places?hint=1',{headers:{'x-vercel-ip-city':'No matching catalog city','x-vercel-ip-country':'RO'}});
 const value=await r.json();assert.equal(r.status,200);assert.equal(value.city,null);assert.equal(value.countryCode,'RO');assert.equal(value.estimated,true);
 assert.equal(r.headers.get('set-cookie'),null);assert.match(r.headers.get('cache-control'),/private, no-store/);
 for(const code of ['ZZ','ro','RO/EN']){
  const invalid=await fetch(base+'/api/places?hint=1',{headers:{'x-vercel-ip-city':'Bucharest','x-vercel-ip-country':code}});
  const hint=await invalid.json();assert.equal(hint.countryCode,null);assert.equal(hint.city,null);
 }
});

test('location POST rejects uncertainty introduced by rounding without rejecting an already coarse valid fix',async()=>{
 const timestamp=Date.now();
 for(const input of [
  {lat:44.4349,lon:26.1049,accuracy:4990,timestamp},
  {lat:44.4349,lon:26.1049,accuracy:5000,timestamp},
 ]){
  const response=await post(input);assert.equal(response.status,400);
  assert.deepEqual(await response.json(),{error:'LOCATION_NOT_PRECISE_OR_CURRENT'});
  assert.equal(response.headers.get('set-cookie'),null);
 }
 for(const accuracy of [4990,5000]){
  const response=await post({lat:44,lon:26,accuracy,timestamp});
  assert.equal(response.status,200);assert.equal((await response.json()).estimated,true);
 }
});

test('browser-coarsened and server-coarsened positions yield the same bounded candidate response',async()=>{
 const timestamp=Date.now(),input={lat:44.43234567,lon:26.10634567,accuracy:75,timestamp};
 const coarse=coarseLocationRequest(input.lat,input.lon,input.accuracy,timestamp,timestamp);assert.ok(coarse);
 const original=await post(input),rounded=await post(coarse);
 assert.equal(original.status,200);assert.equal(rounded.status,200);
 const a=await original.json(),b=await rounded.json();assert.deepEqual(a,b);
 assert.deepEqual(Object.keys(b).sort(),['estimated','nearby','scope']);
 assert.ok(b.nearby.some(row=>row.city.id==='683506'));assert.equal(b.estimated,true);
 assert.match(rounded.headers.get('cache-control'),/private, no-store/);assert.equal(rounded.headers.get('set-cookie'),null);
});

test('the IP region hint is country-bound, optional, and works without a recognized city',async()=>{
 for(const [country,region,wanted] of [
  ['CA','QC','QC'],['CH','TI','TI'],['IN','TN','TN'],['IN','AP','AP'],['IN','WB','WB'],
  ['RO','QC',undefined],['CA','TI',undefined],['CH','FR',undefined],['CA','qc',undefined],
  ['CA','CA-QC',undefined],['ZZ','QC',undefined],
 ]){
  const response=await fetch(base+'/api/places?hint=1',{headers:{'x-vercel-ip-country':country,'x-vercel-ip-country-region':region}});
  assert.equal(response.status,200);
  const hint=await response.json();
  assert.equal(hint.city,null);
  assert.equal(hint.countryCode,country==='ZZ'?null:country);
  assert.equal(hint.languageRegion,wanted);
  assert.match(response.headers.get('cache-control'),/private, no-store/);
 }
});


/** Exhaust the actual configured country catalog with the real hint endpoint
 * and all shipped reader-language choices. These are controlled connection
 * headers; they do not establish real worldwide IP precision or news supply. */
test('all catalog countries retain country-only geography through every supported reading-language choice',async()=>{
 const catalog=listCountries(),now=Date.parse('2026-12-12T12:00:00Z'),url='https://www.dlkt.info/';
 assert.ok(catalog.length>150&&catalog.length<=300);assert.equal(LOCALES.length,30);
 let combinations=0;
 for(const {code} of catalog){
  const res=await fetch(base+'/api/places?hint=1',{headers:{'x-vercel-ip-country':code}});
  assert.equal(res.status,200,code);assert.equal(res.headers.get('set-cookie'),null);
  const hint=await res.json();
  assert.deepEqual(hint,{city:null,countryCode:code,estimated:true},code);
  const country=currentCountryHint({countryCode:hint.countryCode,estimated:true},null);
  assert.equal(country,code);
  const automatic=resolveLocale(url,['en-US'],{countryCode:country});
  assert.equal(localeFromPreference(automatic),automatic);
  const languages=[automatic,...LOCALES.map(value=>value.code)];
  for(const language of languages){
   const chosen=resolveLocale(url,['en-US'],{countryCode:country,manualLocale:language});
   assert.equal(chosen,language);
   const session=newsEditionSession({language:chosen,cityId:null,countryCode:country,geographicHome:true,sourceScope:'all',filter:'all',period:'recent',pageLease:true},now);
   assert.ok(session,code+':'+language);
   const query=newsEditionPageQuery(session.context,null);
   assert.equal(query.get('lang'),language);assert.equal(query.get('country'),code);
   assert.equal(query.get('geographicHome'),'3');assert.equal(query.get('sourceScope'),'all');
   assert.equal(query.get('city'),null);assert.equal(query.get('neighborhood'),null);assert.equal(query.get('cityConfirmed'),null);
   const receipt={language,cityId:null,countryCode:code,filter:'all',period:'recent',sourceScope:'all'};
   assert.equal(matchesNewsEditionContext(receipt,session.context),true);
   assert.equal(matchesNewsEditionContext({...receipt,countryCode:code==='RO'?'JP':'RO'},session.context),false);
   assert.equal(matchesNewsEditionContext({...receipt,language:language==='ro'?'ja':'ro'},session.context),false);
   combinations++;
  }
 }
 assert.equal(combinations,catalog.length*31);
});

test('estimated cities across continental regions remain country-bound when all thirty reading preferences change',async()=>{
 const fixtures=[['683506','RO'],['1850147','JP'],['6167865','CA'],['3688689','CO'],['2253354','SN'],['2147714','AU']];
 const now=Date.parse('2026-12-12T12:00:00Z');
 for(const [id,code] of fixtures){
  const city=findCity(id);assert.ok(city);assert.equal(city.countryCode,code);
  const res=await fetch(base+'/api/places?hint=1',{headers:{'x-vercel-ip-country':code,'x-vercel-ip-city':encodeURIComponent(city.name)}});
  assert.equal(res.status,200);const hint=await res.json();
  // Exact aliases may be ambiguous in the underlying catalog. This case must
  // stay country-only rather than silently choose the most populated city.
  const resolved=suggestCity(city.name,code);
  assert.deepEqual(hint.city,resolved);assert.equal(hint.countryCode,code);
  const selected=[];
  const status=await initializeCurrentCity({readHint:async()=>hint,maySelect:()=>true,select:async value=>selected.push(value)});
  assert.equal(status,resolved?'selected':'unavailable');assert.deepEqual(selected,resolved?[resolved]:[]);
  if(!resolved)continue;
  for(const {code:language} of LOCALES){
   const session=newsEditionSession({language,city:resolved,cityId:resolved.id,countryCode:code,cityConfirmed:false,geographicHome:true,sourceScope:'all',filter:'all',period:'recent',pageLease:true},now);
   assert.ok(session);
   const query=newsEditionPageQuery(session.context,'opaque-cursor');
   assert.equal(query.get('country'),code);assert.equal(query.get('city'),resolved.id);assert.equal(query.get('lang'),language);
   assert.equal(query.get('cityConfirmed'),null);assert.equal(query.get('neighborhood'),null);
   assert.equal(query.get('geographicHome'),'3');assert.equal(query.get('sourceScope'),'all');
   assert.equal(query.get('cursor'),'opaque-cursor');
   const receipt={language,cityId:resolved.id,countryCode:code,filter:'all',period:'recent',sourceScope:'all'};
   assert.equal(matchesNewsEditionContext(receipt,session.context),true);
   assert.equal(matchesNewsEditionContext({...receipt,cityConfirmed:true},session.context),false);
  }
  const rejected=[];
  assert.equal(await initializeCurrentCity({readHint:async()=>({...hint,countryCode:code==='RO'?'JP':'RO'}),maySelect:()=>true,select:async value=>rejected.push(value)}),'unavailable');
  assert.deepEqual(rejected,[]);
 }
});
