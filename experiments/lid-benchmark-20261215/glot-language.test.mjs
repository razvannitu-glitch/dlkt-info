import test from 'node:test';
import assert from 'node:assert/strict';
import {glotPredictionEvidence,glotLanguageEvidence} from '../.build/src/iceo/field-language-glotlid.js';
import {confirmsExpandedFieldLanguage} from '../.build/src/iceo/field-language-expanded.js';
import {prepareReadingLanguage} from '../.build/src/iceo/reading-language-preparation.js';
const id='__label__ind_Latn',ms='__label__zsm_Latn',sw='__label__swh_Latn';
test('Glot evidence is target-independent, ordered, bounded, and rejects malformed predictions',()=>{
 assert.equal(glotPredictionEvidence([[.97,sw],[.02,id]],'sw'),'strong');
 assert.equal(glotPredictionEvidence([[.8,id],[.15,ms]],'id'),'corroborating');
 assert.equal(glotPredictionEvidence([[.97,ms],[.02,id]],'id'),'unconfirmed');
 for(const invalid of [[],[[.99,sw]],[[.99,sw],[.01,sw]],[[.8,sw],[.9,id]],[[Infinity,sw],[.01,id]],[[1.01,sw],[.01,id]],[[.98,sw],[-.01,id]],[[.98,sw],[.01,'ind_Latn']]])
  assert.equal(glotPredictionEvidence(invalid,'sw'),'unconfirmed');
});
test('actual model verifies both exact Swahili reading fields through the shared preparation path',async()=>{
 const title='Wanaastronomia wamethibitisha mashimo mawili meusi yenye uzito mkubwa sana yaliyo karibu isivyo kawaida';
 const summary='Uchunguzi wa miale ya eksirei kwa Chandra na vipimo vya mwanga kwa MUSE vinaonyesha umbali unaokadiriwa kwenye taswira wa takriban miaka 570 ya mwanga. Tunayaona mashimo hayo kama yalivyokuwa wakati ulimwengu ulikuwa na umri wa karibu miaka bilioni mbili.';
 assert.equal(await glotLanguageEvidence(title,'sw'),'strong');
 assert.equal(await glotLanguageEvidence(summary,'sw'),'strong');
 assert.deepEqual(await prepareReadingLanguage(title,summary,'sw'),['title','summary']);
 for(const target of ['id','ms'])assert.equal(await confirmsExpandedFieldLanguage(title,target),false,target);
 for(const value of ['NASA Chandra MUSE','570','https://example.com/sw','The city council approved a new public transport plan after a lengthy debate on Tuesday.'])
  for(const locale of ['id','ms','sw'])assert.equal(await confirmsExpandedFieldLanguage(value,locale),false,locale+': '+value);
});
