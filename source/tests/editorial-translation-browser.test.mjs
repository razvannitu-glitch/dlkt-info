import test from 'node:test';
import assert from 'node:assert/strict';
import {createEditorialTranslationController,mountEditorialTranslationView,validEditorialTranslationBranding} from '../.build/src/iceo/editorial-translation-browser.js';
import {editorialTranslationMessages} from '../.build/src/i18n/editorial-translation-messages.js';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {editorialTranslationFailure} from '../.build/src/iceo/editorial-translation-contracts.js';
import {NOW,iso,fixture,success,deferred,until} from './fixtures/editorial-translation.mjs';
import {editorialTranslationReaderContext} from '../.build/src/iceo/editorial-translation-reader.js';

const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
const context=item=>({query:{...item.query},originalFields:{...item.request.input.fields}});
function timers(){
 const entries=[];return {entries,schedule(callback,delay){const timer={callback,delay,cancelled:false};entries.push(timer);return ()=>{timer.cancelled=true;};},
  run(delay){const timer=entries.find(value=>!value.cancelled&&value.delay===delay);assert.ok(timer,'Expected timer '+delay);timer.cancelled=true;timer.callback();}};
}

test('controller is dormant by default, copies immutable context and sends no text or cookies when explicitly enabled',async()=>{
 const item=await fixture();let calls=0;
 const disabled=createEditorialTranslationController({fetcher:async()=>{calls++;assert.fail('Disabled must not fetch');}});
 disabled.setContext(context(item));await disabled.load();assert.equal(disabled.state.status,'unavailable');
 assert.equal(disabled.state.reply.code,'TRANSLATION_DISABLED');assert.equal(calls,0);disabled.dispose();
 const input=context(item),pending=deferred(),seen=[],clock=timers();
 const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,schedule:clock.schedule,fetcher:async(url,options)=>{
  seen.push({url,options});return pending.promise;
 }});
 controller.setContext(input);input.query.targetLanguage='fr';input.originalFields.title='Mutated externally';
 assert.equal(controller.state.query.targetLanguage,'ro');assert.equal(Object.isFrozen(controller.state.query),true);
 assert.equal(seen.length,0);const first=controller.load(),second=controller.load();assert.equal(first,second);
 assert.equal(controller.state.status,'loading');assert.equal(seen.length,1);
 const call=seen[0];assert.equal(call.options.method,'POST');assert.equal(call.options.credentials,'omit');
 assert.equal(call.options.cache,'no-store');assert.equal(call.options.redirect,'error');assert.equal(Object.hasOwn(call.options,'body'),false);
 assert.equal(call.url.includes(item.source.card.title),false);assert.equal(call.url.includes(item.source.card.sourceUrl),false);
 pending.resolve(response(success(item.query)));await first;assert.equal(controller.state.status,'ready');
 assert.equal(Object.isFrozen(controller.state.reply.fields),true);assert.equal(item.source.card.title,'A controlled headline');
 controller.showOriginal();assert.equal(controller.state.status,'idle');assert.equal(controller.state.reply,null);
 assert.ok(clock.entries.every(value=>value.cancelled));controller.dispose();
});

test('locale or story change cancels the previous request and late output cannot replace the new context',async()=>{
 const item=await fixture(),old=deferred(),next={...item.query,targetLanguage:'fr'},signals=[];
 const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,fetcher:async(_url,options)=>{
  signals.push(options.signal);return signals.length===1?old.promise:response(success(next,{title:'Un titre en français'}));
 }});
 controller.setContext(context(item));const first=controller.load();await until(()=>signals.length===1);
 controller.setContext({...context(item),query:next});assert.equal(signals[0].aborted,true);
 await controller.load();assert.equal(controller.state.reply.query.targetLanguage,'fr');assert.equal(controller.state.reply.fields.title,'Un titre en français');
 old.resolve(response(success(item.query,{title:'Late old output'})));await first;
 assert.equal(controller.state.reply.fields.title,'Un titre en français');controller.dispose();
});

test('expired results are cleared and timeouts do not retry or publish eventual output',async()=>{
 const item=await fixture(),clock=timers();let now=NOW,calls=0;
 const controller=createEditorialTranslationController({enabled:true,now:()=>now,schedule:clock.schedule,fetcher:async()=>{
  calls++;return response(success(item.query));
 }});
 controller.setContext(context(item));await controller.load();now+=60000;clock.run(60000);
 assert.equal(controller.state.status,'expired');assert.equal(controller.state.reply,null);assert.equal(calls,1);controller.dispose();
 const delayed=deferred(),timeouts=timers(),states=[],other=createEditorialTranslationController({enabled:true,now:()=>NOW,schedule:timeouts.schedule,fetcher:async()=>delayed.promise});
 other.subscribe(state=>states.push(state.status));other.setContext(context(item));const running=other.load();timeouts.run(45000);await running;
 assert.equal(other.state.status,'unavailable');assert.equal(other.state.reply.code,'TRANSLATION_TIMEOUT');
 delayed.resolve(response(success(item.query)));await new Promise(resolve=>setImmediate(resolve));
 assert.equal(states.includes('ready'),false);other.dispose();
});

test('a reply expiring between validation and presentation is never published even for a single render',async t=>{
 const item=await fixture(),clock=timers(),states=[];let checks=0;
 const controller=createEditorialTranslationController({enabled:true,now:()=>checks++===0?NOW:NOW+60000,schedule:clock.schedule,
  fetcher:async()=>response(success(item.query))});
 t.after(()=>controller.dispose());
 controller.subscribe(state=>states.push(state.status));controller.setContext(context(item));await controller.load();
 assert.equal(controller.state.status,'expired');assert.equal(controller.state.reply,null);assert.equal(states.includes('ready'),false);controller.dispose();
});

test('wrong revision, fake original, normalized no-op, extra fields and unsafe output preserve the original',async()=>{
 const item=await fixture(),good=success(item.query);
 for(const value of [
  {...good,query:{...item.query,revision:'a'.repeat(64)}},{...good,expiresAt:iso(NOW)},{...good,expiresAt:iso(NOW+300001)},
  {...good,fields:{title:' '+item.source.card.title+' '}},{...good,fields:{title:'<script>unsafe</script>'}},
  {...good,fields:{summary:'Invented field'},outcomes:{summary:'translated'},sourceLanguages:{summary:'en'}},
  {...good,status:'original',provider:null,fields:{title:'Substituted original'},outcomes:{title:'original'},sourceLanguages:{title:'ro'}},
  {...good,status:'reviewed',fields:{title:'Substituted original'},outcomes:{title:'unchanged'}},
  {...good,fields:{title:'x'.repeat(12001)}},{...good,extra:'private'},
 ]){
  const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,fetcher:async()=>response(value)});
  controller.setContext(context(item));await controller.load();assert.equal(controller.state.status,'unavailable');
  assert.equal(controller.state.reply.code,'TRANSLATION_OUTPUT_REJECTED');controller.dispose();
 }
 assert.equal(item.source.card.title,'A controlled headline');
});

test('a transformed headline/excerpt collapsed into the same normalized text cannot reach a reading view',async t=>{
 const item=await fixture({grantPatch:{fields:['title','summary']}}),title='Un titlu tradus pentru verificare.';
 for(const [fields,expected] of [[{title,summary:title},'unavailable'],[{title,summary:'Un titlu  tradus pentru verificare.'},'unavailable'],
  [{title,summary:'Un rezumat separat pentru verificare.'},'ready'],[{title},'ready']]){
  const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,fetcher:async()=>response(success(item.query,fields))});
  t.after(()=>controller.dispose());
  controller.setContext(context(item));await controller.load();assert.equal(controller.state.status,expected);
  if(expected==='unavailable')assert.equal(controller.state.reply.code,'TRANSLATION_OUTPUT_REJECTED');
  else assert.deepEqual(controller.state.reply.fields,fields);
  controller.dispose();
 }
});

test('whitespace-only changes are not translations and a collapsed pair of reviewed invariant fields is not a reading',async t=>{
 const item=await fixture(),check=async(originalFields,reply)=>{
  const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,fetcher:async()=>response(reply)});
  t.after(()=>controller.dispose());
  controller.setContext({query:item.query,originalFields});await controller.load();
  assert.equal(controller.state.status,'unavailable');assert.equal(controller.state.reply.code,'TRANSLATION_OUTPUT_REJECTED');controller.dispose();
 };
 await check({title:'NASA 42'},success(item.query,{title:'NASA  42'}));
 const fields={title:'NASA 42',summary:'NASA  42'};
 await check(fields,success(item.query,fields,{status:'reviewed',outcomes:{title:'unchanged',summary:'unchanged'}}));
});

test('pending, unavailable, malformed and HTTP mismatch replies are explicit and never auto-retried',async()=>{
 const item=await fixture();
 for(const [value,status,expected] of [
  [editorialTranslationFailure('TRANSLATION_PENDING'),202,'pending'],
  [editorialTranslationFailure('TRANSLATION_DISABLED'),503,'unavailable'],
  [editorialTranslationFailure('TRANSLATION_RATE_LIMITED'),429,'unavailable'],
  [editorialTranslationFailure('TRANSLATION_PENDING'),200,'unavailable'],
  [success(item.query),503,'unavailable'],
 ]){
  let calls=0;const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,fetcher:async()=>{calls++;return response(value,status);}});
  controller.setContext(context(item));await controller.load();assert.equal(controller.state.status,expected);assert.equal(calls,1);controller.dispose();
 }
 for(const body of [new Response('not json'),new Response('x'.repeat(65537),{headers:{'content-type':'application/json'}})]){
  const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,fetcher:async()=>body});
  controller.setContext(context(item));await controller.load();assert.equal(controller.state.status,'unavailable');controller.dispose();
 }
});

test('disposing a view-scoped request aborts it and prevents observers receiving late results',async()=>{
 const item=await fixture(),hold=deferred(),states=[];let signal;
 const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,fetcher:async(_url,options)=>{signal=options.signal;return hold.promise;}});
 controller.subscribe(state=>states.push(state.status));controller.setContext(context(item));const pending=controller.load();
 controller.dispose();assert.equal(signal.aborted,true);const count=states.length;
 hold.resolve(response(success(item.query)));await pending;assert.equal(states.length,count);assert.equal(controller.state.query,null);
});

class ElementFixture {
 constructor(tag,document){this.tagName=tag;this.ownerDocument=document;this.children=[];this.attributes={};this.events=new Map();this.text='';this.parent=null;}
 set innerHTML(_value){assert.fail('The view must never interpret HTML');}
 set textContent(value){this.text=value;this.children=[];}
 get textContent(){return this.text+this.children.map(value=>value.textContent).join('');}
 setAttribute(name,value){this.attributes[name]=value;}
 getAttribute(name){return this.attributes[name]??null;}
 set src(value){this.attributes.src=value;this.srcAssignments=(this.srcAssignments??0)+1;}
 get src(){return this.attributes.src??'';}
 focus(options){this.focusCalls=(this.focusCalls??0)+1;this.focusOptions=options;this.ownerDocument.activeElement=this;}
 contains(node){return node!==null&&(this===node||this.children.some(child=>child.contains(node)));}
 addEventListener(name,listener){this.events.set(name,listener);}
 removeEventListener(name,listener){if(this.events.get(name)===listener)this.events.delete(name);}
 append(...values){for(const value of values){value.parent=this;this.children.push(value);}}
 replaceChildren(...values){
  for(const child of this.children){if(child.contains(this.ownerDocument.activeElement))this.ownerDocument.activeElement=null;child.parent=null;}
  this.text='';this.children=[];this.append(...values);
 }
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(value=>value!==this);}
}
const documentFixture=(theme='prism')=>{
 const events=new Map();
 const document={
  documentElement:{dataset:{readerTheme:theme}},activeElement:null,events,
  createElement:tag=>new ElementFixture(tag,document),
  createTextNode:text=>{const node=new ElementFixture('#text',document);node.text=text;return node;},
  addEventListener(name,listener){const listeners=events.get(name)??new Set();listeners.add(listener);events.set(name,listeners);},
  removeEventListener(name,listener){const listeners=events.get(name);listeners?.delete(listener);if(listeners?.size===0)events.delete(name);},
  dispatchEvent(event){for(const listener of [...(events.get(event.type)??[])])listener.call(document,event);return true;},
 };
 return document;
};
const branding=Object.freeze({badgeUrl:'/google-translate-attribution.png',nightBadgeUrl:'/google-translate-attribution-night.png',noticeUrl:'/translation-notice.html'});
const changeTheme=(document,theme)=>{document.documentElement.dataset.readerTheme=theme;document.dispatchEvent({type:'dlkt:theme-changed',detail:{theme}});};

test('a same-language partial grant never claims the entire original is in the selected language',async t=>{
 const item=await fixture({grantPatch:{fields:['title','summary']}}),document=documentFixture(),container=document.createElement('div');
 const {title,summary}=context(item).originalFields;
 for(const [fields,originalFields,expected] of [[{title},{title,summary},editorialTranslationMessages('ro').unavailable],
  [{title},{title},editorialTranslationMessages('ro').alreadyOriginal],
  [{title,summary},{title,summary},editorialTranslationMessages('ro').alreadyOriginal],
  [{title,summary:title},{title,summary:title},editorialTranslationMessages('ro').unavailable]]){
  const names=Object.keys(fields),reply=success(item.query,fields,{status:'original',provider:null,
   sourceLanguages:Object.fromEntries(names.map(field=>[field,'ro'])),outcomes:Object.fromEntries(names.map(field=>[field,'original']))});
  const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,fetcher:async()=>response(reply)});
  controller.setContext({query:item.query,originalFields});const dispose=mountEditorialTranslationView(container,controller,{locale:'ro',branding});
  t.after(()=>{dispose();controller.dispose();});
  await controller.load();assert.equal(controller.state.status,'ready');assert.deepEqual(controller.state.reply.fields,fields);
  assert.equal(container.children[0].children[0].textContent,expected);dispose();controller.dispose();
 }
});

test('localized DOM projection preserves original nodes, sets field-specific machine language/RTL and requires official attribution slots',async()=>{
 const item=await fixture({grantPatch:{targetLanguage:'ar',fields:['title','summary']}}),document=documentFixture();
 const article=document.createElement('article'),original=document.createElement('h2'),container=document.createElement('div');
 original.textContent=item.source.card.title;article.append(original,container);
 const reply=success(item.query,{title:'عنوان مترجم',summary:'ملخص مترجم'},{sourceLanguages:{title:'en',summary:'zh-Hant'}});
 const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,fetcher:async()=>response(reply)});
 controller.setContext(context(item));
 const dispose=mountEditorialTranslationView(container,controller,{locale:'ar',branding});
 const section=container.children[0];assert.equal(section.lang,'ar');assert.equal(section.dir,'rtl');
 await controller.load();
 const result=section.children[1],header=result.children[0],title=header.children[0].children[0],summary=result.children[1];
 assert.equal(header.className,'dialog-header');assert.equal(header.children[0].tagName,'div');assert.equal(title.tagName,'h2');assert.equal(summary.tagName,'p');
 assert.equal(title.textContent,reply.fields.title);assert.equal(title.lang,'ar-x-mtfrom-en');assert.equal(title.dir,'rtl');
 assert.equal(summary.lang,'ar-x-mtfrom-zh-Hant');assert.equal(summary.attributes.translate,'no');
 assert.equal(result.children[2].href,'https://translate.google.com/');assert.equal(result.children[2].children[0].src,branding.badgeUrl);
 assert.equal(original.textContent,item.source.card.title);assert.equal(article.children[0],original);
 const badge=result.children[2].children[0],assignments=badge.srcAssignments;
 badge.events.get('error')();assert.equal(result.children.length,0);
 assert.equal(section.children[0].textContent,editorialTranslationMessages('ar').unavailable);
 changeTheme(document,'night');assert.equal(result.children.length,0);assert.equal(badge.srcAssignments,assignments,'a failed badge is no longer the current result');
 controller.showOriginal();assert.equal(original.textContent,item.source.card.title);
 dispose();controller.dispose();assert.equal(container.children.length,0);assert.equal(article.children[0],original);
});

test('both official badge slots must use the same local-only URL guard',()=>{
 assert.equal(validEditorialTranslationBranding(branding),true);
 assert.equal(validEditorialTranslationBranding({...branding,badgeUrl:'/marks/color.svg',nightBadgeUrl:'/marks/night.svg'}),true);
 assert.equal(validEditorialTranslationBranding(null),false);
 const {nightBadgeUrl:_night,...missingNight}=branding;
 assert.equal(validEditorialTranslationBranding(missingNight),false);
 for(const field of ['badgeUrl','nightBadgeUrl'])for(const url of [
  undefined,null,'','https://translate.google.com/logo.png','//example.org/logo.png',
  '/marks//logo.png','/../logo.png','/marks/../logo.png','/marks\\logo.png',
  '/logo.png?remote=1','/logo.png#fragment','/logo.html','data:image/png;base64,abc',
 ]){
  assert.equal(validEditorialTranslationBranding({...branding,[field]:url}),false,field+': '+String(url));
 }
});

test('an initial night result switches original badges in both directions without rerendering, refetching or moving focus',async()=>{
 const item=await fixture(),document=documentFixture('night'),container=document.createElement('div'),clock=timers();
 let calls=0;
 const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,schedule:clock.schedule,fetcher:async()=>{
  calls++;return response(success(item.query));
 }});
 controller.setContext(context(item));
 const dispose=mountEditorialTranslationView(container,controller,{locale:'ro',branding});
 assert.equal(document.events.get('dlkt:theme-changed')?.size,1);assert.equal(calls,0);
 await controller.load();
 const section=container.children[0],result=section.children[1],children=[...result.children];
 const attribution=children.find(node=>node.tagName==='a'),badge=attribution.children[0],notice=children.filter(node=>node.tagName==='a').at(-1);
 const reply=controller.state.reply,status=section.children[0].textContent;
 assert.equal(badge.src,branding.nightBadgeUrl);assert.equal(badge.srcAssignments,1);notice.focus();
 for(const [theme,url] of [['prism',branding.badgeUrl],['night',branding.nightBadgeUrl],['night',branding.nightBadgeUrl]]){
  const before=badge.src,assignments=badge.srcAssignments;
  changeTheme(document,theme);
  assert.equal(badge.src,url);assert.equal(badge.srcAssignments,assignments+Number(before!==url),'repeating a theme does not reload the same image');
  assert.equal(result.children.length,children.length);children.forEach((node,index)=>assert.equal(result.children[index],node,'theme changes preserve the current reading nodes'));
  assert.equal(document.activeElement,notice);assert.equal(section.children[0].textContent,status);
  assert.equal(controller.state.reply,reply);assert.equal(controller.state.status,'ready');assert.equal(calls,1);
 }
 const assignments=badge.srcAssignments;
 dispose();assert.equal(document.events.has('dlkt:theme-changed'),false);assert.equal(container.children.length,0);
 changeTheme(document,'prism');assert.equal(badge.src,branding.nightBadgeUrl);assert.equal(badge.srcAssignments,assignments);assert.equal(calls,1);
 controller.dispose();
});

test('missing or invalid branding means no transformed DOM output, while all30 locales have complete UI copy',async()=>{
 for(const {code} of LOCALES){
  const copy=editorialTranslationMessages(code);assert.equal(Object.keys(copy).length,9);assert.equal(Object.isFrozen(copy),true);
  assert.ok(Object.values(copy).every(value=>typeof value==='string'&&value.length>0&&value.length<500&&!/[<>]/u.test(value)));
 }
 for(const configuration of [null,{badgeUrl:branding.badgeUrl,noticeUrl:branding.noticeUrl},{...branding,nightBadgeUrl:'https://example.org/badge.png'}]){
  const item=await fixture(),document=documentFixture(),container=document.createElement('div');
  let calls=0;
  const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,fetcher:async()=>{calls++;return response(success(item.query));}});
  controller.setContext(context(item));const dispose=mountEditorialTranslationView(container,controller,{locale:'ro',branding:configuration});
  assert.equal(container.children[0].children[0].textContent,editorialTranslationMessages('ro').unavailable);
  const action=container.children[0].children[2].children[0];assert.equal(action.disabled,true);action.events.get('click')();
  await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,0);
  await controller.load();assert.equal(container.children[0].children[1].children.length,0);
  assert.equal(container.children[0].children[0].textContent,editorialTranslationMessages('ro').unavailable);
  dispose();controller.dispose();
 }
});

test('invalid content type cancels an unread response stream and aborts the request without waiting for more bytes',async()=>{
 const item=await fixture();let cancelled=false,signal;
 const stream=new ReadableStream({cancel(){cancelled=true;}});
 const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,fetcher:async(_url,options)=>{
  signal=options.signal;return new Response(stream,{headers:{'content-type':'text/html'}});
 }});
 controller.setContext(context(item));await controller.load();
 assert.equal(controller.state.status,'unavailable');assert.equal(controller.state.reply.code,'TRANSLATION_OUTPUT_REJECTED');
 assert.equal(cancelled,true);assert.equal(signal.aborted,true);controller.dispose();
});

async function focusViewFixture(t){
 const item=await fixture(),document=documentFixture(),container=document.createElement('div'),clock=timers();let now=NOW,calls=0;
 const controller=createEditorialTranslationController({enabled:true,now:()=>now,schedule:clock.schedule,fetcher:async()=>{calls++;return response(success(item.query));}});
 controller.setContext(context(item));const dispose=mountEditorialTranslationView(container,controller,{locale:'ro',branding});
 t.after(()=>{dispose();controller.dispose();});await controller.load();
 const section=container.children[0],result=section.children[1],translate=section.children[2].children[0],original=section.children[2].children[1];
 const attribution=result.children.find(node=>node.tagName==='a'),notice=result.children.filter(node=>node.tagName==='a').at(-1),outside=document.createElement('button');
 container.append(outside);
 return {item,document,controller,result,translate,original,notice,outside,badge:attribution.children[0],get calls(){return calls;},
  expire(){now+=60000;clock.run(60000);}};
}

test('expiry and context invalidation restore only focus displaced by removed results or a hidden original action',async t=>{
 for(const transition of ['expiry','invalidation'])for(const focused of ['notice','original','outside']){
  const view=await focusViewFixture(t);view[focused].focus();
  if(transition==='expiry')view.expire();
  else view.controller.setContext({...context(view.item),query:{...view.item.query,epoch:'2'}});
  assert.equal(view.result.children.length,0);assert.equal(view.original.hidden,true);assert.equal(view.translate.disabled,false);
  assert.equal(view.document.activeElement,focused==='outside'?view.outside:view.translate,transition+': '+focused);
  assert.equal(view.translate.focusCalls??0,focused==='outside'?0:1);
  if(focused!=='outside')assert.deepEqual(view.translate.focusOptions,{preventScroll:true});
  assert.equal(view.calls,1,'focus recovery must not trigger another request');
 }
});

test('clearing the reading context does not move focus into its disabled translation action',async t=>{
 for(const focused of ['notice','original']){
  const view=await focusViewFixture(t);view[focused].focus();view.controller.setContext(null);
  assert.equal(view.result.children.length,0);assert.equal(view.original.hidden,true);assert.equal(view.translate.disabled,true);
  assert.equal(view.translate.focusCalls??0,0);assert.notEqual(view.document.activeElement,view.translate);assert.equal(view.calls,1);
 }
});

test('badge failure recovers removed-link focus while preserving unrelated controls and theme-only behavior',async t=>{
 for(const focused of ['notice','original','outside']){
  const view=await focusViewFixture(t);view[focused].focus();const assignments=view.badge.srcAssignments;
  view.badge.events.get('error')();
  assert.equal(view.result.children.length,0);assert.equal(view.original.hidden,false);assert.equal(view.translate.disabled,false);
  assert.equal(view.document.activeElement,focused==='notice'?view.translate:view[focused]);
  assert.equal(view.translate.focusCalls??0,focused==='notice'?1:0);
  changeTheme(view.document,'night');
  assert.equal(view.badge.srcAssignments,assignments);assert.equal(view.result.children.length,0);assert.equal(view.calls,1);
  assert.equal(view.document.activeElement,focused==='notice'?view.translate:view[focused]);
 }
});


test('keyboard retry keeps focus in the reading dialog while the request disables its button',async t=>{
 const view=await focusViewFixture(t);
 view.controller.showOriginal();
 view.translate.focus();
 const retry=view.controller.load();
 assert.equal(view.translate.disabled,true);
 assert.equal(view.document.activeElement.getAttribute('role'),'status');
 await retry;
 assert.equal(view.document.activeElement,view.translate);
 assert.equal(view.translate.disabled,false);
});


test('P0 a pending local content digest cannot dispatch a request after its reader context is replaced',async t=>{
 const item=await fixture({kind:'local'}),other=await fixture(),hold=deferred(),digestStarted=deferred();
 const subtle=globalThis.crypto.subtle;
 const originalDigest=subtle.digest.bind(subtle);
 t.mock.method(subtle,'digest',async(algorithm,bytes)=>{
  digestStarted.resolve();await hold.promise;return originalDigest(algorithm,bytes);
 });
 const calls=[];
 const controller=createEditorialTranslationController({enabled:true,now:()=>NOW,fetcher:async(url,options)=>{
  calls.push({url,options});return response(success(other.query));
 }});
 t.after(()=>controller.dispose());
 controller.setContext(editorialTranslationReaderContext(item.source,item.query.epoch,item.query.targetLanguage));
 const pending=controller.load();await digestStarted.promise;
 controller.setContext(editorialTranslationReaderContext(other.source,other.query.epoch,other.query.targetLanguage));
 await controller.load();
 assert.equal(controller.state.status,'ready');assert.equal(calls.length,1);
 hold.resolve();await pending;
 assert.equal(calls.length,1,'the old local digest must not dispatch');
 assert.equal(controller.state.reply.query.id,other.query.id);
});

test('P0 exact original binding rejects ambiguous shapes, global hash mismatch and local payload on global identity',async()=>{
 const item=await fixture(),controller=createEditorialTranslationController({enabled:true,fetcher:async()=>assert.fail('Invalid binding must never dispatch')});
 const valid=context(item);
 for(const contentBinding of [undefined,null,{}, {hash:'a'.repeat(64)}, {hash:item.query.revision,localPayload:'extra'},
   {localPayload:'unexpected'}, {hash:item.query.revision,extra:true}]){
  assert.throws(()=>controller.setContext({...valid,contentBinding}),{code:'TRANSLATION_INVALID_REQUEST'});
 }
 controller.setContext({...valid,contentBinding:{hash:item.query.revision}});
 controller.dispose();
});

test('ICEO 2 attached complete translation is projected by the existing controller without a request and expires normally',async()=>{
 const {normalizeEditorialTranslationSource}=await import('../.build/src/iceo/editorial-translation.js');
 for(const kind of ['global','local']){
  const item=await fixture({kind,grantPatch:{fields:['title','summary']},...(kind==='local'?{originalPatch:{summary:'Locuitorii vor beneficia de servicii suplimentare de transport public.'}}:{})});
  const clock=timers();let now=NOW,calls=0;
  const fields=kind==='global'?{title:'Titlul articolului tradus pentru verificare.',summary:'Rezumatul articolului tradus pentru verificare.'}
   :{title:'The headline was translated for verification.',summary:'The article excerpt was translated for verification.'};
  const value=success(item.query,fields,{sourceLanguages:{title:kind==='global'?'en':'ro',summary:kind==='global'?'en':'ro'}});
  const ctx=editorialTranslationReaderContext(item.source,item.query.epoch,item.query.targetLanguage);
  const original=normalizeEditorialTranslationSource(item.source,NOW);assert.ok(ctx);assert.ok(original);
  const receipt={contentHash:original.contentHash,reading:value};
  const controller=createEditorialTranslationController({enabled:true,now:()=>now,schedule:clock.schedule,fetcher:async()=>{calls++;assert.fail('prepared output must not issue a request');}});
  controller.setContext(ctx);await controller.load(receipt);
  assert.equal(controller.state.status,'ready');assert.deepEqual(controller.state.reply.fields,value.fields);
  now+=60000;clock.run(60000);assert.equal(controller.state.status,'expired');
  controller.setContext(ctx);await controller.load(receipt);assert.equal(controller.state.status,'unavailable');
  now=NOW;
  for(const bad of [{...receipt,contentHash:'a'.repeat(64)},{...receipt,reading:{...value,fields:{title:value.fields.title},outcomes:{title:'translated'},sourceLanguages:{title:kind==='global'?'en':'ro'}}}]){
   controller.setContext(ctx);await controller.load(bad);assert.equal(controller.state.status,'unavailable');
  }
  assert.equal(calls,0);controller.dispose();
 }
});
