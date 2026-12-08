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
 for(const locale of ['zh-Hans','zh-Hant'])for(const text of ['记者今天报道了市政府采取的新措施。','記者今天報導了市政府採取的新措施。'])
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
 const deployed=await import(pathToFileURL(module));
 assert.equal(deployed.confirmsFieldLanguage('The city council has approved a new budget for schools.','en'),true);
 assert.equal(deployed.confirmsFieldLanguage('The city council has approved a new budget for schools.','ro'),false);
});
