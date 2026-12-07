import test from 'node:test';
import assert from 'node:assert/strict';
import {assertDefaultDiscoveries} from '../scripts/qa-live-reader.mjs';
import {assertBucharestLanguageJourney} from '../scripts/reader-language-evidence.mjs';

const commit='a'.repeat(40);
const context={cityId:'683506',countryCode:'RO',sourceScope:'all',filter:'all',period:'recent'};
const source='https://source.example/bucharest';
const fixture={
 commit,context,epoch:'123',revision:42,cards:[
  {kind:'news',id:'bridge-works',story:'event:bridge',source,copy:{
   ro:{title:'Lucrari la pod',summary:'Banda dreapta este inchisa.'},
   fr:{title:'Travaux sur le pont',summary:'La voie de droite est fermée.'},
  }},
  {kind:'discovery',id:'archived-map',source:'https://source.example/map',copy:{
   ro:{title:'Harta orasului',summary:'Arhiva publica poate fi consultata.',afterNews:7},
  }},
 ]};
function snapshot(locale){
 const [article,discovery]=fixture.cards;
 const stream=[{kind:'news',id:article.id,key:'bridge',domStory:article.story,source,copyVisible:true,...article.copy[locale]}];
 const discoveries=locale==='ro'?[{kind:'discovery',id:discovery.id,source:discovery.source,copyVisible:true,...discovery.copy.ro}]:[];
 return {state:{locale,pickerLocale:locale,stream,discoveries,extraDiscoveries:0},
  page:{selection:'browse',epoch:fixture.epoch,revision:fixture.revision,context:{...context,language:locale},
   items:[{key:'bridge',id:article.id,domStory:article.story,urls:[source]}]}};
}
const journey=()=>['ro','fr','ro'].map(snapshot);
const verify=(legs,manifest=fixture,receipt={gitCommitSha:commit})=>assertBucharestLanguageJourney(legs,manifest,receipt);

test('checks both reader fields, same event and source, and excludes discoveries without French text',()=>{
 assert.deepEqual(verify(journey()),[
  {locale:'ro',news:1,discoveries:1},{locale:'fr',news:1,discoveries:0},{locale:'ro',news:1,discoveries:1},
 ]);
});

test('correct UI and old cadence can pass despite original fallback; reader language proof fails',()=>{
 const fallback={...snapshot('ro').state.discoveries[0],format:'useful',visible:true,part:'knowledge',label:'Useful'};
 const before=journey();
 const [article]=fixture.cards;
 // Prior smoke sees a correct cadence and the very same fallback as its catalogue expectation.
 assert.doesNotThrow(()=>assertDefaultDiscoveries({stream:Array(7),discoveries:[fallback],cards:8,extraDiscoveries:0},[fallback],false));
 before[1].state.stream[0].title=article.copy.ro.title;
 assert.throws(()=>verify(before),/LIVE_LANGUAGE_TITLE/);
 before[1].state.stream[0].title=article.copy.fr.title;
 before[1].state.discoveries.push(fallback);
 assert.throws(()=>verify(before),/LIVE_LANGUAGE_UNREVIEWED_CARD/);
});

test('rejects summary-only fallback, title-only card and invisible wording',()=>{
 for(const patch of [{summary:'The right lane is closed.'},{summary:''},{copyVisible:false}]){
  const legs=journey();
  Object.assign(legs[1].state.stream[0],patch);
  assert.throws(()=>verify(legs),/LIVE_LANGUAGE_(SUMMARY|COPY_HIDDEN)/);
 }
});

test('rejects false positive after a city, event, source, edition or release change',()=>{
 for(const [object,field,newValue,code] of [
  ['context','cityId','3169070','CONTEXT_cityId'],['page','revision',43,'REVISION'],
  ['page','epoch','124','EPOCH'],['stream','domStory','event:unrelated','STORY'],
  ['stream','source','https://invalid.example/','SOURCE'],
 ]){
  const legs=journey(),{page,state}=legs[1];
  ({context:page.context,page,stream:state.stream[0]})[object][field]=newValue;
  assert.throws(()=>verify(legs),new RegExp('LIVE_LANGUAGE_'+code));
 }
 assert.throws(()=>verify(journey(),fixture,{gitCommitSha:'b'.repeat(40)}),/LIVE_LANGUAGE_COMMIT/);
});

test('rejects missing cards, empty editions, no audited bilingual story and a wrong return locale',()=>{
 const empty=journey();empty[1].state.stream.length=0;
 assert.throws(()=>verify(empty),/LIVE_LANGUAGE_EMPTY/);
 const missing=journey();missing[2].state.discoveries.length=0;
 assert.throws(()=>verify(missing),/LIVE_LANGUAGE_COVERAGE/);
 const noEvidence=structuredClone(fixture);delete noEvidence.cards[0].copy.fr;
 assert.throws(()=>verify(journey(),noEvidence),/LIVE_LANGUAGE_NO_DISTINCT_BILINGUAL_WITNESS/);
 const wrongLocale=journey();wrongLocale[2].state.locale='fr';
 assert.throws(()=>verify(wrongLocale),/LIVE_LANGUAGE_UI/);
});

test('rejects a delivered news item missing from both the DOM and the comparison file',()=>{
 const legs=journey();
 const page=legs[1].page;
 page.items.push({key:'missing',id:'missing',domStory:'event:missing',urls:['https://source.example/missing']});
 assert.throws(()=>verify(legs),/LIVE_LANGUAGE_NEWS_ORDER_OR_COVERAGE/);
});

test('rejects a DOM order different from the delivered first-page order',()=>{
 const legs=journey(),manifest=structuredClone(fixture);
 const extra={kind:'news',id:'tram-work',story:'event:tram',source:'https://source.example/tram',
  copy:{fr:{title:'Travaux sur le tramway',summary:'Le service reprend demain.'}}};
 manifest.cards.push(extra);
 const {page,state}=legs[1];
 page.items.push({key:'tram',id:extra.id,domStory:extra.story,urls:[extra.source]});
 const visible={kind:'news',id:extra.id,key:'tram',domStory:extra.story,source:extra.source,copyVisible:true,...extra.copy.fr};
 state.stream.push(visible);
 assert.doesNotThrow(()=>verify(legs,manifest));
 state.stream.reverse();
 assert.throws(()=>verify(legs,manifest),/LIVE_LANGUAGE_NEWS_ORDER_OR_COVERAGE/);
});

test('rejects duplicate delivered continuation keys even when the cards have distinct IDs',()=>{
 const legs=journey(),manifest=structuredClone(fixture);
 const extra={kind:'news',id:'tram-work',story:'event:tram',source:'https://source.example/tram',
  copy:{fr:{title:'Travaux sur le tramway',summary:'Le service reprend demain.'}}};
 manifest.cards.push(extra);
 const {page,state}=legs[1];
 page.items.push({key:'bridge',id:extra.id,domStory:extra.story,urls:[extra.source]});
 state.stream.push({kind:'news',id:extra.id,key:'bridge',domStory:extra.story,source:extra.source,copyVisible:true,...extra.copy.fr});
 assert.throws(()=>verify(legs,manifest),/LIVE_LANGUAGE_DUPLICATE_DELIVERED_KEY/);
});
