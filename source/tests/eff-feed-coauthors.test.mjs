import test from 'node:test';
import assert from 'node:assert/strict';
import {ICEO_SOURCES} from '../.build/src/iceo/registry.js';
import {extract} from '../.build/src/iceo/extract.js';
import {validCard} from '../.build/src/iceo/card-validation.js';

// Multiple sibling dc:creator fields in the EFF Deeplinks RSS, observed 18 Dec 2026.
// Preserve the structure with controlled names and prose, never the article body.
const source=ICEO_SOURCES.find(s=>s.id==='eff-digital');
const at=Date.parse('2026-12-18T10:17:30.000Z');
const lead='The school introduced a new setting for its search service. It applies only to accounts managed by the school.';
const wrap=(extra='')=>'<div class="field field--name-body"><div class="field__items"><div class="field__item even"><p><span>'+lead+'</span></p><p>'+extra+'</p></div></div></div>';
const url='https://www.eff.org/deeplinks/2026/12/controlled-article';
const names=['One Author','Two Authors'];
function feed(creators=names,body=wrap('Other information in the complete linked article. '.repeat(60))){
 return '<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Deeplinks</title><link>'+source.endpoint+'</link>'
  +'<item><title>Changes to search in schools</title><link>'+url+'</link><description><![CDATA['+body+']]></description>'
  +'<pubDate>Thu, 17 Dec 2026 21:00:00 GMT</pubDate>'+creators.map(n=>'<dc:creator>'+n+'</dc:creator>').join('')+'</item></channel></rss>';
}
const parse=(body,s=source)=>extract(body,s,at);

test('EFF preserves ordered coauthor credits and only the complete first reviewed paragraph',()=>{
 const first=parse(feed());
 assert.equal(first.rejected,0);
 assert.equal(first.cards.length,1);
 const [card]=first.cards;
 assert.equal(card.byline,'By One Author and Two Authors');
 assert.equal(card.licenseUrl,source.feed.licenseUrl);
 assert.equal(card.summary,lead);
 assert.equal(card.sourceUrl,url);
 assert.ok(validCard(card));
 const changed=parse(feed([...names,'Another Author'])).cards[0];
 assert.equal(changed.byline,'By One Author, Two Authors, and Another Author');
 assert.equal(changed.id,card.id);
 assert.notEqual(changed.contentHash,card.contentHash);
});

test('one invalid author rejects the item rather than dropping a credit',()=>{
 for(const bad of ['', 'one author','Guest Author','Anonymous','<span>Name Here</span>', '&lt;b&gt;Hidden&lt;/b&gt;', 'Someone &amp; partners', 'Name '+'x'.repeat(202)]){
  assert.equal(parse(feed([...names,bad])).rejected,1,bad);
 }
 for(const xml of [
  feed().replace('http://purl.org/dc/elements/1.1/','https://invalid.example/'),
  feed().replace('<item>','<item xmlns:dc="https://invalid.example/">'),
  feed().replace('<channel>','<channel xmlns:dc="https://invalid.example/">'),
  feed().replace('www.eff.org/deeplinks','www.eff.org/press/releases'),
  feed(Array.from({length:7},(_,i)=>'Another Author'+String.fromCharCode(65+i)))
 ])assert.equal(parse(xml).cards.length,0);
 assert.equal(parse(feed(),{...source,id:'unreviewed'}).cards.length,0);
});

test('coauthorship cannot enable short unverified text or an excluded license',()=>{
 for(const content of [wrap('Guest author'),wrap('This was reprinted with permission.'),'<p>'+lead+'</p>',wrap('x '.repeat(300)).replace(lead,'An incomplete statement…')]){
  const [card]=parse(feed(names,content)).cards;
  assert.ok(card);
  assert.equal(card.summary,undefined);
 }
});

test('a later embedded EFF panel cannot supply or displace the publisher lead',()=>{
 const panel='<div class="panel-pane pane-entity-view pane-node"><div class="node__content">'+wrap('Panel text only.')+'</div></div>';
 const withPanel=wrap().replace('<p></p>',panel);
 assert.equal(parse(feed(names,withPanel)).cards[0].summary,lead);
 for(const ambiguous of [
  withPanel.replace('panel-pane pane-entity-view pane-node','other-content'),
  withPanel.replace('<p><span>'+lead+'</span></p>',''),
  withPanel+wrap(),
  withPanel.replace('Panel text only.','Used with permission.')
 ])assert.equal(parse(feed(names,ambiguous)).cards[0].summary,undefined);
});
