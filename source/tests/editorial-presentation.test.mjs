import test from 'node:test';
import assert from 'node:assert/strict';
import {editorialCardPresentation,compactEditionStatus} from '../.build/src/iceo/editorial-presentation.js';
import {readingCard} from '../.build/src/iceo/reader.js';
import {LOCALES,t} from '../.build/src/i18n/locale.js';

const now=Date.parse('2026-11-21T12:00:00Z');
const base={id:'presentation-fixture',identity:'fixture:editorial',title:'A controlled headline',kind:'publication',topic:'world',publisher:'Fixture publisher',sourceUrl:'https://example.com/article',sourceIds:['news-world'],date:'2026-11-21T10:00:00Z',dateLabel:'Published',observedAt:'2026-11-21T11:00:00Z',sourceState:'verified',contentHash:'a'.repeat(64),attribution:'Fixture attribution',boundary:'Fixture boundary'};
const present=(patch={},saved=false)=>editorialCardPresentation(readingCard({...base,...patch},now),saved);

test('ordinary listing boilerplate moves to details while the complete headline remains visible',()=>{
 const title='A very long controlled original headline with its important qualification intact. '.repeat(4);
 const result=present({title});
 assert.equal(result.headline,title);assert.equal(result.kindLabel,'');assert.equal(result.visibleContext,null);
 assert.match(result.detailContext,/publisher listing/);assert.equal(result.originalTitleInDetails,false);
});
test('a publisher excerpt remains visible and attributed without inventing a summary',()=>{
 const result=present({summary:'The exact publisher excerpt supplied by the fixture.'});
 assert.equal(result.visibleContext,'The exact publisher excerpt supplied by the fixture.');
 assert.equal(result.kindLabel,'From the publisher');assert.equal(result.detailContext,null);
});
test('saved and stale identities remain visible',()=>{
 const result=present({sourceState:'stale'},true);
 assert.match(result.kindLabel,/Saved copy/);assert.match(result.kindLabel,/Older source check/);
});
test('an awarded contract with a future date cannot look like an open invitation',()=>{
 const result=present({kind:'procurement-notice',title:'Contract award notice: Controlled contract',deadline:'2027-01-20'});
 assert.match(result.kindLabel,/Contract awarded/);assert.match(result.visibleContext,/not an invitation to apply/);
});
test('legal document semantics and consolidation date meaning remain visible',()=>{
 const result=present({kind:'legal-document',identity:'celex:02020R0001-20261121',title:'Controlled consolidated legal text',dateLabel:'Document date'});
 assert.equal(result.kindLabel,'Consolidated text');assert.match(result.visibleContext,/does not mean a new law/);
});
test('source-specific product, regulatory and cyber-security limits remain visible',()=>{
 for(const [source,pattern] of [['govuk-products',/United Kingdom.*model, batch/],['fda-news',/United States.*country/],['ncsc-news',/United Kingdom.*not a personal breach check/]]){
  assert.match(present({sourceIds:[source]}).safetyNote,pattern);
 }
 assert.equal(present().safetyNote,null);
});
const status={state:'ready',count:30,continuation:61,editionTime:'18:32',refreshing:false,refreshFailed:false,partial:false,updates:0};
test('edition status is compact and describes edition generation, not an article-level source check',()=>{
 for(const {code} of LOCALES){
  const tr=(key,params)=>t(code,key,params),base=[tr('matchingStories',{count:30}),tr('homeEditionGenerated',{time:'18:32'})];
  assert.equal(compactEditionStatus(status,tr),base.join(' · '),code);
  assert.equal(compactEditionStatus({...status,updates:2},tr),[...base,tr('homeUpdateCount',{count:2})].join(' · '),code);
 }
});
test('failed refresh takes priority over refreshing and retains edition time and partial coverage',()=>{
 for(const {code} of LOCALES){
  const tr=(key,params)=>t(code,key,params);
  const result=compactEditionStatus({...status,refreshFailed:true,refreshing:true,partial:true},tr);
  assert.ok(result.includes(tr('homeEditionGenerated',{time:'18:32'})),code);
  assert.ok(result.includes(tr('refreshUnavailable')),code);assert.ok(result.includes(tr('partialCoverage')),code);
  assert.equal(result.includes(tr('checkingUpdates')),false,code);
 }
});
test('loading, failed acquisition and successful empty results remain distinct in every locale',()=>{
 for(const {code} of LOCALES){
  const tr=(key,params)=>t(code,key,params);
  assert.equal(compactEditionStatus({...status,state:'pending',count:0,continuation:0},tr),tr('loadingStories'),code);
  assert.equal(compactEditionStatus({...status,state:'unavailable',count:0},tr),[tr('storiesUnavailable'),tr('refreshHint')].join(' '),code);
  assert.equal(compactEditionStatus({...status,state:'empty',count:0,continuation:0,editionTime:null,updates:2},tr),[tr('matchingStories',{count:0}),tr('partialCoverage'),tr('homeUpdateCount',{count:2})].join(' · '),code);
  assert.ok(compactEditionStatus({...status,count:0,continuation:1},tr).startsWith(tr('matchingStories',{count:1})),code);
 }
});
test('refresh with retained stories keeps the count, edition time, coverage and pending updates',()=>{
 for(const {code} of LOCALES){
  const tr=(key,params)=>t(code,key,params);
  const manual=compactEditionStatus({...status,state:'pending',refreshing:true,partial:true,updates:2},tr);
  assert.equal(manual,[tr('matchingStories',{count:30}),tr('homeEditionGenerated',{time:'18:32'}),tr('checkingUpdates'),tr('partialCoverage'),tr('homeUpdateCount',{count:2})].join(' · '),code);
  const automatic=compactEditionStatus({...status,state:'pending',refreshing:false,partial:true},tr);
  assert.equal(automatic,[tr('matchingStories',{count:30}),tr('homeEditionGenerated',{time:'18:32'}),tr('partialCoverage')].join(' · '),code);
 }
});
