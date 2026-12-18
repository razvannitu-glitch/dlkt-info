import test from 'node:test';
import assert from 'node:assert/strict';
import {groupStories,storyThreadKey} from '../.build/src/iceo/story-grouping.js';
import {groupStories as browserGroups,storyThreadKey as browserKey} from '../public/story-grouping.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {article,epoch,CorpusMemoryStore,hash} from './fixtures/news-corpus.mjs';

const NOW=Date.parse('2026-11-24T00:16:00.000Z');
const observed={
 title:'Donegal: Pedestrian in his 40s dies in road crash',
 date:'2026-11-23T08:50:10.599Z',
 path:'/news/articles/crgj38le4dz9o',
};
function report(host='www.bbc.com',extra={}){
 const sourceUrl='https://'+host+observed.path;
 const card={...article(1800,{now:NOW}),sourceUrl,identity:sourceUrl,publisher:'BBC',title:observed.title,date:observed.date,
  topic:'other',sourceIds:['news-unclassified'],attribution:'Source: BBC. Open the original publication.',...extra};
 card.id=hash(card.sourceUrl).slice(0,24);card.contentHash=hash(cardContent(card));return card;
}

test('the observed BBC host editions form one group with both original links and checks unchanged',()=>{
 const originals=[report(),report('www.bbc.co.uk',{observedAt:new Date(NOW-300000).toISOString()})],before=JSON.stringify(originals);
 const groups=groupStories(originals);
 assert.equal(groups.length,1);assert.equal(groups[0].basis,'matching-headlines');
 assert.equal(groups[0].related.length,1);
 assert.deepEqual(new Set([groups[0].card,...groups[0].related]),new Set(originals));
 assert.ok(storyThreadKey(originals[0]));assert.equal(storyThreadKey(originals[0]),storyThreadKey(originals[1]));
 assert.equal(browserGroups(originals).length,1);
 for(const card of originals)assert.equal(browserKey(card),storyThreadKey(card));
 assert.equal(JSON.stringify(originals),before,'original publisher URL, title, publication and observation evidence is immutable');
});

test('an explicit publisher article ID is required and generic short-headline thresholds stay conservative',()=>{
 const original=report(),alternatives=[
  report('www.bbc.co.uk',{sourceUrl:'https://www.bbc.co.uk/news/articles/c111111111111',identity:'https://www.bbc.co.uk/news/articles/c111111111111'}),
  report('www.bbc.co.uk',{publisher:'Unreviewed publisher'}),
  report('www.bbc.co.uk',{sourceUrl:'https://www.bbc.co.uk.example.org'+observed.path,identity:'https://www.bbc.co.uk.example.org'+observed.path}),
  report('www.bbc.co.uk',{sourceUrl:'https://www.bbc.co.uk/news/live/crgj38le4dz9o',identity:'https://www.bbc.co.uk/news/live/crgj38le4dz9o'}),
  report('www.bbc.co.uk',{sourceUrl:'https://www.bbc.co.uk'+observed.path+'?edition=other',identity:'https://www.bbc.co.uk'+observed.path+'?edition=other'}),
  report('www.bbc.co.uk',{sourceUrl:'https://www.bbc.co.uk'+observed.path+'#different',identity:'https://www.bbc.co.uk'+observed.path+'#different'}),
  report('www.bbc.co.uk',{sourceUrl:'http://www.bbc.co.uk'+observed.path,identity:'http://www.bbc.co.uk'+observed.path}),
  report('www.bbc.co.uk',{identity:'https://www.bbc.co.uk/news/articles/c222222222222'}),
 ];
 for(const alternate of alternatives){
  assert.equal(groupStories([original,alternate]).length,2,alternate.sourceUrl);
  assert.equal(browserGroups([original,alternate]).length,2,alternate.sourceUrl);
 }
 const unrelated=[report('www.bbc.com',{title:'Daily update'}),report('www.bbc.co.uk',{title:'Daily update',sourceUrl:'https://www.bbc.co.uk/news/articles/c111111111111',identity:'https://www.bbc.co.uk/news/articles/c111111111111'})];
 assert.equal(groupStories(unrelated).length,2);
 const otherTitle=[report('www.bbc.com',{title:'Road closures announced in coastal town'}),report('www.bbc.co.uk',{title:'Road closures announced in coastal town'})];
 assert.equal(groupStories(otherTitle).length,1,'the rule does not hardcode the Donegal headline or article ID');
});

test('a changed headline, original publication time or supplied excerpt cannot borrow the exact edition key',()=>{
 const original=report(),alternatives=[
  report('www.bbc.co.uk',{title:'Donegal: Pedestrian did not die in road crash'}),
  report('www.bbc.co.uk',{date:'2026-11-23T08:50:11.599Z'}),
  report('www.bbc.co.uk',{summary:'Police corrected the location of the collision.'}),
 ];
 for(const alternate of alternatives){
  assert.equal(groupStories([original,alternate]).length,2);
  assert.notEqual(storyThreadKey(original),storyThreadKey(alternate));
  assert.equal(browserKey(alternate),storyThreadKey(alternate));
 }
});

test('the actual news page counts BBC editions once and preserves both attributed originals',async()=>{
 const originals=[report(),report('www.bbc.co.uk')],stored=epoch(originals,[],{now:NOW}),before=JSON.stringify(stored);
 const service=new NewsPageService(new CorpusMemoryStore([stored]),'bbc-editions-regression-test-key-'.repeat(3),()=>NOW+1000);
 const page=await service.read({language:'ro',sourceScope:'all',cityId:null,filter:'all',period:'recent',cursor:null});
 assert.ok(validNewsPage(page,NOW+1000));assert.equal(page.total,1);assert.equal(page.articleTotal,2);assert.equal(page.items.length,1);
 assert.equal(Object.values(page.counts).reduce((sum,count)=>sum+count,0),1);
 const first=page.items[0];assert.equal(first.story.sourceTotal,2);
 assert.deepEqual(new Set([first.card,...first.story.related.map(source=>source.card)].map(card=>card.sourceUrl)),new Set(originals.map(card=>card.sourceUrl)));
 assert.equal(JSON.stringify(stored),before);
});


test('current BBC article mirrors admit only exact, fully cited DLKT copy and retain both source links',async()=>{
 const [{completeEditorialSourceMembership},{completeEditorialSourceMembership:browserMembership},{buildMultilingualCatalogs,pendingReviewedReadings},{withPreparedEditorialReadings},{reviewedEvidenceDigest,verifyPreparedEditorialReading},{verifyPreparedEditorialReading:browserVerify}]=await Promise.all([
  import('../.build/src/iceo/news-page-contracts.js'),import('../public/news-page-contracts.js'),import('../../scripts/prepare-reviewed-readings.mjs'),import('../.build/src/iceo/newsroom-preparation.js'),import('../.build/src/iceo/reviewed-event-briefs.js'),import('../public/reviewed-event-briefs.js')]);
 const title='Counter-terror police investigate email threats to mosques and Islamic schools';
 const reportAt=(host,extra={})=>{const url='https://'+host+'/news/articles/c6gree49gg9ro';return report(host,{title,sourceUrl:url,identity:url,...extra});};
 const originals=[reportAt('www.bbc.com'),reportAt('www.bbc.co.uk')];
 const stored=epoch(originals,[],{now:NOW}),before=JSON.stringify(stored);
 const service=new NewsPageService(new CorpusMemoryStore([stored]),'bbc-reviewed-editions-test-key-'.repeat(3),()=>NOW+1000);
 const page=await service.read({language:'ro',sourceScope:'all',cityId:null,filter:'all',period:'recent',cursor:null});
 const item=page.items[0],sources=[item,...item.story.related];
 assert.equal(page.total,1);assert.equal(page.articleTotal,2);assert.equal(item.story.basis,'matching-headlines');
 assert.ok(completeEditorialSourceMembership(item.story.basis,sources,item.story.sourceTotal));
 assert.ok(browserMembership(item.story.basis,sources,item.story.sourceTotal));
 assert.ok(completeEditorialSourceMembership(item.story.basis,[...sources].reverse(),item.story.sourceTotal));
 const digest=await reviewedEvidenceDigest(sources),queue=(await pendingReviewedReadings([page])).find(r=>r.key===item.story.key);
 assert.equal(queue.evidenceSha256,digest);
 const review={url:item.card.sourceUrl,evidenceSha256:digest,evidence:sources.map(({card})=>({url:card.sourceUrl,note:'Exact controlled source evidence.'})),readings:[{locale:'ro',title:'Poliția britanică investighează amenințările adresate unor moschei și școli musulmane',summary:'Poliția Metropolitană a anunțat pe 17 decembrie că mesajele de amenințare ar fi vizat în jur de 40 de instituții din Regatul Unit. Verificările inițiale nu au indicat existența unui pericol credibil, însă ancheta continuă.'}]};
 const empty={version:1,locale:'ro',rows:[]};
 await assert.rejects(buildMultilingualCatalogs([page],[{...review,evidence:review.evidence.slice(0,1)}],()=>empty),/each reviewed original/u);
 await assert.rejects(buildMultilingualCatalogs([page],[{...review,evidenceSha256:await reviewedEvidenceDigest([item])}],()=>empty),/exact current evidence digest/u);
 const {ro:catalog}=await buildMultilingualCatalogs([page],[review],()=>empty),projected=await withPreparedEditorialReadings(page,catalog,()=>NOW+1000);
 assert.ok(validNewsPage(projected,NOW+1000));assert.equal(projected.items[0].editorialReading.row.evidenceSha256,digest);
 assert.equal(projected.items[0].editorialReading.row.key,item.story.key);
 assert.deepEqual(new Set(sources.map(x=>x.card.sourceUrl)),new Set([projected.items[0],...projected.items[0].story.related].map(x=>x.card.sourceUrl)));
 const {handleNewsPage}=await import('../.build/api/news-page.js');
 for(const optIn of [false,true]){
  const headers=optIn?{'x-dlkt-edition-pairs':'1'}:{};
  const reply={headers:{},setHeader(k,v){this.headers[k]=v;},end(raw){this.value=JSON.parse(raw);}};
  await handleNewsPage({method:'GET',url:'/api/news-page?lang=ro&category=all&sourceScope=all&period=recent&readingFields=3',headers},reply,
   {read:async()=>page},()=>NOW+1000,async()=>new Response(JSON.stringify(catalog),{headers:{'Content-Type':'application/json'}}));
  assert.equal(reply.statusCode,200);assert.equal(reply.headers.Vary,'X-DLKT-Edition-Pairs');
  assert.equal(reply.value.articleTotal,2);assert.equal(reply.value.items[0].story.related.length,1);
  assert.equal(reply.value.items[0].editorialReading?.row?.evidenceSha256??null,optIn?digest:null);
 }
 const receipt=projected.items[0].editorialReading;
 const verified=await verifyPreparedEditorialReading(item,'ro',receipt);assert.equal(verified.brief.title,review.readings[0].title);
 assert.equal((await browserVerify(item,'ro',receipt)).brief.summary,review.readings[0].summary);
 assert.equal((await browserVerify(item,'ro',receipt)).expiry,verified.expiry);
 assert.equal(JSON.stringify(stored),before,'no corpus or original metadata changed');
 assert.equal(await verifyPreparedEditorialReading({...item,story:{...item.story,nextSourcesCursor:'not-complete'}},'ro',receipt),undefined);
 for(const source of [
  {kind:'global',card:reportAt('www.bbc.co.uk',{title:title+' corrected'})},
  {kind:'global',card:reportAt('www.bbc.co.uk',{date:'2026-11-23T08:50:11.599Z'})},
  {kind:'global',card:reportAt('www.bbc.co.uk',{summary:'The publisher corrected the information.'})},
  {kind:'global',card:reportAt('www.bbc.co.uk',{byline:'Different writer'})},
  {kind:'global',card:reportAt('www.bbc.co.uk',{licenseUrl:'https://example.org/license'})},
  {kind:'global',card:reportAt('www.bbc.co.uk',{sourceState:'partial'})},
  {kind:'global',card:reportAt('www.bbc.co.uk',{publisher:'Unreviewed'})},
  {kind:'global',card:reportAt('www.bbc.co.uk',{identity:'https://www.bbc.co.uk/news/articles/c111111111111'})},
  {kind:'global',card:reportAt('www.bbc.co.uk.example.org')},
  {kind:'global',card:reportAt('bbc.co.uk')},
  {kind:'global',card:reportAt('www.bbc.co.uk',{sourceUrl:'https://www.bbc.co.uk/news/articles/c111111111111',identity:'https://www.bbc.co.uk/news/articles/c111111111111'})},
  {kind:'global',card:reportAt('www.bbc.co.uk',{sourceUrl:'https://www.bbc.co.uk/news/live/c6gree49gg9ro',identity:'https://www.bbc.co.uk/news/live/c6gree49gg9ro'})},
  {kind:'global',card:reportAt('www.bbc.co.uk',{sourceUrl:'https://www.bbc.co.uk/news/articles/c6gree49gg9ro?edition=2',identity:'https://www.bbc.co.uk/news/articles/c6gree49gg9ro?edition=2'})},
  {kind:'global',card:reportAt('www.bbc.co.uk',{sourceUrl:'https://www.bbc.co.uk:443/news/articles/c6gree49gg9ro',identity:'https://www.bbc.co.uk:443/news/articles/c6gree49gg9ro'})},
 ]){
  const pair=[{kind:'global',card:originals[0]},source];
  assert.equal(completeEditorialSourceMembership('matching-headlines',pair,2),false,source.card.sourceUrl);
  assert.equal(browserMembership('matching-headlines',pair,2),false,source.card.sourceUrl);
 }
 assert.equal(completeEditorialSourceMembership('matching-headlines',[...sources,sources[0]],3),false);
 assert.equal(completeEditorialSourceMembership('matching-headlines',sources,3),false);
 assert.equal(completeEditorialSourceMembership('matching-headlines',[sources[0],sources[0]],2),false);
});
