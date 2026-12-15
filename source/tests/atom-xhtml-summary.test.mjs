import assert from 'node:assert/strict';
import test from 'node:test';
import {extract} from '../.build/src/iceo/extract.js';
import {ICEO_SOURCES} from '../.build/src/iceo/registry.js';
import {copyCard, validCard} from '../.build/src/iceo/card-validation.js';
import {readingCard} from '../.build/src/iceo/reader.js';
import {metadataChanges} from '../.build/src/iceo/comparison.js';

const now=Date.parse('2026-12-14T11:20:41.500Z');
const source=ICEO_SOURCES.find(source=>source.id==='govuk-travel');
assert.ok(source);
const xhtml='http://www.w3.org/1999/xhtml';
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const description="New language to clarify that FCDO advice against all travel to Yemen includes Socotra Island (‘Warnings and insurance’ and 'Safety and security' pages).";
function entry(summary,{slug='yemen',title='Yemen',at='2026-12-10T16:43:18+00:00',attributes=''}={}){
 return `<entry ${attributes}><id>https://www.gov.uk/foreign-travel-advice/${slug}#${at}</id><title>${escape(title)}</title><link rel="alternate" type="text/html" href="https://www.gov.uk/foreign-travel-advice/${slug}"/><updated>${at}</updated>${summary}</entry>`;
}
function feed(entries,attributes=''){
 return `<feed xmlns="http://www.w3.org/2005/Atom" ${attributes}><title>Travel Advice Summary</title><link rel="alternate" type="text/html" href="https://www.gov.uk/foreign-travel-advice"/>${entries}</feed>`;
}
const summary=(body,attributes='')=>`<summary type="xhtml" ${attributes}>${body}</summary>`;
const div=body=>`<div xmlns="${xhtml}">${body}</div>`;
function card(body,options){
 const result=extract(feed(entry(body,options)),source,now);
 assert.equal(result.rejected,0);
 assert.equal(result.cards.length,1);
 assert.ok(validCard(result.cards[0]));
 return result.cards[0];
}

test('GOV.UK travel XHTML retains the complete observed publisher description and update provenance',()=>{
 // Structure and text observed at the registered GOV.UK Atom endpoint on 14 Dec 2026.
 const value=card(summary(div(`<p>${escape(description)}</p>`)));
 assert.equal(value.summary,description);
 assert.equal(value.date,'2026-12-10T16:43:18.000Z');
 assert.equal(value.dateLabel,'Updated');
 assert.equal(value.sourceUrl,'https://www.gov.uk/foreign-travel-advice/yemen');
 assert.equal(value.observedAt,new Date(now).toISOString());
 assert.equal(value.attribution,source.attribution);
 assert.deepEqual(value.sourceIds,['govuk-travel']);
 assert.equal(readingCard(value,now).context,description);
 assert.equal(readingCard(value,now).dateLabel,'Updated');
 assert.equal(copyCard(JSON.parse(JSON.stringify(value))).summary,description);
});

test('mixed XHTML text preserves negation, inline order and word boundaries',()=>{
 const value=card(summary(div('<p>Do <strong>not</strong> travel; pre<em>fix</em> remains one word.</p><p>Only this <a href="https://www.gov.uk/foreign-travel-advice/yemen">publisher qualification</a> applies.<br/>Check the full advice.</p>')));
 assert.equal(value.summary,'Do not travel; prefix remains one word. Only this publisher qualification applies. Check the full advice.');
});

test('XHTML escaped text is decoded once without being reinterpreted as HTML',()=>{
 assert.equal(card(summary(div('<p>Keep &lt;literal&gt; &amp; &amp;lt;encoded&amp;gt; and people&#39;s wording.</p>'))).summary,"Keep <literal> & &lt;encoded&gt; and people's wording.");
 assert.equal(card(summary(div('<p>Keep <![CDATA[<literal> & unescaped]]> wording.</p>'))).summary,'Keep <literal> & unescaped wording.');
});

test('XHTML prefixes and namespace declarations may be inherited from the feed or entry',()=>{
 const inherited=feed(entry(summary('<h:div><h:p>The publisher <h:strong>retains</h:strong> this qualification.</h:p></h:div>')),
  `xmlns:h="${xhtml}"`);
 assert.equal(extract(inherited,source,now).cards[0].summary,'The publisher retains this qualification.');
 const onEntry=feed(entry(summary('<x:div><x:p>The complete publisher text.</x:p></x:div>'),{attributes:`xmlns:x="${xhtml}"`}));
 assert.equal(extract(onEntry,source,now).cards[0].summary,'The complete publisher text.');
 assert.equal(card(summary(`<x:div xmlns:x="${xhtml}"><x:p>A qualified publisher update.</x:p></x:div>`)).summary,'A qualified publisher update.');
});

test('XHTML descriptions remain attached to their own entry across expired and invalid listings',()=>{
 const entries=[
  entry(summary(div('<p>An expired description.</p>')),{slug:'old',at:'2026-12-01T10:00:00Z'}),
  entry(summary(div('<p>A rejected listing description.</p>')),{slug:'invalid',at:'not-a-date'}),
  entry(summary(div('<p>A nested description must never become the next entry.</p>')+'<entry><summary type="xhtml">'+div('<p>A nested decoy.</p>')+'</summary></entry>'),{slug:'malformed'}),
  entry(summary(div('<p>The exact description for Georgia.</p>')),{slug:'georgia',title:'Georgia'}),
  entry('<summary type="html">A normal HTML description.</summary>',{slug:'serbia',title:'Serbia'}),
  entry(summary(div('<p>The exact description for Vietnam.</p>')),{slug:'vietnam',title:'Vietnam'}),
 ].join('');
 const result=extract(feed(entries),source,now);
 assert.equal(result.rejected,1);
 assert.deepEqual(result.cards.map(({title,summary})=>({title,summary})),[
  {title:'Yemen',summary:undefined},
  {title:'Georgia',summary:'The exact description for Georgia.'},
  {title:'Serbia',summary:'A normal HTML description.'},
  {title:'Vietnam',summary:'The exact description for Vietnam.'},
 ]);
});

test('valid XHTML changes content identity without changing article identity or source dates',()=>{
 const plain=card('<summary type="text">'+escape(description)+'</summary>');
 const recovered=card(summary(div('<p>'+escape(description)+'</p>')));
 assert.deepEqual(recovered,plain);
 const changed=card(summary(div('<p>The publisher corrected this qualification.</p>')));
 assert.equal(changed.id,recovered.id);
 assert.equal(changed.date,recovered.date);
 assert.notEqual(changed.contentHash,recovered.contentHash);
 assert.deepEqual(metadataChanges(recovered,changed),[{field:'summary',before:description,after:'The publisher corrected this qualification.'}]);
});

test('XHTML comments and formatting whitespace do not change publisher wording',()=>{
 assert.equal(card(summary('\n<!-- publisher comment -->\n'+div('<p>Keep the <!-- formatting only -->complete wording.</p>')+'\n')).summary,'Keep the complete wording.');
 assert.equal(card(summary(div('<p>Cafe\u0301 advice stays qualified.</p>'))).summary,'Café advice stays qualified.');
});

test('unknown, rebound and unbound XHTML namespaces omit only the description',()=>{
 for(const body of [
  '<div><p>Wrong inherited namespace.</p></div>',
  '<div xmlns="https://www.w3.org/1999/xhtml"><p>Wrong namespace URL.</p></div>',
  div('<p xmlns="">Unqualified child.</p>'),
  div('<p xmlns="urn:not-xhtml">Foreign child.</p>'),
  `<x:div xmlns:x="${xhtml}"><x:p xmlns:x="urn:other">Rebound prefix.</x:p></x:div>`,
  '<x:div><x:p>Unbound prefix.</x:p></x:div>',
 ])assert.equal(card(summary(body)).summary,undefined,body);
 assert.equal(card(summary(div('<p>Wrong summary namespace.</p>'),'xmlns="urn:other"')).summary,undefined);
});

test('ambiguous XHTML containers never select a later valid-looking paragraph or summary',()=>{
 for(const body of [
  div('<p>First fragment.</p>')+div('<p>Second fragment.</p>'),
  'Qualification outside. '+div('<p>Partial description.</p>'),
  div('<p>Partial description.</p>')+' Qualification outside.',
  div('<p>Partial description.</p>')+'<p xmlns="'+xhtml+'">Another fragment.</p>',
  '<p xmlns="'+xhtml+'">Missing div.</p>',
  escape(div('<p>Escaped markup is not an XHTML container.</p>')),
 ])assert.equal(card(summary(body)).summary,undefined,body);
 assert.equal(card(summary(div('<p>One description.</p>'))+summary(div('<p>Another description.</p>'))).summary,undefined);
});

test('hidden, active or unsupported XHTML cannot silently remove a qualification',()=>{
 const cases=[
  '<p>Travel <span hidden="hidden">not advised.</span></p>',
  '<p>Travel <span inert="">not advised.</span></p>',
  '<p>Travel <span style="display:none">not advised.</span></p>',
  '<p>Travel <span aria-hidden="true">not advised.</span></p>',
  '<p>Travel <span aria-hidden=" TRUE ">not advised.</span></p>',
  '<p onclick="change()">An active publisher fragment.</p>',
  '<p>Qualified advice.</p><script>doSomething()</script>',
  '<p>Qualified advice.</p><style>p{display:none}</style>',
  '<p>Qualified advice.</p><template>Missing qualification.</template>',
  '<p>Qualified advice.</p><noscript>Missing qualification.</noscript>',
  '<p>Qualified advice.</p><iframe src="https://example.invalid"/>',
  '<p>Qualified advice.</p><img alt="Except for this area" src="https://example.invalid/pixel"/>',
  '<p>Travel <del>is permitted</del> is restricted.</p>',
  '<p>Qualified advice.</p><svg xmlns="http://www.w3.org/2000/svg"><text>Foreign markup.</text></svg>',
 ];
 for(const body of cases)assert.equal(card(summary(div(body))).summary,undefined,body);
 assert.equal(card(summary(`<div xmlns="${xhtml}" hidden=""><p>Hidden description.</p></div>`)).summary,undefined);
 assert.equal(card(summary(div('<p>Hidden description.</p>'),'style="display:none"')).summary,undefined);
});

test('XHTML empty, overlong or malformed excerpts retain the listing without truncation',()=>{
 for(const body of [div(''),div('<p> \n </p>'),div('<p>'+'x'.repeat(1001)+'</p>'),div('<p>'+'word '.repeat(205)+'Only when qualified.</p>'),div('<p>Invalid &#127; control.</p>')]){
  assert.equal(card(summary(body)).summary,undefined);
 }
 assert.equal(card(summary(div('<p>'+'x'.repeat(1000)+'</p>'))).summary,'x'.repeat(1000));
 assert.throws(()=>extract(feed(entry(summary(div('<p>Mismatched tags.</b>')))),source,now),/SOURCE_XML_REJECTED/);
 assert.throws(()=>extract('<!DOCTYPE feed>'+feed(entry(summary(div('<p>Publisher text.</p>')))),source,now),/SOURCE_XML_REJECTED/);
});

test('excessive XHTML markup and nesting cannot turn into a partial excerpt',()=>{
 for(const body of [
  '<span>'.repeat(33)+'A complete qualification.'+'</span>'.repeat(33),
  '<b/>'.repeat(2049)+'A complete qualification.',
  '<p title="'+'x'.repeat(20000)+'">A complete qualification.</p>',
 ])assert.equal(card(summary(div(body))).summary,undefined);
});

test('an entry outside the Atom namespace cannot supply an XHTML summary to its neighbour',()=>{
 const result=extract(feed(
  entry(summary(div('<p>Wrong entry namespace.</p>')),{attributes:'xmlns="urn:other"'})
  +entry(summary(div('<p>The second entry keeps its own description.</p>')),{slug:'serbia',title:'Serbia'})),source,now);
 assert.equal(result.cards.length,2);
 assert.equal(result.cards[0].summary,undefined);
 assert.equal(result.cards[1].summary,'The second entry keeps its own description.');
});

test('existing Atom HTML and text descriptions retain their original semantics',()=>{
 assert.equal(card('<summary type="html">'+escape('<p>The complete <strong>HTML</strong> qualification.</p>')+'</summary>').summary,'The complete HTML qualification.');
 assert.equal(card('<summary type="text">'+escape('The <literal> publisher wording & its qualification.')+'</summary>').summary,'The <literal> publisher wording & its qualification.');
 assert.equal(card('<summary type="xhtml">'+div('<p>Yemen</p>')+'</summary>').summary,undefined,'a repeated title is still omitted');
});
