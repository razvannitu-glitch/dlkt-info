import test from 'node:test';
import assert from 'node:assert/strict';
import {bindNewsFilters,readNewsFilterSelection,newsFilterActionLabels,DEFAULT_NEWS_FILTERS} from '../.build/src/iceo/news-filters.js';
import {LOCALES} from '../.build/src/i18n/locale.js';
import {NEWS_CATEGORIES} from '../.build/src/iceo/news-taxonomy.js';

class Control extends EventTarget {
 value='';attributes=new Map();focused=0;open=false;tabIndex=0;hidden=false;inert=false;disabled=false;painted=true;visibility='visible';parentElement=null;ownerDocument=null;tagName='BUTTON';children=[];
 setAttribute(name,value){this.attributes.set(name,value);}
 focus(options){this.focused++;this.focusOptions=options;if(this.ownerDocument)this.ownerDocument.activeElement=this;}
 click(){this.dispatchEvent(new Event('click'));}
 matches(selector){assert.equal(selector,':disabled,[aria-disabled="true"]');return this.disabled||this.attributes.get('aria-disabled')==='true';}
 getClientRects(){return this.painted?[{}]:[];}
 contains(node){return node===this||this.children.some(child=>child.contains(node));}
 querySelector(selector){assert.equal(selector,':scope > summary');return this.children.find(child=>child.tagName==='SUMMARY')??null;}
}
class Dialog extends Control {
 shows=0;
 showModal(){this.open=true;this.shows++;}
 close(){this.open=false;this.dispatchEvent(new Event('close'));}
 getBoundingClientRect(){return {left:20,right:300,top:200,bottom:600};}
}
function fixture(initial={category:'all',period:'today',sourceScope:'all'}){
 const elements={dialog:new Dialog(),trigger:new Control(),form:new Control(),category:new Control(),period:new Control(),source:new Control(),reset:new Control(),close:new Control(),city:new Control(),advanced:new Control()};
 const document={activeElement:null,defaultView:{getComputedStyle:node=>({display:node.painted?'block':'none',visibility:node.visibility})}};
 const apply=new Control(),summary=new Control();summary.tagName='SUMMARY';elements.advanced.tagName='DETAILS';
 const stops=[elements.close,elements.category,elements.period,summary,elements.source,elements.city,elements.reset,apply];
 elements.advanced.children=[summary,elements.source,elements.city];elements.dialog.children=[elements.close,elements.category,elements.period,elements.advanced,elements.reset,apply];
 for(const node of [...Object.values(elements),summary,apply])node.ownerDocument=document;
 for(const node of elements.dialog.children)node.parentElement=elements.dialog;
 for(const node of elements.advanced.children)node.parentElement=elements.advanced;
 elements.dialog.querySelectorAll=selector=>{assert.equal(selector,'button,input,select,textarea,a[href],summary,[tabindex]');return stops;};
 const commits=[];let current={...initial};
 bindNewsFilters(elements,()=>current,selection=>{commits.push(selection);current=selection;});
 const submit=()=>elements.form.dispatchEvent(new Event('submit',{cancelable:true}));
 return {elements,commits,submit,read:()=>current,document,apply,summary,stops};
}
test('filter inputs are exact supported category, period and origin-scope values',()=>{
 const category=NEWS_CATEGORIES[0].id;
 for(const value of ['all','other',category])for(const period of ['today','recent'])for(const scope of ['all','edition'])
  assert.deepEqual(readNewsFilterSelection(value,period,scope),{category:value,period,sourceScope:scope});
 for(const category of ['','not-a-category','__proto__'])assert.equal(readNewsFilterSelection(category,'today','all'),null);
 for(const period of ['','TODAY','yesterday'])assert.equal(readNewsFilterSelection('all',period,'all'),null);
 for(const scope of ['','ro','ALL'])assert.equal(readNewsFilterSelection('all','today',scope),null);
});
test('editing or resetting draft controls cannot apply filters or change current selection',()=>{
 const f=fixture(),e=f.elements;e.trigger.click();assert.equal(e.dialog.open,true);assert.equal(e.dialog.shows,1);
 e.period.value='recent';e.period.dispatchEvent(new Event('change'));
 e.category.value=NEWS_CATEGORIES[0].id;e.source.value='edition';
 assert.deepEqual(f.read(),{category:'all',period:'today',sourceScope:'all'});assert.deepEqual(f.commits,[]);
 e.reset.click();assert.equal(e.category.value,'all');assert.equal(e.period.value,'recent');assert.equal(e.source.value,'all');
 assert.deepEqual(f.commits,[]);assert.equal(f.read().period,'today');
});
test('Apply commits one validated draft and closes with focus restored',()=>{
 const f=fixture(),e=f.elements;e.trigger.click();e.period.value='recent';e.source.value='edition';e.category.value=NEWS_CATEGORIES[0].id;
 assert.equal(f.submit(),false,'the native submit default is prevented');
 assert.deepEqual(f.commits,[{category:NEWS_CATEGORIES[0].id,period:'recent',sourceScope:'edition'}]);
 assert.equal(e.dialog.open,false);assert.equal(e.trigger.attributes.get('aria-expanded'),'false');assert.equal(e.trigger.focused,1);
});
test('close and Escape discard draft values; every reopening starts with compact controls',()=>{
 for(const route of ['close','escape']){
  const f=fixture(),e=f.elements;e.trigger.click();e.period.value='recent';e.source.value='edition';e.advanced.open=true;
  if(route==='close')e.close.click();else assert.equal(e.dialog.dispatchEvent(new Event('cancel',{cancelable:true})),false);
  assert.equal(e.dialog.open,false);assert.deepEqual(f.commits,[]);
  e.trigger.click();assert.equal(e.period.value,'today');assert.equal(e.source.value,'all');assert.equal(e.advanced.open,false);
 }
});
test('invalid form values cannot commit or close a valid open dialog',()=>{
 const f=fixture(),e=f.elements;e.trigger.click();e.category.value='__proto__';f.submit();
 assert.equal(e.dialog.open,true);assert.deepEqual(f.commits,[]);assert.equal(e.trigger.attributes.get('aria-expanded'),'true');
});
test('backdrop closes only outside the actual dialog rectangle',()=>{
 const f=fixture(),e=f.elements;e.trigger.click();
 e.dialog.dispatchEvent(Object.assign(new Event('click'),{clientX:40,clientY:240}));assert.equal(e.dialog.open,true);
 e.dialog.dispatchEvent(Object.assign(new Event('click'),{clientX:10,clientY:20}));assert.equal(e.dialog.open,false);assert.deepEqual(f.commits,[]);
});
test('city handoff closes without stealing return focus from the destination dialog',()=>{
 const f=fixture(),e=f.elements;e.trigger.click();e.city.click();
 assert.equal(e.dialog.open,false);assert.equal(e.trigger.focused,0);assert.deepEqual(f.commits,[]);
});
test('duplicate open gestures do not replace an in-progress draft or create a second modal',()=>{
 const f=fixture(),e=f.elements;e.trigger.click();e.period.value='recent';e.trigger.click();
 assert.equal(e.dialog.shows,1);assert.equal(e.period.value,'recent');
});
test('Apply and Reset have explicit copy in every shipped reader locale',()=>{
 for(const {code} of LOCALES){const labels=newsFilterActionLabels(code);assert.ok(labels.apply.trim());assert.ok(labels.reset.trim());}
 assert.deepEqual(newsFilterActionLabels('ro'),{apply:'Aplică',reset:'Resetează'});
 assert.deepEqual(DEFAULT_NEWS_FILTERS,{category:'all',period:'recent',sourceScope:'all'});
});

function tabEvent(f,target,properties={}){
 f.document.activeElement=target;
 const event=Object.assign(new Event('keydown',{cancelable:true}),{key:'Tab',shiftKey:false,altKey:false,ctrlKey:false,metaKey:false,...properties});
 return {event,uncancelled:f.elements.dialog.dispatchEvent(event)};
}
test('ordinary Tab wraps both real modal boundaries without committing a draft',()=>{
 for(const advanced of [false,true]){
  const f=fixture(),e=f.elements;e.trigger.click();e.advanced.open=advanced;e.category.value=NEWS_CATEGORIES[0].id;
  assert.equal(tabEvent(f,f.apply).uncancelled,false);assert.strictEqual(f.document.activeElement,e.close);assert.equal(e.close.focusOptions.preventScroll,true);
  assert.equal(tabEvent(f,e.close,{shiftKey:true}).uncancelled,false);assert.strictEqual(f.document.activeElement,f.apply);assert.equal(f.apply.focusOptions.preventScroll,true);
  assert.equal(e.dialog.open,true);assert.deepEqual(f.commits,[]);assert.equal(f.read().category,'all');
 }
});
test('Tab boundaries skip hidden, disabled, negative-tabindex and closed-disclosure controls',()=>{
 const f=fixture(),e=f.elements;e.trigger.click();f.apply.disabled=true;
 assert.equal(tabEvent(f,e.reset).uncancelled,false);assert.strictEqual(f.document.activeElement,e.close);
 f.apply.disabled=false;f.apply.hidden=true;e.reset.inert=true;
 assert.equal(tabEvent(f,f.summary).uncancelled,false);assert.strictEqual(f.document.activeElement,e.close,'closed advanced children are excluded even when layout boxes survive');
 e.advanced.open=true;e.city.visibility='hidden';e.source.tabIndex=-1;
 assert.equal(tabEvent(f,f.summary).uncancelled,false);assert.strictEqual(f.document.activeElement,e.close);
 e.source.tabIndex=0;e.source.attributes.set('aria-disabled','true');e.city.visibility='visible';e.city.painted=false;
 assert.equal(tabEvent(f,f.summary).uncancelled,false);assert.strictEqual(f.document.activeElement,e.close);
});
test('ordinary interior Tab and browser shortcut modifiers keep their native behavior',()=>{
 const f=fixture(),e=f.elements;e.trigger.click();
 for(const target of [e.category,e.period,f.summary]){
  assert.equal(tabEvent(f,target).uncancelled,true);assert.strictEqual(f.document.activeElement,target);
 }
 for(const properties of [{ctrlKey:true},{metaKey:true},{altKey:true},{key:'Escape'},{key:'Enter'}]){
  assert.equal(tabEvent(f,f.apply,properties).uncancelled,true);assert.strictEqual(f.document.activeElement,f.apply);
 }
 const prevented=Object.assign(new Event('keydown',{cancelable:true}),{key:'Tab'});prevented.preventDefault();f.document.activeElement=f.apply;
 e.dialog.dispatchEvent(prevented);assert.strictEqual(f.document.activeElement,f.apply);
 e.close.click();assert.equal(tabEvent(f,f.apply).uncancelled,true);assert.strictEqual(f.document.activeElement,f.apply);
});
test('positive tabindex order and a dialog focus entry use the current reachable boundaries',()=>{
 const f=fixture(),e=f.elements;e.trigger.click();e.category.tabIndex=1;
 assert.equal(tabEvent(f,e.category,{shiftKey:true}).uncancelled,false);assert.strictEqual(f.document.activeElement,f.apply);
 assert.equal(tabEvent(f,f.apply).uncancelled,false);assert.strictEqual(f.document.activeElement,e.category);
 assert.equal(tabEvent(f,e.dialog).uncancelled,false);assert.strictEqual(f.document.activeElement,e.category);
 assert.equal(tabEvent(f,e.dialog,{shiftKey:true}).uncancelled,false);assert.strictEqual(f.document.activeElement,f.apply);
});
