import test from 'node:test';
import assert from 'node:assert/strict';
import {eventCityProof,findCity} from '../.build/src/local/cities.js';
import {pageItemEventTier,resolveSourceGeography} from '../.build/src/iceo/news-event-geography.js';

const bengaluru='1277333',pune='1259229',bucharest='683506',craiova='680332';
function check(title,id,expected,area){
 const city=findCity(id),source={kind:'global',card:{id:'b'.repeat(24),title,publisher:'Publisher',contentHash:'a'.repeat(64)}};
 const {tier,witness}=resolveSourceGeography(source,city,city.countryCode,area,eventCityProof);
 assert.equal(tier,expected,title+' in '+id);
 const item=witness?{...source,catalogCity:witness}:source;
 assert.equal(pageItemEventTier(item,city,city.countryCode,area),expected,'reader replay '+title);
 if(witness)assert.equal(pageItemEventTier({...item,catalogCity:{...witness,revision:'c'.repeat(64)}},city,city.countryCode,area),null);
}

test('municipal decisions identify the actual city even without a city feed',()=>{
 for(const title of [
  'Building plan approvals in Bengaluru to be processed in 2 hours',
  'B-SMILE invites tenders for white-topping 158 km of roads across Bengaluru',
  'SIR: Bengaluru’s electoral rolls cut by over 40%',
  'Private transport associations to stage protest in Bengaluru on December 19; women drivers to lead broom agitation',
  'BMRCL clarifies Bengaluru metro’s revised 230-minute journey time limit',
 ]){
  check(title,bengaluru,'local');check(title,pune,'national');check(title,bucharest,'international');
 }
 const restriction='Mumbai Police prohibit drones, paragliders and kites ahead of Amit Shah’s visit';
 check(restriction,'1275339','local');check(restriction,bengaluru,'national');check(restriction,bucharest,'international');
 check('Lyon lance une application pour le stationnement','2996944','local');
 check('București lanza una aplicación para el transporte público',bucharest,'local');
 check('București lança um aplicativo para o transporte público',bucharest,'local');
 check('Building permits in Pune to be processed in 12 days',pune,'local');
 check('Public works department invites bids for resurfacing 12 km of roads in Chennai',bengaluru,'national');
 check('Council invites tenders for repairing 22 km of roads in Tokyo','1850147','local');
});

test('district expropriations and municipal service announcements retain municipal jurisdiction',()=>{
 const district='Exproprieri cu scandal în Sectorul 3 din București. Familii revoltate pentru că vor pierde o parte din curți: „Nu vrem despăgubiri!”';
 check(district,bucharest,'local');check(district,craiova,'national');check(district,bucharest,'neighborhood','Sector 3');
 check(district,bucharest,'local','Sector 4');check(district,pune,'international');
 const app='Bucureștiul va avea o aplicație unică pentru parcări, transport, sesizări și evenimente sportive și culturale';
 check(app,bucharest,'local');check(app,craiova,'national');
 check('Municipiul Craiova va avea o aplicație pentru parcări și transport',craiova,'local');
 check('Bucharest launches an app for public transport and parking',bucharest,'local');
 check('Chennai launches a new app for parking',bengaluru,'national');
});

test('no inferred location from speculation, clubs, other cities or unbound decisions',()=>{
 for(const title of [
  'Bucureștiul ar putea avea o aplicație pentru turiști și localnici',
  'Exproprieri în Sectorul 3 din București. Familii revoltate de un zvon infirmat',
  'Exproprieri în Sectorul 3 din București. Familii revoltate după ce autoritățile au negat informația',
  'Exproprieri în Sectorul 3 din București. Familii revoltate de simulare',
  'Exproprieri în Sectorul 3 din București. Familii revoltate: „Este o știre falsă!”',
  'Exproprieri lângă București', 'Exproprieri în Sectorul 3 din București și la Iași',
  'ISL: Perovic helps Bengaluru preserve unbeaten run',
  'Bengaluru announces an app for tourists in Pune',
  'Building permits in Bengaluru might be processed in 2 days',
  'Building permits in Bengaluru to be processed in 2 days?', 'Officials from Bengaluru visit Pune','Mumbai Police prohibit drones in Pune',
  'No building plan approvals in Bengaluru to be processed in 2 hours',
  'No one invites bids for repairing 12 km of roads across Bengaluru',
  'Council invites bids for repairing 22 km of roads near Bengaluru',
  'Transport associations to stage protest in Bengaluru on December 19; another rally in Pune',
  'Building permits in Paris to be processed in 2 days', 'Pune metro considers a new terminal in Bengaluru'
 ])for(const city of [bengaluru,bucharest])check(title,city,'international');
});
