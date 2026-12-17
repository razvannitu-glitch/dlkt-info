import test from 'node:test';
import assert from 'node:assert/strict';
import { cityJson } from '../.build/src/local/city-data.js';
import { eventCityProof } from '../.build/src/local/cities.js';
import { foldEventPlace, isEventCountryLabel, resolveEventCityProof, validEventCityProof } from '../.build/src/explore/event-city-identity.js';

// Exhaust all exact punctuated spellings in the pinned catalog. The literal
// full-city identity is allowed to give better evidence than an ambiguous
// parsed qualifier, but withholding the full proof must not create better
// evidence for another country or city. Compare the actual shared resolver
// (including spelling, casing, ISO/country qualifiers, and short-word guards).
test('all literal punctuated catalog aliases safely dominate any parsed qualifier interpretation',()=>{
 const raw=new Set();
 for(const row of JSON.parse(cityJson).rows)for(const label of [row[1],...row[9]])if(/[,()]/u.test(foldEventPlace(label)))raw.add(label);
 const distinct=new Set([...raw].map(foldEventPlace));assert.equal(distinct.size,324,'pinned punctuation vocabulary');
 const lookups=new Map();const lookup=label=>{const key=foldEventPlace(label);if(!lookups.has(key))lookups.set(key,eventCityProof(label));return lookups.get(key)};
 const cases=new Set([...raw,...[...raw].map(value=>value.toLocaleLowerCase('en')),...[...raw].map(value=>value.normalize('NFKC')),...distinct]);
 let checked=0,both=0;const failures=[];
 for(const label of cases){
  const exact=lookup(label);assert.ok(exact&&validEventCityProof(exact),label);
  if(isEventCountryLabel(label))continue; // literal country precedence is proof-independent
  const parentheses=/^([^(),]+)\s*\(([^()]+)\)$/u.exec(label.trim());
  const terms=(parentheses?[parentheses[1],...parentheses[2].split(',')]:label.split(',')).map(value=>value.trim());
  if(terms.length<2||terms.length>3||terms.some(value=>!value||/[()]/u.test(value)))continue;
  checked++;
  const full=resolveEventCityProof(exact,label,[]),parsed=resolveEventCityProof(lookup(terms[0]),terms[0],terms.slice(1));
  if(!parsed)continue;
  both++;
  // In terms of every possible reader city/country, parsed can at most
  // preserve the full tier or downgrade it. A parsed city refines nothing
  // except a literal city with that exact same identifier.
  if(!full||parsed.countryCode!==full.countryCode||parsed.cityId!==null&&parsed.cityId!==full.cityId)failures.push({label,full,parsed});
 }
 assert.ok(checked>100&&both>20,{checked,both});assert.deepEqual(failures,[]);
});
