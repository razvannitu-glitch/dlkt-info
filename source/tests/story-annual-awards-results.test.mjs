import test from 'node:test';
import assert from 'node:assert/strict';
import {groupStories} from '../.build/src/iceo/story-grouping.js';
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
