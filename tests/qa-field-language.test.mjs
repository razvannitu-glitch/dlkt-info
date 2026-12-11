import assert from 'node:assert/strict';
import test from 'node:test';
import {confirmsFieldLanguage,confirmsPublisherFieldLanguage} from '../scripts/qa-field-language.mjs';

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

test('language aliases and independent non-Latin fields keep ambiguous Chinese scripts unconfirmed',()=>{
 for(const [locale,text] of [
  ['pt-BR','A prefeitura anunciou hoje um novo programa para melhorar as escolas da cidade.'],
  ['ar','أعلنت الحكومة عن برنامج جديد لتحسين الخدمات العامة في المدينة.'],
  ['hi','नगर परिषद ने स्कूलों के लिए नए बजट को मंजूरी दी है।'],
  ['bn','সরকার আজ দেশের সব বিদ্যালয়ের জন্য নতুন নীতিমালা ঘোষণা করেছে।'],
  ['fil','Ang pamahalaan ay naglabas ng bagong ulat tungkol sa kalusugan ng mga bata.'],
 ])assert.equal(confirmsFieldLanguage(text,locale),true,locale);
 for(const locale of ['zh-Hans','zh-Hant'])for(const text of ['市政府今天公布交通方案','東京','市政府今天公布交通方案。'])
  assert.equal(confirmsFieldLanguage(text,locale),false);
 assert.equal(confirmsFieldLanguage('A sentence with sufficient text.','invalid-locale-!'),false);
});

test('both field checks reject overwhelming unrelated script while allowing native prose with brands',()=>{
 const ro='Hotelul Meridian din Deva arde. ';
 const ar='أعلنت الوزارة عن فتح المدارس في جميع أنحاء المدينة. ';
 const ja='国会の委員会は新しい教育制度について議論しました。';
 for(const confirm of [confirmsFieldLanguage,confirmsPublisherFieldLanguage]){
  for(const [locale,text] of [['ro',ro],['ar',ar]]){
   assert.equal(confirm(text,locale),true);
   assert.equal(confirm(text+'記'.repeat(1400),locale),false);
   assert.equal(confirm('記'.repeat(1400)+' '+text,locale),false);
  }
  assert.equal(confirm(ar+'IBM','ar'),true);
  assert.equal(confirm(ja+' IBM','ja'),true);
  assert.equal(confirm(ja+'ع'.repeat(1400),'ja'),false);
 }
});


test('native and publisher Chinese fields require the same positive language and variant evidence as reviewed copy',()=>{
 const readings={
  'zh-Hans':{title:'芬兰与乌克兰召集峰会，讨论平民避难设施',summary:'芬兰政府表示，12月8日的会议旨在筹集资金，并为支持乌克兰修建避难所的联盟争取更多成员。'},
  'zh-Hant':{title:'芬蘭與烏克蘭召開峰會，討論平民避難設施',summary:'芬蘭政府表示，12月8日的會議旨在籌措資金，並為支持烏克蘭興建避難所的聯盟招募新成員。'},
 };
 for(const confirm of [confirmsFieldLanguage,confirmsPublisherFieldLanguage]){
  for(const [locale,copy] of Object.entries(readings)){
   const wrong=readings[locale==='zh-Hans'?'zh-Hant':'zh-Hans'];
   for(const field of ['title','summary']){
    assert.equal(confirm(copy[field],locale),true,locale+' '+field);
    assert.equal(confirm(wrong[field],locale),false);
   }
   for(const text of ['市政府今天公布交通方案','東京',copy.summary+' のことです',
    copy.summary+' A different language excerpt.',copy.summary+(locale==='zh-Hans'?'議':'议')])
    assert.equal(confirm(text,locale),false,locale);
  }
 }
});

test('the news function can read both fields with only its explicitly packaged model files',async t=>{
 const {mkdtempSync,mkdirSync,copyFileSync,readFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os'),{join,dirname}=await import('node:path'),{pathToFileURL}=await import('node:url');
 const stage=mkdtempSync(join(tmpdir(),'dlkt-language-stage-'));
 t.after(()=>rmSync(stage,{recursive:true,force:true}));
 const readConfig=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8')).functions['api/news-page.ts'];
 const source=readConfig('../source/vercel.public.json');
 assert.deepEqual(readConfig('../vercel.json'),source);
 const match=/^node_modules\/tinyld\/\{([^}]+)\}$/u.exec(source.includeFiles);assert.ok(match);
 for(const name of match[1].split(',')){
  const relative='node_modules/tinyld/'+name,dest=join(stage,relative);
  mkdirSync(dirname(dest),{recursive:true});copyFileSync(new URL('../'+relative,import.meta.url),dest);
 }
 const module=join(stage,'field-language.mts');
 copyFileSync(new URL('../source/src/iceo/field-language.ts',import.meta.url),module);
 copyFileSync(new URL('../source/src/iceo/unihan-variants.mjs',import.meta.url),join(stage,'unihan-variants.mjs'));
 const deployed=await import(pathToFileURL(module));
 assert.equal(deployed.confirmsFieldLanguage('The city council has approved a new budget for schools.','en'),true);
 assert.equal(deployed.confirmsFieldLanguage('The city council has approved a new budget for schools.','ro'),false);
 assert.equal(deployed.confirmsFieldLanguage('芬兰与乌克兰召集峰会，讨论平民避难设施','zh-Hans'),true);
 assert.equal(deployed.confirmsFieldLanguage('芬蘭與烏克蘭召開峰會，討論平民避難設施','zh-Hant'),true);
});
