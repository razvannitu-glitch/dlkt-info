import assert from 'node:assert/strict';
import test from 'node:test';
import {availableReadingField} from '../scripts/qa-reading-language.mjs';
import {walkReadingEdition} from '../scripts/qa-edition-readings.mjs';

const item = index => ({key:'event-'+index,card:{sourceUrl:'https://test.example/'+index}});
const first = {epoch:'42',revision:7,startedAt:'2026-12-08T16:00:00.000Z',expiresAt:'2026-12-08T16:03:00.000Z',
  total:21,filteredTotal:21,articleTotal:22,items:Array.from({length:20},(_,i)=>item(i)),nextCursor:'signed-next'};
const last = {...first,items:[{...item(20),story:{key:'shared-20',sourceTotal:2,related:[item(21)]}}],nextCursor:null};
const walk = pages => walkReadingEdition(async cursor => {
  assert.ok(cursor === null || cursor === first.nextCursor, 'cursor must come from the preceding response');
  return cursor === null ? pages[0] : pages[1];
}, async () => {});

test('one short terminal page completes the full denominator and counts grouped originals once', async () => {
  const result = await walk([first,last]);
  assert.equal(result.pages,2); assert.equal(result.events,21); assert.equal(result.originals,22);
});

test('a changed edition or lease and a repeated original cannot be credited to a frozen edition', async () => {
  for (const change of [{epoch:'43'}, {revision:8}, {expiresAt:'2026-12-08T16:08:00.000Z'}])
    await assert.rejects(walk([first,{...last,...change}]),/PUBLIC_EDITION_CHANGED/u);
  await assert.rejects(walk([first,{...last,items:[item(0)]}]),/PUBLIC_EDITION_DUPLICATE_EVENT/u);
  await assert.rejects(walk([first,{...last,items:[{...item(20),card:item(0).card}]}]),/PUBLIC_EDITION_DUPLICATE_ORIGINAL/u);
});

test('early exhaustion, impossible continuation, or missing originals fails without a completed report', async () => {
  await assert.rejects(walk([{...first,nextCursor:null}]),/PUBLIC_EDITION_INCOMPLETE/u);
  await assert.rejects(walk([first,{...last,items:[item(20)]}]),/PUBLIC_EDITION_ORIGINALS_INCOMPLETE/u);
  await assert.rejects(walk([first,{...last,items:[],nextCursor:first.nextCursor}]),/PUBLIC_EDITION_BAD_CURSOR/u);
});

test('API availability keeps each unavailable original in the denominator, with a cause for both fields', () => {
  const reading={language:'en',title:'A new programme for local schools',summary:null};
  assert.equal(availableReadingField(reading,'title','ro'),'foreign-original');
  assert.equal(availableReadingField(reading,'summary','ro'),'missing');
  assert.equal(availableReadingField({...reading,summary:reading.title},'summary','ro'),'repeated-title');
  assert.equal(availableReadingField({...reading,brief:{title:'Revizuit',summary:'Verificat'}},'summary','ro'),'reviewed');
  assert.equal(availableReadingField({...reading,language:null},'title','ro'),'unknown-source-language');
});
