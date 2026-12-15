import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import {LOCALES,t} from '../public/i18n-locale.js';

const html=readFileSync('public/iceo.html','utf8');
const compile=path=>ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const reader=compile('src/iceo/browser.ts');
const wallet=compile('src/wallet/home-browser.ts');
const keys=['navProfile','navExplore','navSaved','refresh','browserOnly','followOpen','navPersonalise','followBaseline','checkingUpdates'];

test('homepage auxiliary interface uses existing 30-locale messages without replacing the Wallet brand',()=>{
 for(const [id,key] of [['wallet-home-refresh','refresh'],['entry-options-title','navExplore'],['return-title','navSaved'],['return-refresh','refresh']])assert.match(html,new RegExp(`id="${id}"[^>]*data-i18n="${key}"`));
 assert.match(html,/<h2 id="wallet-home-title"><span data-i18n="navProfile">Profile<\/span> · <span lang="en" dir="ltr" translate="no">Info Wallet<\/span><\/h2>/u);
 assert.match(html,/<a class="source-link" href="\/wallet" data-i18n="navProfile">Profile<\/a>/u);
 assert.match(html,/<p class="intro-caption" data-i18n="browserOnly">Only in this browser<\/p>/u);
 for(const {code} of LOCALES)for(const key of keys)assert.ok(t(code,key).trim(),`${code}:${key}`);
});

test('return heading and action remain localized after dynamic updates, with browser-only first-save status',()=>{
 const begin=reader.indexOf('function renderReturnBrief()'),end=reader.indexOf('function renderComparison()',begin);
 assert.ok(begin>=0&&end>begin);
 for(const {code} of LOCALES)for(const setup of ['first','saved','invalid']){
  const nodes=new Map();const required=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',disabled:false,dataset:{},replaceChildren(){}});return nodes.get(id);};
  const env={required,tr:key=>t(code,key),deviceBusy:false,loading:false,clearTimeout(){},savedUpdateExpiry:0,deviceState:{cards:setup==='saved'?[{}]:[]},currentSavedUpdates:()=>({state:'ready',items:[]}),savedSummary:()=> 'unchanged exact summary',nextSavedUpdateDelay:()=>null,selectReturnBrief:()=>({state:'no-baseline'}),checkpoint:null,checkpointInvalid:setup==='invalid',checkpointLoaded:true,lastLoadFailed:false,initialCheckStarted:true,snapshot:null};
  runInNewContext(reader.slice(begin,end)+'\nrenderReturnBrief();',env);
  assert.equal(required('#return-title').textContent,t(code,'navSaved'),code);
  assert.equal(required('#return-open').textContent,t(code,setup==='saved'?'followOpen':'navPersonalise'),code);
  if(setup==='first')assert.equal(required('#return-copy').textContent,t(code,'followBaseline')+' '+t(code,'browserOnly'),code);
  if(setup==='saved')assert.equal(required('#return-copy').textContent,'unchanged exact summary');
 }
});

test('Wallet pending status uses selected language; changing language never restarts the private check or overwrites a hidden state',()=>{
 const listeners=new Map(),windowListeners=new Map();let locale='en',checks=0;
 const panel={setAttribute(){}},status={textContent:''},updates={replaceChildren(){}},reload={hidden:true,disabled:false,addEventListener(){}};
 const nodes={'wallet-home':panel,'wallet-home-status':status,'wallet-home-updates':updates,'wallet-home-refresh':reload};
 const document={getElementById:id=>nodes[id],hidden:false,hasFocus:()=>false,addEventListener:(type,fn)=>listeners.set(type,fn)};
 const window={addEventListener:(type,fn)=>windowListeners.set(type,fn),clearTimeout(){}};
 const env={document,window,translate:key=>t(locale,key),getLocale:()=>locale,loadPersonalInbox:async()=>{checks++;throw Error('must not fetch')},BroadcastChannel:class{addEventListener(){}}};
 const source=wallet.replace(/^import .*?;\r?\n/gmu,'');
 runInNewContext(source,env);
 for(const {code} of LOCALES){locale=code;listeners.get('dlkt:language-changed')();assert.equal(status.textContent,t(code,'checkingUpdates'),code);}
 windowListeners.get('blur')();const hidden=status.textContent;locale='ro';listeners.get('dlkt:language-changed')();assert.equal(status.textContent,hidden);assert.equal(checks,0);
});
