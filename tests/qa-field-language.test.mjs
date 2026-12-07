import assert from 'node:assert/strict';
import test from 'node:test';
import {confirmsFieldLanguage} from '../scripts/qa-field-language.mjs';

test('the visible original itself supplies independent language evidence', () => {
  for (const [locale, text] of [
    ['ro', 'Ședința consiliului începe luni dimineață.'],
    ['fr', 'Les élus ont approuvé le budget des écoles lors de leur réunion.'],
    ['en', 'The city council has approved a new budget for schools.'],
  ]) {
    assert.equal(confirmsFieldLanguage(text, locale), true);
    for (const other of ['ro', 'fr', 'en'].filter(code => code !== locale))
      assert.equal(confirmsFieldLanguage(text, other), false);
  }
});

test('names, empty fields, numbers and standalone links do not attest reading language', () => {
  for (const text of [null, '', '2026', 'București', 'Paris NATO Bruxelles 2026', 'https://example.com/a/b'])
    assert.equal(confirmsFieldLanguage(text, 'ro'), false);
});
