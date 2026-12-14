import test from 'node:test';
import assert from 'node:assert/strict';
import {ICEO_SOURCES} from '../.build/src/iceo/registry.js';
import {extract} from '../.build/src/iceo/extract.js';
import {validCard} from '../.build/src/iceo/card-validation.js';

const now=Date.parse('2026-12-14T09:22:24Z');
const source=id=>{const value=ICEO_SOURCES.find(entry=>entry.id===id);assert.ok(value);return value;};
const sanews=source('sanews');
const lead='The city has completed repairs to the water network. Service has resumed in the affected streets, while checks continue at two sites.';
const tail='The complete linked article contains additional information. '.repeat(30);
function read(description,s=sanews){
 const url=s.feed.articleOrigins[0]+s.feed.articlePaths[0]+'controlled-network-update';
 const xml=`<rss xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>${s.feed.title}</title><link>${s.feed.homeOrigin}/</link><item><title>Controlled network update</title><link>${url}</link><pubDate>Mon, 14 Dec 2026 07:50:32 +0000</pubDate><dc:creator>Controlled author</dc:creator><description><![CDATA[${description}]]></description></item></channel></rss>`;
 const result=extract(xml,s,now);assert.equal(result.rejected,0);assert.equal(result.cards.length,1);
 assert.ok(validCard(result.cards[0]));return result.cards[0];
}

test('SAnews retains the intact first visual paragraph from its published double-break structure',()=>{
 // Controlled prose in the source structure observed on 14 Dec 2026.
 const html='<span>Repeated listing heading</span><div><p>'+lead+'<br><br>'+tail+'</p><p>&nbsp;</p></div><span>Publisher metadata</span>';
 const card=read(html),ordinary=read('<p>'+lead+'</p><p>'+tail+'</p>');
 assert.equal(card.summary,lead);
 assert.equal(card.id,ordinary.id);assert.equal(card.sourceUrl,ordinary.sourceUrl);
 assert.equal(card.date,ordinary.date);assert.equal(card.publisher,'SAnews');
 assert.equal(card.attribution,sanews.attribution);assert.equal(card.contentHash,ordinary.contentHash);
 assert.doesNotMatch(card.summary,/Repeated listing|complete linked|Publisher metadata/);
});

test('SAnews recognises double break spelling and whitespace without copying the next paragraph',()=>{
 for(const separator of ['<br><br>','<BR/>\n<BR />','<br> &nbsp; <br>','<br><!-- publisher spacing --><br>','<br><br><br>']){
  assert.equal(read('<p>'+lead+separator+tail+'</p>').summary,lead,separator);
 }
});

test('SAnews keeps a single line break and inline qualification inside the first paragraph',()=>{
 const first='The city has completed <strong>repairs</strong> to the water network.<br>Service has resumed in the affected streets, while <a href="https://www.sanews.gov.za/">checks continue</a> at two sites.';
 assert.equal(read('<p>'+first+'<br><br>'+tail+'</p>').summary,lead);
});

test('SAnews never shortens an overlong first paragraph or substitutes a later paragraph',()=>{
 for(const first of ['A complete first paragraph is deliberately over the existing limit. '.repeat(30),'A limiting statement remains in this first paragraph.<br>'.repeat(30),'']){
  const card=read('<p>'+first+'<br><br>'+lead+'</p><p>'+lead+'</p>');
  assert.equal(card.summary,undefined);
  assert.equal(card.title,'Controlled network update');
 }
 const unseparated=read('<p>'+lead+' '+tail+'</p><p>A shorter later paragraph.</p>');
 assert.equal(unseparated.summary,undefined);
 assert.notEqual(read('<p>'+lead+'<br><br>'+tail+'</p>').contentHash,unseparated.contentHash);
 assert.equal(read('<p></p><p>'+lead+'</p>').summary,undefined);
});

test('SAnews does not turn an incomplete or explicitly truncated segment into a complete lead',()=>{
 for(const first of ['A statement which still needs its qualification','The reported change...','The reported change…','The report [...] omits a qualification.','The report […] omits a qualification.','“A quoted statement has not finished.','"An unfinished quoted statement.','An introductory label:','<img src="https://www.sanews.gov.za/controlled.jpg">']){
  assert.equal(read('<p>'+first+'<br><br>'+lead+'</p>').summary,undefined);
 }
});

test('hidden or styled breaks cannot discard a qualification from the SAnews lead',()=>{
 for(const delimiter of ['<br hidden><br>','<br style="display:none"><br>','<br><br hidden>','<br aria-hidden="true"><br>','<br class="unknown"><br>']){
  assert.equal(read('<p>The supply is safe.'+delimiter+'This applies only after boiling water. '+tail+'</p>').summary,undefined);
 }
});

test('SAnews does not select hidden or template prose as its first publisher paragraph',()=>{
 for(const hidden of ['<template><p>'+lead+'<br><br>'+tail+'</p></template>',
  '<div hidden><p>'+lead+'<br><br>'+tail+'</p></div>',
  '<div style="display:none"><p>'+lead+'<br><br>'+tail+'</p></div>',
  '<p aria-hidden="true">'+lead+'<br><br>'+tail+'</p>',
  '<p><span hidden>'+lead+'</span><br><br>'+tail+'</p>',
  '<p>The supply is safe. <span><noscript>A hidden draft contradicts this.</noscript>Visible qualification.</span><br><br>'+tail+'</p>']){
  assert.equal(read(hidden+'<p>A visible later paragraph cannot replace the first one.</p>').summary,undefined);
 }
});

test('only actual direct paragraph break elements delimit the SAnews lead',()=>{
 const html='<p>The city has completed repairs to the water network. <script>const text="<br><br>";</script><span data-note="<br><br>">Service has resumed in the affected streets, while checks continue at two sites.</span><br><br>'+tail+'</p>';
 assert.equal(read(html).summary,lead);
 assert.equal(read('<p>'+lead+'<span><br><br>'+tail+'</span></p>').summary,undefined,'an unreviewed nested structure is not an implicit paragraph boundary');
});

test('the SAnews visual-paragraph rule does not change other first-paragraph feeds',()=>{
 const other=source('360-news');
 assert.equal(other.feed.summaryMode,'first-paragraph');
 const html='<p>'+lead+'<br><br>'+tail+'</p>';
 assert.equal(read(html,other).summary,undefined);
 assert.equal(read('<p>'+lead+'</p><p>'+tail+'</p>',other).summary,lead);
 for(const altered of [{...sanews,publisher:'Different publisher'},{...sanews,endpoint:'https://www.sanews.gov.za/other.xml'}]){
  assert.equal(read(html,altered).summary,undefined);
 }
});
