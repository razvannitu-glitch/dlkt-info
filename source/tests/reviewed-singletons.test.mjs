import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {prepareReviewedEventBriefs,reviewedEventBrief} from '../.build/src/iceo/reviewed-event-briefs.js';

const fixture=JSON.parse(readFileSync(new URL('./fixtures/reviewed-singleton-originals.json',import.meta.url),'utf8'));
const checked=Date.parse(fixture.asOf);
const expected=[
 {publisher:'B365',titlePart:'stationnement'},
 {publisher:'Știrile ProTV',titlePart:'Lune'},
];

test('one original can carry a distinct first-party French title and article-specific synopsis, including when the feed has no excerpt',async()=>{
 const items=structuredClone(fixture.items);
 await prepareReviewedEventBriefs(items,'fr');
 for(const [n,item] of items.entries()){
  const result=reviewedEventBrief(item,'fr',checked);
  assert.ok(result,item.key);
  assert.ok(result.title.toLowerCase().includes(expected[n].titlePart.toLowerCase()));
  assert.notEqual(result.title,result.summary);assert.ok(result.summary.length>45);
  assert.ok(result.credit.includes(expected[n].publisher));
  assert.equal(reviewedEventBrief(item,'ro',checked),null);
  assert.equal(reviewedEventBrief(item,'fr',checked+86_400_000),null);
 }
 assert.equal(items[1].card.summary,undefined);
 assert.match(reviewedEventBrief(items[1],'fr',checked).summary,/périgée/u);
});

test('copy is tied to the exact original, its revision and the membership of its card',async()=>{
 const [local,global]=fixture.items;
 const cases=[
  [local,item=>{item.card.news.summary='Corectie publicata';}],
  [local,item=>{item.card.sourceUrl+='?another-article';}],
  [global,item=>{item.card.contentHash='1'.repeat(64);}],
  [global,item=>{item.card.title+=' rectification';}],
  [global,item=>{item.key='article:'+'0'.repeat(24);}],
  [global,item=>{item.story={key:'story:'+'2'.repeat(64),sourceTotal:2,basis:'shared-event',related:[local],nextSourcesCursor:null};}],
 ];
 for(const [original,change] of cases){
  const item=structuredClone(original);change(item);
  await prepareReviewedEventBriefs([item],'fr');
  assert.equal(reviewedEventBrief(item,'fr',checked),null);
 }
 const renewed=structuredClone(local);
 renewed.card.news.documentHash='0'.repeat(64);
 await prepareReviewedEventBriefs([renewed],'fr');
 assert.ok(reviewedEventBrief(renewed,'fr',checked),'unrelated changes in the larger RSS document do not invalidate the same article');
});
