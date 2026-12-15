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

test('the news and translation functions can use every explicitly packaged language model in isolation',async t=>{
 const {mkdtempSync,mkdirSync,copyFileSync,cpSync,writeFileSync,readFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os'),{join,dirname}=await import('node:path'),{fileURLToPath}=await import('node:url');
 const {execFileSync}=await import('node:child_process');
 const {default:ts}=await import('typescript');
 const stage=mkdtempSync(join(tmpdir(),'dlkt-language-stage-'));
 t.after(()=>rmSync(stage,{recursive:true,force:true}));
 const readConfig=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8')).functions;
 const source=readConfig('../source/vercel.public.json'),root=readConfig('../vercel.json');
 const paths=['node_modules/tinyld/package.json','node_modules/tinyld/dist/tinyld.heavy.node.js',
  'node_modules/fasttext.wasm.js/**','node_modules/franc/**','node_modules/trigram-utils/**',
  'node_modules/collapse-white-space/**','node_modules/n-gram/**','src/iceo/language-models/**'];
 for(const route of ['api/news-page.ts','api/news-translate.ts','api/iceo-refresh.ts']){
  assert.deepEqual(root[route],source[route]);
  const match=/^\{([^{}]+)\}$/u.exec(source[route].includeFiles);assert.ok(match);
  assert.deepEqual(match[1].split(','),paths,'the complete dependency graph must be explicitly present');
 }
 for(const pattern of paths){
  const tree=pattern.endsWith('/**'),relative=tree?pattern.slice(0,-3):pattern;
  const dest=join(stage,relative),origin=fileURLToPath(new URL(relative.startsWith('src/')?'../source/'+relative:'../'+relative,import.meta.url));
  mkdirSync(dirname(dest),{recursive:true});
  if(tree)cpSync(origin,dest,{recursive:true});else copyFileSync(origin,dest);
 }
 writeFileSync(join(stage,'package.json'),JSON.stringify({type:'module'}));
 for(const name of ['field-language','field-language-expanded','field-language-glotlid']){
  const input=readFileSync(new URL('../source/src/iceo/'+name+'.ts',import.meta.url),'utf8');
  const output=ts.transpileModule(input,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.NodeNext},fileName:name+'.mts'}).outputText;
  writeFileSync(join(stage,name+'.js'),output);
 }
 copyFileSync(new URL('../source/src/iceo/unihan-variants.mjs',import.meta.url),join(stage,'unihan-variants.mjs'));
 // Test a fresh isolated process with cwd set to the actual emitted function
 // root. It must not be able to read a model from the repository checkout.
 writeFileSync(join(stage,'assert-packed.mjs'),`import assert from 'node:assert/strict';
 import * as deployed from './field-language.js';
 import * as expanded from './field-language-expanded.js';
 import {glotLanguageEvidence} from './field-language-glotlid.js';
 assert.equal(deployed.confirmsFieldLanguage('The city council has approved a new budget for schools.','en'),true);
 assert.equal(deployed.confirmsFieldLanguage('The city council has approved a new budget for schools.','ro'),false);
 assert.equal(deployed.confirmsFieldLanguage('芬兰与乌克兰召集峰会，讨论平民避难设施','zh-Hans'),true);
 assert.equal(deployed.confirmsFieldLanguage('芬蘭與烏克蘭召開峰會，討論平民避難設施','zh-Hant'),true);
 const legacySw='Kwa mujibu wa serikali ya Uingereza, majukwaa yanayohusika yatalazimika kuthibitisha umri wa watumiaji na kuwazuia walio chini ya miaka 16 kuyatumia.';
 const newSw='Wanaastronomia wamethibitisha mashimo mawili meusi yenye uzito mkubwa sana yaliyo karibu isivyo kawaida';
 assert.equal(await expanded.confirmsExpandedFieldLanguage(legacySw,'sw'),true);
 assert.equal(await expanded.confirmsExpandedFieldLanguage(newSw,'sw'),true,'new model must actually load in isolated package');
 assert.equal(await glotLanguageEvidence(newSw,'sw'),'strong');
 assert.equal(await expanded.confirmsExpandedFieldLanguage('The city council has approved a new budget for schools.','sw'),false);
 for(const locale of ['id','ms'])assert.equal(await expanded.confirmsExpandedFieldLanguage(newSw,locale),false);
 `);
 execFileSync(process.execPath,[join(stage,'assert-packed.mjs')],{cwd:stage,stdio:'pipe',timeout:30000});
 // Corruption of the staged private asset must produce no positive Glot
 // evidence. A new process prevents the already loaded model from hiding it.
 writeFileSync(join(stage,'src/iceo/language-models/glotlid-v4.ftz'),'invalid');
 writeFileSync(join(stage,'assert-corrupt.mjs'),`import assert from 'node:assert/strict';
 import {glotLanguageEvidence} from './field-language-glotlid.js';
 assert.equal(await glotLanguageEvidence('Wanaastronomia wamethibitisha mashimo mawili meusi yenye uzito mkubwa sana yaliyo karibu isivyo kawaida','sw'),'unconfirmed');
 `);
 execFileSync(process.execPath,[join(stage,'assert-corrupt.mjs')],{cwd:stage,stdio:'pipe',timeout:30000});
});

