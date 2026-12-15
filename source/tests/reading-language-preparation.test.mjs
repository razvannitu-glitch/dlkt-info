import test from 'node:test';
import assert from 'node:assert/strict';
import {ReadingLanguagePreparation,prepareReadingLanguage} from '../.build/src/iceo/reading-language-preparation.js';

const ro='Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.';
const summary='Locuitorii vor beneficia de servicii suplimentare de transport public în cadrul noului program de investiții.';
const en='The city council approved a new public transport plan after a lengthy debate on Tuesday.';
test('native, reviewed and cached translation consumers share one exact-field inference receipt',async()=>{
 let calls=0,release;
 const engine=new ReadingLanguagePreparation(()=>{calls++;return new Promise(resolve=>{release=resolve;});},()=>1000,4,1);
 const first=engine.confirm(ro,'ro'),second=engine.confirm(ro,'ro');
 assert.equal(first,second);await Promise.resolve();assert.equal(calls,1);
 assert.equal(await engine.confirm(en,'en'),false,'bounded inference admission');
 assert.equal(engine.confirm(ro,'ro'),first,'active evidence cannot be evicted');
 release(true);assert.equal(await first,true);assert.equal(await second,true);
 assert.equal(await engine.confirm(ro,'ro'),true);assert.equal(calls,1);
});
test('exact wording and locale bind receipts and partial pairs do not become complete',async()=>{
 const observed=[];
 const engine=new ReadingLanguagePreparation(async(value,locale)=>{observed.push([value,locale]);return locale==='ro'&&(value===ro||value===summary);});
 assert.deepEqual(await engine.fields(ro,summary,'ro'),['title','summary']);
 assert.deepEqual(await engine.fields(ro,en,'ro'),['title']);
 assert.deepEqual(await engine.fields(ro,ro+' ','ro'),['title']);
 assert.deepEqual(await engine.fields(ro,summary,'en'),[]);
 assert.deepEqual(await engine.fields(ro+' ',summary,'ro'),['summary']);
 assert.ok(Object.isFrozen(await engine.fields(ro,summary,'ro')));
 assert.equal(observed.filter(([value,locale])=>value===ro&&locale==='ro').length,1);
 assert.ok(observed.some(([value,locale])=>value===ro+' '&&locale==='ro'));
});
test('positive and inconclusive receipts expire independently; a failed model can recover',async()=>{
 let now=1000,calls=0;
 const engine=new ReadingLanguagePreparation(async()=>{calls++;if(calls===1)throw Error('model unavailable');return true;},()=>now,4,2);
 assert.equal(await engine.confirm(ro,'ro'),false);
 now+=29999;assert.equal(await engine.confirm(ro,'ro'),false);assert.equal(calls,1);
 now++;assert.equal(await engine.confirm(ro,'ro'),true);assert.equal(calls,2);
 now+=599999;assert.equal(await engine.confirm(ro,'ro'),true);assert.equal(calls,2);
 now++;assert.equal(await engine.confirm(ro,'ro'),true);assert.equal(calls,3);
});
test('untrusted locale, empty or oversized fields and invalid limits fail closed without inference',async()=>{
 let calls=0;const engine=new ReadingLanguagePreparation(async()=>{calls++;return true;},()=>1,2,1);
 for(const value of [null,undefined,123,{},' ','x'.repeat(12001)])assert.equal(await engine.confirm(value,'ro'),false);
 for(const locale of [null,undefined,123,{},'not-a-locale']){
  assert.equal(await engine.confirm(ro,locale),false);
  assert.deepEqual(await engine.fields(ro,summary,locale),[]);
 }
 assert.equal(calls,0);
 assert.throws(()=>new ReadingLanguagePreparation(async()=>true,()=>0,1,2),/ICEO2_LANGUAGE_LIMITS/);
 await engine.confirm(ro,'ro');await engine.confirm(summary,'ro');await engine.confirm(en,'en');await engine.confirm(ro,'ro');
 assert.equal(calls,4,'bounded settled entries can be replaced');
});
test('production verifier establishes real selected-language evidence and never combines a foreign summary into a complete pair',async()=>{
 assert.deepEqual(await prepareReadingLanguage(ro,summary,'ro'),['title','summary']);
 assert.deepEqual(await prepareReadingLanguage(ro,en,'ro'),['title']);
 assert.deepEqual(await prepareReadingLanguage(ro,ro,'ro'),['title']);
 assert.deepEqual(await prepareReadingLanguage(ro,summary,'en'),[]);
});
