import test from 'node:test';
import assert from 'node:assert/strict';
import {groupStories,storyThreadKey} from '../.build/src/iceo/story-grouping.js';
import {groupStories as browserGroups,storyThreadKey as browserKey} from '../public/story-grouping.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {article,hash} from './fixtures/news-corpus.mjs';

const name='Los Angeles Film Critics Association';
const a={publisher:'Deadline',url:'https://deadline.com/2026/12/los-angeles-film-critics-association-2026-awards-winners-list-1237241916/',
 title:name+' 2026 Awards — Winners List',date:'2026-12-06T17:42:59.000Z'};
const b={publisher:'Variety',url:'https://variety.com/2026/film/awards/los-angeles-film-critics-lafca-winners-2026-1236967081/',
 title:name+' (LAFCA) 2026 Winners',date:'2026-12-06T17:20:00.000Z'};
function original(row){
 const source={...article(71102),id:hash(row.url).slice(0,24),sourceUrl:row.url,identity:row.url,
  publisher:row.publisher,title:row.title,date:row.date};
 if(row.section)source.articleSubject={basis:'publisher-jsonld',articleUrl:row.url,sections:[row.section],keywords:[]};
 if(row.summary)source.summary=row.summary;
 source.contentHash=hash(cardContent(source));
 return source;
}
test('two checked complete results lists represent one annual edition and preserve their publisher links',()=>{
 const cards=[original(a),original(b)];
 for(const order of [cards,[...cards].reverse()]){
  const groups=groupStories(order);assert.equal(groups.length,1);assert.equal(groups[0].basis,'shared-event');
  assert.deepEqual(new Set([groups[0].card,...groups[0].related].map(card=>card.sourceUrl)),new Set([a.url,b.url]));
 }
});
test('named annual results are independent of reporting language and apply beyond film',()=>{
 for(const [institution,acronym,translated] of [
  ['European Mathematical Society','EMS','Palmarès complet'],
  ['International Design Council','IDC','Lista de ganadores'],
  ['Asociația Română de Design','ARD','Lista câștigătorilor'],
 ]){
  assert.equal(groupStories([original({...a,section:'Awards',title:institution+' ('+acronym+') 2026 Winners'}),original({...b,title:institution+' 2026 — '+translated})]).length,1);
 }
});
test('a different award, activity, institution, year, venue, edition, acronym or conflicting excerpt stays separate',()=>{
 const exact=original(a);
 for(const title of [
  name+' 2026 Awards — Best Director Winners List',name+' 2026 Winners — Best Film',name+' 2026 Nominees',
  name+' 2026 Predicted Winners',name+' 2026 Winners Preview',name+' 2026 Winners at the gala in Paris',
  name+' in Paris 2026 Winners',name+' 2026 Student Awards Winners',name+' (FIPRESCI) 2026 Winners',
  name+' (Lafca) 2026 Winners','New York Film Critics Association 2026 Winners',name+' 2025 Winners',
  'Winners at the '+name+' 2026 gala',name+' 2026 Winners: who will take the prize?',
 ])assert.equal(groupStories([exact,original({...b,title})]).length,2,title);
 assert.equal(groupStories([exact,original({...b,date:'2026-12-07T17:20:00Z'})]).length,2);
 assert.equal(groupStories([original({...a,summary:'The institution announced its results.'}),original({...b,summary:'The vote has been cancelled.'})]).length,2);
 assert.equal(groupStories([exact,original({...b,publisher:'Different named publisher'})]).length,2);
 assert.equal(groupStories([exact,original({...b,url:'https://variety.com/2026/film/news/independent-winners-1236967000/'})]).length,2);
});

// Reproduce the two public-reader titles observed on 15 December 2026. Their
// abbreviated UI URLs were not retained, so these URLs are controlled fixtures
// on the same reviewed publisher origins, not claims about the source's slug.
const hostDay='2026-12-15T17:00:00.000Z';
const hostReport=(publisher,index,title,extra={})=>original({publisher,url:publisher==='Deadline'
 ?'https://deadline.com/2026/12/controlled-host-appointment-'+index+'/'
 :'https://variety.com/2026/tv/news/controlled-host-appointment-'+index+'/',title,date:hostDay,...extra});
const hostExplicit=()=>hostReport('Deadline',1,'Keke Palmer To Host 2027 Actor Awards Ceremony On Netflix');
const hostUndated=()=>hostReport('Variety',2,'Keke Palmer to Host SAG-AFTRA’s Actor Awards');
const hostReaders=[{groups:groupStories,key:storyThreadKey},{groups:browserGroups,key:browserKey}];

test('named Actor Awards host announcement groups both observed titles and preserves the exact originals in each reader',()=>{
 const first=hostExplicit(),second=hostUndated(),before=JSON.stringify([first,second]);
 for(const {groups,key} of hostReaders){
  const identity=key(first);assert.ok(identity?.includes('award-host-edition'));
  assert.equal(key(second),null,'a yearless report cannot claim an edition alone');
  for(const records of [[first,second],[second,first]]){
   const result=groups(records);assert.equal(result.length,1);assert.equal(result[0].basis,'shared-event');assert.equal(result[0].key,identity);
   assert.equal(result[0].card,first,'prefer the complete printed identity');assert.deepEqual(result[0].related,[second]);
   assert.deepEqual(new Set([result[0].card,...result[0].related]),new Set(records));
  }
  assert.equal(groups([first])[0].key,identity);
  assert.notEqual(groups([second])[0].key,identity);
 }
 assert.deepEqual(groupStories([first,second]),browserGroups([first,second]));
 assert.equal(JSON.stringify([first,second]),before);
});

test('host identity is driven by named role, person, organizer/ceremony, publication day and explicit edition rather than an individual celebrity',()=>{
 const first=hostReport('Deadline',3,'Jane Example will Host 2028 Actor Awards Presented by SAG-AFTRA on Netflix');
 const second=hostReport('Variety',4,'Jane Example to Host SAG-AFTRA’s Actor Awards');
 const precise=hostReport('Variety',5,'Jane Example to Host 2028 SAG-AFTRA’s Actor Awards');
 for(const {groups,key} of hostReaders){
  assert.equal(groups([first,second,precise]).length,1);assert.equal(key(first),key(precise));
  assert.equal(groups([first,hostUndated()]).length,2,'another person is another appointment');
 }
});

test('conflicting explicit years, different dates and ambiguous partials never bridge appointments',()=>{
 const first=hostExplicit(),second=hostUndated(),previous=hostReport('Variety',6,'Keke Palmer to Host 2026 SAG-AFTRA’s Actor Awards');
 for(const {groups,key} of hostReaders){
  assert.equal(groups([first,previous]).length,2);assert.notEqual(key(first),key(previous));
  assert.equal(groups([first,second,previous]).length,3,'no transitive bridge across editions');
  assert.equal(groups([second,hostReport('Deadline',7,'Keke Palmer to Host Actor Awards Presented by SAG-AFTRA')]).length,2,'no inferred year without explicit evidence');
  assert.equal(groups([first,hostReport('Variety',8,second.title,{date:'2026-12-16T17:00:00.000Z'})]).length,2,'different UTC publication day');
  assert.equal(groups([first,hostReport('Variety',9,second.title,{summary:'The 2026 ceremony.'})]).length,2,'contradictory printed year');
 }
});

test('negation, rumors, other awards and related activities remain separate, even with the same person',()=>{
 const first=hostExplicit();
 const negatives=[
  'Keke Palmer will not Host SAG-AFTRA’s Actor Awards','Keke Palmer may Host SAG-AFTRA’s Actor Awards',
  'Keke Palmer to Host Actor Awards','Keke Palmer to Host 2027 Other Actor Awards on Netflix',
  'Keke Palmer to Host 2027 Actor Awards Red Carpet on Netflix','Keke Palmer to Host SAG-AFTRA’s Actor Awards pre-show',
  'Keke Palmer to Attend SAG-AFTRA’s Actor Awards','Keke Palmer to Win SAG-AFTRA’s Actor Awards',
  'Keke Palmer to Host SAG-AFTRA’s Actor Awards and Grammy Awards','Keke Palmer and Jane Example to Host SAG-AFTRA’s Actor Awards',
  'Keke Palmer to Host 2027 SAG-AFTRA’s Actor Awards in Paris','Keke Palmer to Host 2027 Actor Awards Ceremony On Netflix?',
 ];
 for(const {groups,key} of hostReaders){
  for(const [index,title] of negatives.entries())assert.equal(groups([first,hostReport('Variety',100+index,title)]).length,2,title);
  const denied=hostReport('Variety',200,hostUndated().title,{summary:'The actress will not be hosting the event.'});
  assert.equal(groups([first,denied]).length,2);
  const wrongPublisher={...hostUndated(),publisher:'Unverified Publisher'};
  assert.equal(groups([first,wrongPublisher]).length,2);
  const unverified={...hostUndated(),sourceState:'partial'};assert.equal(groups([first,unverified]).length,2);
  const wrongIdentity={...hostUndated(),identity:'https://variety.com/other-article'};assert.equal(groups([first,wrongIdentity]).length,2);
  assert.notEqual(key(wrongPublisher),key(first));
 }
});
