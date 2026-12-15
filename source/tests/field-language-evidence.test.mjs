import test from 'node:test';
import assert from 'node:assert/strict';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {assessFieldLanguage,confirmsFieldLanguage,fieldLanguageModelCovers,canonicalModelLanguage} from '../.build/src/iceo/field-language.js';
import {confirmsExpandedFieldLanguage,needsExpandedLanguageEvidence} from '../.build/src/iceo/field-language-expanded.js';
const english='The city council approved a new public transport plan after a lengthy debate on Tuesday.';
const romanian='Consiliul local a aprobat un nou plan pentru transportul public după o dezbatere îndelungată.';
const arabic='أعلنت الحكومة اليوم عن خطة جديدة لتحسين خدمات النقل العام.';
const simplified='中国政府公布了一项新的公共交通计划。';
const traditional='中國政府公布了一項新的公共交通計劃。';
test('all configured locales reject a clear foreign-language field, independently of source or provider labels',async()=>{
 assert.equal(LOCALES.length,30);
 assert.equal(assessFieldLanguage(english,'en'),'confirmed');
 for(const {code} of LOCALES)if(code!=='en'){
  assert.equal(assessFieldLanguage(english,code),fieldLanguageModelCovers(code)?'contradicted':'inconclusive',code);
  assert.equal(await confirmsExpandedFieldLanguage(english,code),false,code);
 }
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

test('shared Han and a confident Japanese model label cannot contradict a plausible simplified Chinese field',()=>{
 const summary='当地居民将获得更多公共交通服务。'.repeat(100);
 // Reproduced on the actual detector: tinyld/heavy reports Japanese with
 // accuracy 1 for these simplified Chinese bytes. No kana or Hangul is present.
 assert.equal(confirmsFieldLanguage(summary,'ja'),false);
 assert.equal(confirmsFieldLanguage(summary,'ko'),false);
 assert.equal(assessFieldLanguage(summary,'zh-Hans'),'inconclusive');
 assert.equal(assessFieldLanguage(summary,'zh-Hant'),'contradicted');
 const japanese='市議会は火曜日の長い議論の末、新しい公共交通計画を承認しました。';
 const korean='시의회는 화요일에 오랜 토론 끝에 새로운 대중교통 계획을 승인했습니다.';
 assert.equal(confirmsFieldLanguage(japanese,'ja'),true);
 assert.equal(confirmsFieldLanguage(korean,'ko'),true);
 assert.equal(assessFieldLanguage(japanese,'zh-Hans'),'contradicted');
 assert.equal(assessFieldLanguage(korean,'zh-Hans'),'contradicted');
});

test('missing model coverage is not language evidence; aliases refer to the same language',async()=>{
 assert.equal(fieldLanguageModelCovers('ms'),false);
 assert.equal(fieldLanguageModelCovers('sw'),false);
 assert.equal(fieldLanguageModelCovers('fil'),true);
 assert.equal(canonicalModelLanguage('tgl'),'fil');
 assert.equal(canonicalModelLanguage('tl'),'fil');
 assert.equal(canonicalModelLanguage('cmn'),'zh');
 assert.equal(needsExpandedLanguageEvidence('id'),true);
 const malay='Studio menetapkan tarikh pelancaran pada 15 Januari 2027. Treler baharu memaparkan pertarungan seni bela diri dan misi dengan beberapa watak yang dikawal oleh seorang pemain.';
 const swahili='Kwa mujibu wa serikali ya Uingereza, majukwaa yanayohusika yatalazimika kuthibitisha umri wa watumiaji na kuwazuia walio chini ya miaka 16 kuyatumia.';
 assert.equal(assessFieldLanguage(malay,'ms'),'inconclusive');
 assert.equal(assessFieldLanguage(swahili,'sw'),'inconclusive');
 assert.equal(await confirmsExpandedFieldLanguage(malay,'id'),false,'an ambiguous Malay/Indonesian prediction cannot become positive proof');
 assert.equal(await confirmsExpandedFieldLanguage(swahili,'sw'),true);
 assert.equal(await confirmsExpandedFieldLanguage(swahili,'en'),false);
 for(const locale of ['zh-Hans','zh-Hant','ja','ko'])assert.equal(await confirmsExpandedFieldLanguage('公共交通',locale),false);
});
