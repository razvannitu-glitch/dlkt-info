import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {readStableRegularFile} from '../lib/stable-local-read.mjs';

const PAGE='/__dlkt-qa/editorial-translation';
const MODULE=PAGE+'.js';

/** Runs only in the isolated loopback page. All reader/controller/view imports stay unmodified. */
function translationHarness(payload){
 const records=new Map(),requests=[],held=new Map();
 let scenario='success',locale='ro',unexpectedFetches=0,disposed=false,snapshot=null,disposedBadge=null;
 // No provider or API transport is available in this page, including accidental fallback to global fetch.
 globalThis.fetch=async()=>{unexpectedFetches++;throw Error('DLKT_TRANSLATION_QA_NETWORK_FORBIDDEN');};
 const direction=value=>value==='ar'?'rtl':'ltr';
 const responseFor=record=>{
  let value,status=200;
  if(record.scenario==='pending'){value=editorialTranslationFailure('TRANSLATION_PENDING');status=202;}
  else if(record.scenario==='unavailable'){value=editorialTranslationFailure('TRANSLATION_PROVIDER_UNAVAILABLE');status=503;}
  else{
   const stress=record.query.id===payload.stress.card.id,rtl=record.query.targetLanguage==='ar';
   const fields=stress?{title:'م'.repeat(12000),summary:'ن'.repeat(4000)}
    :rtl?{title:'نص عربي مضبوط لاختبار اتجاه القراءة وعرض العنوان في النافذة.',
      summary:'هذا نص اصطناعي لاختبار العرض فقط. لا يمثل ترجمة موثقة أو خبرا من ناشر.'}
    :{title:'Text controlat pentru verificarea titlului tradus, a dialogului si a accesului la original.',
      summary:'Acest text sintetic verifica numai afisarea si interactiunile. Nu este dovada unei traduceri corecte sau a unei stiri publicate.'};
   value={version:EDITORIAL_TRANSLATION_VERSION,status:'translated',query:record.query,key:'a'.repeat(64),
    expiresAt:new Date(Date.now()+(record.scenario==='expiry'?2500:60000)).toISOString(),
    provider:EDITORIAL_TRANSLATION_PROVIDER,fields,outcomes:{title:'translated',summary:'translated'},
    sourceLanguages:{title:'en',summary:'en'}};
  }
  record.response=value;record.resolved=true;
  return new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
 };
 const fetcher=async(url,options)=>{
  if(requests.length>=12)throw Error('DLKT_TRANSLATION_QA_REQUEST_BOUND');
  const query=parseEditorialTranslationQuery(url);
  const record={query,scenario,aborted:options.signal.aborted,resolved:false,response:null,
   method:options.method,credentials:options.credentials,cache:options.cache,redirect:options.redirect,
   marker:new Headers(options.headers).get('x-dlkt-info-request')};
  requests.push(record);options.signal.addEventListener('abort',()=>{record.aborted=true;},{once:true});
  if(scenario==='hold')return new Promise(resolve=>{held.set(requests.length-1,()=>resolve(responseFor(record)));});
  return responseFor(record);
 };
 const reader=createEditorialTranslationReader({host:document.body,locale,enabled:true,
  branding:{badgeUrl:'/google-translate-attribution.png',nightBadgeUrl:'/google-translate-attribution-night.png',noticeUrl:'/translation-notice.html'},
  fetcher});
 const insert=(name,source)=>{
  if(records.has(name))throw Error('DLKT_TRANSLATION_QA_DUPLICATE_ORIGINAL');
  const node=document.createElement('article'),content=document.createElement('div'),title=document.createElement('h3');
  const summary=document.createElement('p'),link=document.createElement('a');
  node.id='qa-original-'+name;node.className='info-card';content.className='card-content';
  title.textContent=source.card.title;summary.textContent=source.card.summary;summary.className='card-context';
  link.href=source.card.sourceUrl;link.textContent=source.card.publisher;link.className='source-link';
  content.append(title,summary,link);node.append(content);document.getElementById('qa-originals').append(node);
  reader.register(node,source,payload.epoch);reader.afterRender();
  records.set(name,{node,source,title,summary,link,serialized:JSON.stringify(source)});
 };
 insert('normal',payload.normal);
 const originalIntegrity=()=>[...records].every(([,record])=>JSON.stringify(record.source)===record.serialized
  &&record.node.querySelector('h3')===record.title&&record.node.querySelector('p')===record.summary
  &&record.node.querySelector('a')===record.link&&record.title.textContent===record.source.card.title
  &&record.summary.textContent===record.source.card.summary&&record.link.href===record.source.card.sourceUrl);
 const activeOriginal=()=>{
  const dialog=document.getElementById('editorial-reading-dialog'),title=dialog?.querySelector('#editorial-reading-original-title');
  return [...records.values()].find(record=>title?.textContent===record.source.card.title)??null;
 };
 const originalCopyMatches=()=>{
  const record=activeOriginal(),copy=document.querySelector('[data-editorial-original-copy]');
  if(!record||!copy)return false;
  return copy.querySelector('h2')?.textContent===record.source.card.title
   &&copy.querySelector('p')?.textContent===record.source.card.summary
   &&copy.querySelector('time')?.dateTime===record.source.card.date
   &&[...copy.querySelectorAll('a')].some(link=>link.href===record.source.card.sourceUrl)
   &&[...copy.querySelectorAll('p')].some(node=>node.textContent===record.source.card.attribution);
 };
 const result=()=>document.querySelector('[data-editorial-translation]')?.children[1]??null;
 globalThis.__dlktTranslationQA=Object.freeze({
  mode(value){if(!['success','pending','unavailable','expiry','hold'].includes(value))throw Error('DLKT_TRANSLATION_QA_SCENARIO');scenario=value;},
  release(){const callbacks=[...held.values()];held.clear();for(const callback of callbacks)callback();return callbacks.length;},
  setLocale(value){if(!['ro','ar'].includes(value))throw Error('DLKT_TRANSLATION_QA_LOCALE');locale=value;reader.setLocale(value);document.documentElement.lang=value;document.documentElement.dir=direction(value);},
  theme(value){if(!['prism','night'].includes(value))throw Error('DLKT_TRANSLATION_QA_THEME');if(document.documentElement.dataset.readerTheme!==value)document.getElementById('reader-theme-toggle').click();},
  afterRender(){reader.afterRender();},
  removeNormal(){records.get('normal').node.remove();},
  showStress(){insert('stress',payload.stress);},
  remember(){snapshot={result:result(),children:[...(result()?.childNodes??[])],active:document.activeElement};},
  sameResult(){const current=result();return snapshot!==null&&current===snapshot.result&&snapshot.active===document.activeElement
   &&current?.childNodes.length===snapshot.children.length&&snapshot.children.every((node,index)=>current.childNodes[index]===node);},
  dispose(){disposedBadge=document.querySelector('[data-editorial-translation] img');reader.dispose();disposed=true;},
  stats(){
   const dialog=document.getElementById('editorial-reading-dialog'),section=dialog?.querySelector('[data-editorial-translation]');
   const fields=[...(section?.querySelectorAll('[data-editorial-field]')??[])],last=requests.at(-1),expected=last?.response?.fields;
   return {defaultEnabled:EDITORIAL_TRANSLATION_READER_ENABLED,disposed,unexpectedFetches,held:held.size,originalsUnchanged:originalIntegrity(),
    dialogCount:document.querySelectorAll('#editorial-reading-dialog').length,open:dialog?.open??false,
    modal:dialog?.matches(':modal')??false,dialogLanguage:dialog?.lang??null,dialogDirection:dialog?.dir??null,
    originalCopyMatches:originalCopyMatches(),originalLanguage:dialog?.querySelector('#editorial-reading-original-title')?.lang??null,
    fields:fields.map(node=>({field:node.dataset.editorialField,length:node.textContent.length,lang:node.lang,dir:node.dir,translate:node.getAttribute('translate')})),
    replyMatches:expected!==undefined&&fields.length===Object.keys(expected).length&&fields.every(node=>node.textContent===expected[node.dataset.editorialField]),
    busy:section?.getAttribute('aria-busy')??null,status:section?.querySelector('[role=status]')?.textContent??null,
    expectedStatus:editorialTranslationMessages(locale),theme:document.documentElement.dataset.readerTheme,
    badge:section?.querySelector('img')?.getAttribute('src')??null,activeTrigger:document.activeElement?.matches('button[data-editorial-translation-open]')??false,
    focusInside:dialog?.contains(document.activeElement)??false,controls:document.querySelectorAll('button[data-editorial-translation-open]').length,
    disposedBadge:disposedBadge?{src:disposedBadge.getAttribute('src'),connected:disposedBadge.isConnected}:null,
    requests:requests.map(({query,aborted,resolved,method,credentials,cache,redirect,marker})=>({query,aborted,resolved,method,credentials,cache,redirect,marker}))};
  },
 });
}

/** Only explicit QA paths and forbidden API attempts are intercepted while this fixture is active. */
export async function editorialTranslationFixture({publicDir}){
 const [{article,hash},{cardContent}]=await Promise.all([
  import('../source/tests/fixtures/news-corpus.mjs'),import('../source/.build/src/iceo/card-validation.js'),
 ]);
 const now=Date.now(),epoch=String(now),make=(id,title,summary)=>{
  const card={...article(id,{now}),title,summary,boundary:'Synthetic browser layout fixture; no publisher or translation quality evidence.'};
  card.contentHash=hash(cardContent(card));return {kind:'global',card};
 };
 const normal=make(8001,'Controlled original: one reader, one source, and a complete headline that remains available during translation.',
  'This original excerpt is synthetic. The browser check measures safe rendering, attribution and lifecycle, without contacting the publisher or a translation provider.');
 const stress=make(8002,'A'.repeat(4000),'B'.repeat(1000));
 const index=readStableRegularFile(join(publicDir,'index.html'),{maxBytes:1024*1024}).toString('utf8');
 const sheets=[...index.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/gu)].map(match=>{
  const href=/\bhref="([^"]+)"/u.exec(match[0])?.[1];
  assert.ok(typeof href==='string'&&/^\/[a-z0-9][a-z0-9._/-]*\.css$/u.test(href)&&!href.includes('..')&&!href.includes('//'),'only exact local built stylesheets enter the harness');
  return href;
 });
 assert.ok(sheets.includes('/iceo.css')&&sheets.includes('/reader-theme.css'),'the real reader CSS order is present');
 assert.ok(sheets.length<=24,'the isolated page has a bounded stylesheet set');
 const html='<!doctype html><html lang="ro" data-reader-theme="prism"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
  +'<title>DLKT controlled translation layout</title><script src="/reader-theme.js"></script>'
  +sheets.map(href=>'<link rel="stylesheet" href="'+href+'">').join('')
  +'<script type="module" src="'+MODULE+'"></script></head><body><main class="reader-shell">'
  +'<p>Isolated synthetic layout and lifecycle check; no translation quality claim.</p>'
  +'<button id="reader-theme-toggle" class="text-button" type="button">Appearance</button><div id="qa-originals"></div></main></body></html>';
 const script=[
  'import {createEditorialTranslationReader,EDITORIAL_TRANSLATION_READER_ENABLED} from "/editorial-translation-reader.js";',
  'import {parseEditorialTranslationQuery,editorialTranslationFailure,EDITORIAL_TRANSLATION_VERSION,EDITORIAL_TRANSLATION_PROVIDER} from "/editorial-translation-contracts.js";',
  'import {editorialTranslationMessages} from "/i18n-editorial-translation-messages.js";',
  '('+translationHarness.toString()+')('+JSON.stringify({normal,stress,epoch})+');',
 ].join('\n');
 let active=false,unexpectedRequests=0;
 return {
  expected:{normal,stress,epoch},get unexpectedRequests(){return unexpectedRequests;},
  activate(){active=true;unexpectedRequests=0;},deactivate(){active=false;},
  handle(req,res,url){
   if(active&&url.pathname==='/api/news-translate'){
    unexpectedRequests++;res.writeHead(503,{'Content-Type':'application/json'}).end('{"error":"DLKT_TRANSLATION_QA_NETWORK_FORBIDDEN"}');return true;
   }
   if(url.pathname!==PAGE&&url.pathname!==MODULE)return false;
   if(!active||!['GET','HEAD'].includes(req.method)){res.writeHead(active?405:404).end();return true;}
   const body=url.pathname===PAGE?html:script;
   res.writeHead(200,{'Content-Type':url.pathname===PAGE?'text/html; charset=utf-8':'text/javascript; charset=utf-8'});
   res.end(req.method==='HEAD'?undefined:body);return true;
  },
 };
}

function translationGeometry(){
 const dialog=document.getElementById('editorial-reading-dialog'),root=document.querySelector('[data-editorial-translation]');
 if(!dialog?.open||!root)return null;
 const box=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
 const text=node=>{
  const range=document.createRange();range.selectNodeContents(node);
  const lines=[...range.getClientRects()].filter(rect=>rect.width>0&&rect.height>0),style=getComputedStyle(node),bounds=box(node);
  return {tag:node.tagName,field:node.dataset.editorialField??null,length:node.textContent.length,lines:lines.length,
   left:lines.length?Math.min(...lines.map(rect=>rect.left)):bounds.left,right:lines.length?Math.max(...lines.map(rect=>rect.right)):bounds.right,
   element:bounds,display:style.display,overflowX:style.overflowX,overflowY:style.overflowY,boxOrient:style.webkitBoxOrient,
   clientHeight:node.clientHeight,scrollHeight:node.scrollHeight,lineHeight:style.lineHeight,
   whiteSpace:style.whiteSpace,clamp:style.webkitLineClamp,ellipsis:style.textOverflow==='ellipsis'};
 };
 const badge=root.querySelector('img'),style=getComputedStyle(dialog);
 return {width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,
  dialog:{...box(dialog),clientWidth:dialog.clientWidth,scrollWidth:dialog.scrollWidth,clientHeight:dialog.clientHeight,scrollHeight:dialog.scrollHeight,
   overflowY:style.overflowY,maxHeight:parseFloat(style.maxHeight),background:style.backgroundColor},
  text:[...dialog.querySelectorAll('h2,h3,p,a,button')].filter(node=>node.getClientRects().length&&node.textContent.trim()).map(text),
  controls:[...dialog.querySelectorAll('button')].filter(node=>!node.hidden&&node.getClientRects().length).map(node=>({text:node.textContent,...box(node)})),
  badge:badge?{...box(badge),loaded:badge.complete&&badge.naturalWidth>0,naturalWidth:badge.naturalWidth,naturalHeight:badge.naturalHeight,src:badge.getAttribute('src')}:null};
}
function assertTranslationGeometry(value,{width,height},label,{stress=false}={}){
 assert.ok(value,label+' dialog is rendered');assert.equal(value.width,width);assert.equal(value.height,height);
 assert.ok(value.documentWidth<=width+2,label+' document has no horizontal overflow');
 const dialog=value.dialog;
 assert.ok(dialog.left>=-1&&dialog.right<=width+1&&dialog.top>=-1&&dialog.bottom<=height+1,label+' dialog fits the viewport');
 assert.ok(dialog.scrollWidth<=dialog.clientWidth+1,label+' dialog has no horizontal scrolling');
 assert.ok(dialog.height<=dialog.maxHeight+1&&dialog.maxHeight<=height,label+' uses the existing bounded dialog height');
 assert.equal(dialog.overflowY,'auto',label+' long content retains native vertical scrolling');
 for(const item of value.text){
  assert.ok(item.left>=dialog.left-1&&item.right<=dialog.right+1,label+' keeps all text inside the dialog: '+JSON.stringify(item));
  assert.equal(item.ellipsis,false,label+' never ellipsizes original or translated text: '+JSON.stringify(item));
  assert.ok(['none','0','normal',''].includes(item.clamp),label+' never clamps original or translated text: '+JSON.stringify(item));
 }
 for(const control of value.controls)assert.ok(control.height>=43.5&&control.left>=dialog.left-1&&control.right<=dialog.right+1,label+' keeps readable44px button targets');
 if(value.badge){
  assert.equal(value.badge.loaded,true,label+' official badge decodes successfully');
  assert.equal(value.badge.naturalWidth,176);assert.equal(value.badge.naturalHeight,16);
  assert.ok(Math.abs(value.badge.width-176)<1&&Math.abs(value.badge.height-16)<1,label+' official badge is complete at its original dimensions');
 }
 if(stress){
  assert.ok(dialog.scrollHeight>dialog.clientHeight*2,label+' exercises actual overflow rather than a short fixture');
  const original=value.text.find(item=>item.tag==='H2'),title=value.text.find(item=>item.field==='title');
  assert.equal(original?.length,4000);assert.equal(title?.length,12000);
  assert.ok(original.lines>1&&title.lines>1,label+' unbroken allowed-limit words wrap instead of remaining on one line');
  assert.notEqual(original.whiteSpace,'nowrap');assert.notEqual(title.whiteSpace,'nowrap');
 }
}

export async function verifyEditorialTranslation({fixture,origin,openIsolated,evaluate,loaded,focusSelector,keyboard,pause,outputDir,emitVisualPreview}){
 const observations=[];
 const formats=[{width:390,height:844,mobile:true},{width:1440,height:900,mobile:false}];
 fixture.activate();
 try{
  for(const format of formats){
   const browser=await openIsolated(),call=browser.call;
   const state=()=>evaluate(call,'globalThis.__dlktTranslationQA?.stats()??null');
   const control=(name,value)=>evaluate(call,'(()=>{globalThis.__dlktTranslationQA['+JSON.stringify(name)+']('+ (value===undefined?'':JSON.stringify(value))+');return true;})()');
   const until=async(predicate,label)=>{
    let observed=null;
    for(let attempt=0;attempt<80;attempt++){observed=await state();if(observed&&predicate(observed))return observed;await pause(50);}
    throw Error('DLKT_TRANSLATION_BROWSER_TIMEOUT_'+label+'_'+JSON.stringify(observed));
   };
   const activate=async selector=>{await focusSelector(call,selector);await keyboard(call,'Enter');};
   const trigger='#qa-original-normal button[data-editorial-translation-open]';
   const actions='[data-editorial-translation] > div:last-child > button';
   const geometry=()=>evaluate(call,'('+translationGeometry.toString()+')()');
   const themeListenerCount=async()=>{
    const object=await call('Runtime.evaluate',{expression:'document',returnByValue:false});
    assert.ok(typeof object.result?.objectId==='string','native document has a CDP object reference');
    try{
     const result=await call('DOMDebugger.getEventListeners',{objectId:object.result.objectId});
     assert.ok(Array.isArray(result.listeners),'native event listener inventory is available');
     return result.listeners.filter(listener=>listener.type==='dlkt:theme-changed').length;
    }finally{await call('Runtime.releaseObject',{objectId:object.result.objectId});}
   };
   const ready=async()=>{
    const result=await until(value=>value.open&&value.replyMatches&&value.fields.length===2,'READY');
    assert.equal(result.modal,true);assert.equal(result.originalCopyMatches,true);assert.equal(result.originalsUnchanged,true);
    assert.equal(result.status,result.expectedStatus.machine);assert.equal(result.busy,'false');assert.equal(result.focusInside,true);
    assert.equal(await evaluate(call,'(async()=>{const image=document.querySelector("[data-editorial-translation] img");if(!image)return false;try{await image.decode();return true;}catch{return false;}})()'),true,'official badge loads from the built public assets');
    return result;
   };
   const capture=async label=>{
    const data=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
    assert.ok(typeof data==='string'&&data.length>=1000,'translation screenshot is present');
    const filename='dlkt-'+label+'-'+format.width+'.png';
    writeFileSync(join(outputDir,filename),Buffer.from(data,'base64'),{mode:0o600});
    await emitVisualPreview(call,label,format.width);return filename;
   };
   try{
    await call('Emulation.setDeviceMetricsOverride',{...format,deviceScaleFactor:1,scale:1});
    await call('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('dlkt-reader-theme-v1','night');"});
    await call('Page.bringToFront');await call('Page.navigate',{url:origin+PAGE});await loaded(call);
    await until(()=>true,'HARNESS');await evaluate(call,'document.fonts.ready.then(()=>true)');
    const initial=await state();assert.equal(initial.defaultEnabled,false,'the public build flag stays disabled');
    assert.equal(initial.requests.length,0);assert.equal(initial.theme,'night');assert.equal(initial.dialogCount,0);
    const themeListenersBefore=await themeListenerCount();
    await activate(trigger);const first=await ready();
    assert.equal(first.requests.length,1);assert.equal(first.dialogLanguage,'ro');assert.equal(first.dialogDirection,'ltr');
    assert.equal(await themeListenerCount(),themeListenersBefore+1,'the mounted view owns one real theme listener');
    assert.equal(first.badge,'/google-translate-attribution-night.png');assert.equal(first.originalLanguage,'en');
    assert.deepEqual(first.requests[0].query,{id:fixture.expected.normal.card.id,revision:fixture.expected.normal.card.contentHash,cityId:null,epoch:fixture.expected.epoch,targetLanguage:'ro'});
    const night=await geometry();assertTranslationGeometry(night,format,'initial night');
    await focusSelector(call,'[data-editorial-translation] a[href="/translation-notice.html"]');
    const nightScreenshot=await capture('translation-night');
    await control('remember');
    for(const theme of ['prism','night','night']){
     await control('theme',theme);await ready();
     assert.equal(await evaluate(call,'globalThis.__dlktTranslationQA.sameResult()'),true,'theme preserves result nodes and focus');
     const current=await state();assert.equal(current.requests.length,1);assert.equal(current.theme,theme);
     assert.equal(current.badge,theme==='night'?'/google-translate-attribution-night.png':'/google-translate-attribution.png');
     assertTranslationGeometry(await geometry(),format,theme+' badge switch');
    }
    await control('afterRender');assert.equal((await state()).requests.length,1,'ordinary reconciliation starts no translation request');
    await activate(actions+':last-child');
    let current=await state();assert.equal(current.fields.length,0);assert.equal(current.originalCopyMatches,true);assert.equal(current.requests.length,1);
    assert.equal(await evaluate(call,'document.activeElement===document.querySelector('+JSON.stringify(actions+':first-child')+')'),true,'Show original moves focus to the visible Translate action');
    await keyboard(call,'Escape');
    current=await until(value=>!value.open,'ORIGINAL_CLOSE');assert.equal(current.activeTrigger,true);assert.equal(current.fields.length,0);

    await control('mode','pending');await activate(trigger);
    current=await until(value=>value.open&&value.status===value.expectedStatus.pending,'PENDING');
    assert.equal(current.fields.length,0);assert.equal(current.originalCopyMatches,true);assert.equal(current.requests.length,2);
    await control('mode','unavailable');await activate(actions+':first-child');
    current=await until(value=>value.open&&value.status===value.expectedStatus.unavailable,'UNAVAILABLE');
    assert.equal(current.fields.length,0);assert.equal(current.originalCopyMatches,true);assert.equal(current.requests.length,3);
    await control('mode','expiry');await activate(actions+':first-child');await ready();
    await focusSelector(call,'[data-editorial-translation] a[href="/translation-notice.html"]');
    current=await until(value=>value.open&&value.status===value.expectedStatus.unavailable&&value.fields.length===0,'REAL_EXPIRY');
    assert.equal(current.originalCopyMatches,true);assert.equal(current.requests.length,4,'actual expiry removes the result without retrying');
    assert.equal(await evaluate(call,'(()=>{const dialog=document.getElementById("editorial-reading-dialog"),active=document.activeElement;return Boolean(dialog&&active!==dialog&&active===dialog.querySelector("[data-editorial-translation] > div:last-child > button:first-child")&&active instanceof HTMLButtonElement&&!active.disabled&&!active.hidden&&active.getClientRects().length&&getComputedStyle(active).visibility!=="hidden");})()'),true,'expiry restores focus to the visible enabled Translate action after the result link is removed');
    await keyboard(call,'Escape');await until(value=>!value.open,'EXPIRY_CLOSE');

    await control('mode','hold');await activate(trigger);
    current=await until(value=>value.open&&value.busy==='true'&&value.held===1,'LOADING_BEFORE_LOCALE');
    assert.equal(current.requests.length,5);await control('setLocale','ar');
    current=await until(value=>!value.open&&value.requests[4]?.aborted,'LOCALE_ABORT');
    assert.equal(current.requests.length,5);await control('release');await pause(100);
    current=await state();assert.equal(current.open,false);assert.equal(current.fields.length,0);assert.equal(current.requests.length,5);
    await control('mode','success');await activate(trigger);
    const rtl=await ready();assert.equal(rtl.requests.length,6);assert.equal(rtl.requests[5].query.targetLanguage,'ar');
    assert.equal(rtl.dialogLanguage,'ar');assert.equal(rtl.dialogDirection,'rtl');assert.equal(rtl.originalLanguage,'en');
    assert.ok(rtl.fields.every(field=>field.dir==='rtl'&&field.lang==='ar-x-mtfrom-en'&&field.translate==='no'),'translated fields expose their actual target direction and machine provenance');
    const rtlGeometry=await geometry();assertTranslationGeometry(rtlGeometry,format,'RTL result');
    await focusSelector(call,'[data-editorial-translation] a[href="/translation-notice.html"]');
    const rtlScreenshot=await capture('translation-rtl');
    await keyboard(call,'Escape');current=await until(value=>!value.open,'RTL_CLOSE');assert.equal(current.activeTrigger,true);

    await control('mode','hold');await activate(trigger);
    await until(value=>value.open&&value.held===1,'LOADING_BEFORE_CLOSE');
    await activate('#editorial-reading-dialog > button');current=await until(value=>!value.open&&value.requests[6]?.aborted,'CLOSE_ABORT');
    assert.equal(current.activeTrigger,true);await control('release');await pause(100);
    current=await state();assert.equal(current.open,false);assert.equal(current.fields.length,0);assert.equal(current.requests.length,7);
    await activate(trigger);await until(value=>value.open&&value.held===1,'LOADING_BEFORE_REMOVAL');
    await control('removeNormal');current=await until(value=>!value.open&&value.requests[7]?.aborted,'MUTATION_ABORT');
    await control('release');await pause(100);
    current=await state();assert.equal(current.open,false);assert.equal(current.fields.length,0);assert.equal(current.requests.length,8);
    assert.equal(current.originalsUnchanged,true,'removing a card cancels the reading without mutating its original nodes');

    await control('showStress');assert.equal((await state()).requests.length,8);
    await control('mode','success');await activate('#qa-original-stress button[data-editorial-translation-open]');
    const long=await ready();assert.equal(long.requests.length,9);assert.equal(long.fields.find(field=>field.field==='title').length,12000);
    assert.equal(long.fields.find(field=>field.field==='summary').length,4000);
    const stress=await geometry();assertTranslationGeometry(stress,format,'allowed-limit text',{stress:true});
    await focusSelector(call,'[data-editorial-translation] a[href="/translation-notice.html"]');
    const stressScreenshot=await capture('translation-long');
    const beforeDispose=await state();await control('dispose');await control('theme','prism');
    const final=await state();assert.equal(final.disposed,true);assert.equal(final.dialogCount,0);assert.equal(final.controls,0);
    assert.equal(final.requests.length,9);assert.equal(final.unexpectedFetches,0);assert.equal(final.held,0);assert.equal(final.originalsUnchanged,true);
    assert.equal(await themeListenerCount(),themeListenersBefore,'dispose removes the actual document theme listener');
    assert.deepEqual(final.disposedBadge,{src:beforeDispose.badge,connected:false},'dispose removes the theme listener before later appearance changes');
    for(const request of final.requests){
     assert.equal(request.method,'POST');assert.equal(request.credentials,'omit');assert.equal(request.cache,'no-store');
     assert.equal(request.redirect,'error');assert.equal(request.marker,'editorial-reading-v1');
    }
    assert.equal(fixture.unexpectedRequests,0,'no fixture action reaches the HTTP translation endpoint');
    observations.push({viewport:format.width,requests:final.requests.length,pending:true,unavailable:true,realExpiry:true,lateLocaleResponseDiscarded:true,
     lateCloseResponseDiscarded:true,cardRemovalCancels:true,rtlDirectionVerified:true,showOriginalFocusRestored:true,originalsUnchanged:true,themeKeepsFocusAndNodes:true,disposeRemovesListener:true,
     night,rtl:rtlGeometry,stress,screenshots:[nightScreenshot,rtlScreenshot,stressScreenshot]});
   }catch(error){
    try{
     const data=(await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false})).data;
     if(typeof data==='string')writeFileSync(join(outputDir,'failed-translation-'+format.width+'.png'),Buffer.from(data,'base64'),{mode:0o600});
    }catch{/* Preserve the original assertion. */}
    throw error;
   }finally{await browser.close();}
  }
  return {status:'EDITORIAL_TRANSLATION_BROWSER_PASS',publicBuildDisabled:true,providerCalls:0,httpTranslationRequests:fixture.unexpectedRequests,viewports:observations,
   scope:'Isolated loopback Chromium page imports the unchanged compiled reader/controller/view and the built reader CSS. Only its reader constructor receives enabled:true and a synthetic bounded fetcher; the real trigger, dialog, theme script, timers and MutationObserver run in Chromium.',
   limitations:'Synthetic response strings test rendering and lifecycle only. No provider, translation accuracy, source rights, hosted API, private storage, credentials or public feature activation is tested.'};
 }finally{fixture.deactivate();}
}
