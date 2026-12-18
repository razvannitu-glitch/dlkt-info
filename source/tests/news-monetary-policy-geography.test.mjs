import test from 'node:test';
import assert from 'node:assert/strict';
import * as server from '../.build/src/iceo/news-event-geography.js';
import * as browser from '../public/news-event-geography.js';

// Actual original headline, observed in the published Tokyo Home edition
// on 18 Dec 2026 (epoch 16872, revision 16192); country Explore was empty.
// Other headlines are controlled grammatical cases, not historical claims.
const tokyo={id:'1850147',name:'Tokyo',countryCode:'JP',country:'Japan',region:'Tokyo',lat:35.6895,lon:139.6917,timezone:'Asia/Tokyo'};
const original=(title,publisher='Foreign Daily')=>({kind:'global',card:{id:'2b1438de7b5de94837b42db0',contentHash:'c2bc4361804ae67176b3561878ecc141c66a9663df31e6b30805b3ad9dec2dae',title,publisher}});
const actual=original("Japan's central bank raises benchmark interest rate in bid to stabilise inflation marking new 31-year high",'Euronews');
const titles=[
 [actual,'JP'],
 [original("Canada’s central bank cuts its policy interest rate by 25 basis points"),'CA'],
 [original("Central bank of Romania holds the benchmark interest rate"),'RO'],
 [original("Brazil's central bank lowers interest rates to 10.5 percent"),'BR'],
 [original("South Korea's central bank raised its key interest rate by 0.25 percentage points"),'KR'],
 [original("New Zealand's central bank keeps the base interest rate"),'NZ'],
 [original("Singapore's central bank reduced its policy interest rate"),'SG'],
 [original("Japan's central bank raises interest rates — Reuters"),'JP'],
];
const negative=[
 "Japan's central bank raises benchmark interest rate?",
 "Japan's central bank may raise benchmark interest rate",
 "Japan's central bank will raise benchmark interest rate",
 "Japan's central bank denies raising benchmark interest rate",
 "Japan's central bank did not raise benchmark interest rate",
 "Japan's central bank says it raises benchmark interest rate",
 "Analysts discuss how Japan's central bank raises benchmark interest rate",
 "Simulation: Japan's central bank raises benchmark interest rate",
 "Japan's central bank raises benchmark interest rate in a simulation",
 "Japan's central bank raises benchmark interest rate compared with Canada",
 "Japan's central bank raises benchmark interest rate, Canada cuts rates",
 "Japan's central bank raises benchmark interest rate; report of the decision is false",
 "Japan's central bank raises benchmark interest rate according to a fictional report",
 "Japan's central bank raises funds for schools",
 "Japan's central bank subsidiary raises interest rates",
 "Tokyo's central bank raises benchmark interest rate",
 "Georgia's central bank raises benchmark interest rate", // guarded ambiguous national label
 "Japan's central bank raises benchmark interest rate for a subsidiary in France",
];
const check=(source,city,country,expected)=>{
 for(const entry of [server,browser]){
  assert.equal(entry.newsSourceEventTier(source,city,country),expected,source.card.title+' legacy '+country);
  const resolved=entry.resolveSourceGeography(source,city,country,undefined,()=>null);
  assert.deepEqual(resolved,{tier:expected,witness:null},source.card.title+' resolved '+country);
  assert.equal(entry.pageItemEventTier(source,city,country),expected,source.card.title+' replay '+country);
 }
};
test('explicit national monetary decisions enter the country package independent of publisher and selected city',()=>{
 for(const [source,country] of titles){
  check(source,null,country,'national');
  check(source,null,country==='JP'?'CA':'JP','international');
 }
 check(actual,tokyo,'JP','national'); // national not Tokyo-local
 check(actual,null,null,'international'); // World has no country jurisdiction
 check(original("Tokyo's central bank raises interest rate"),null,null,'international');
});
test('policy forecasts, simulations, comparisons, other acts and ambiguous places do not fabricate jurisdiction',()=>{
 for(const title of negative)check(original(title),null,title.startsWith('Georgia')?'GE':'JP','international');
});
