import test from 'node:test';
import assert from 'node:assert/strict';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {assessFieldLanguage,confirmsFieldLanguage} from '../.build/src/iceo/field-language.js';
const english='The city council approved a new public transport plan after a lengthy debate on Tuesday.';
const romanian='Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.';
const arabic='أعلنت الحكومة اليوم عن خطة جديدة لتحسين خدمات النقل العام.';
const simplified='中国政府公布了一项新的公共交通计划。';
const traditional='中國政府公布了一項新的公共交通計劃。';
test('all configured locales reject a clear foreign-language field, independently of source or provider labels',()=>{
 assert.equal(LOCALES.length,30);
 assert.equal(assessFieldLanguage(english,'en'),'confirmed');
 for(const {code} of LOCALES)if(code!=='en')assert.equal(assessFieldLanguage(english,code),'contradicted',code);
 assert.equal(assessFieldLanguage(arabic,'ro'),'contradicted');
 assert.equal(assessFieldLanguage(romanian,'en'),'contradicted');
});
test('actual requested text and Chinese variants require independent evidence; ambiguity is not success',()=>{
 assert.equal(assessFieldLanguage(romanian,'ro'),'confirmed');
 assert.equal(assessFieldLanguage(arabic,'ar'),'confirmed');
 for(const [text,locale,other] of [[simplified,'zh-Hans','zh-Hant'],[traditional,'zh-Hant','zh-Hans']]){
  assert.equal(confirmsFieldLanguage(text,locale),true,locale);
  assert.equal(assessFieldLanguage(text,locale),'confirmed');
  assert.equal(assessFieldLanguage(text,other),'contradicted');
 }
 for(const value of ['DLKT','2026','東京','',null,'https://example.com/translated'])
  assert.equal(assessFieldLanguage(value,'ro'),'inconclusive',String(value));
 assert.equal(assessFieldLanguage('公共交通','zh-Hant'),'inconclusive');
});
