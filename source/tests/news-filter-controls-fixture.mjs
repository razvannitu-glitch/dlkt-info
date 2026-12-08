import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {bindNewsFilters} from '../.build/src/iceo/news-filters.js';

/** Run the shipped browser binding with its actual filter controller.
 * Native geometry, focus containment and top-layer behavior belong to browser QA. */
export function newsFilterControls(initial={category:'all',period:'today',sourceScope:'all'}){
 const source=readFileSync('.build/src/iceo/browser.js','utf8');
 const start=source.indexOf('bindNewsFilters({'),end=source.indexOf('// Automatic location and saved choices',start);
 assert.ok(start>=0&&end>start,'the compiled reader binds its filter controller');
 const binding=source.slice(start,end),document={activeElement:null};
 class Control extends EventTarget {
  value='';open=false;attributes=new Map();focusCount=0;focusOptions=null;changes=0;
  setAttribute(name,value){this.attributes.set(name,value);}
  focus(options){this.focusCount++;this.focusOptions=options;document.activeElement=this;}
  click(){this.dispatchEvent(new Event('click'));}
 }
 class Dialog extends Control {
  showModal(){this.open=true;}
  close(){this.open=false;this.dispatchEvent(new Event('close'));}
  getBoundingClientRect(){return {left:20,right:300,top:200,bottom:600};}
 }
 const elements={dialog:new Dialog(),trigger:new Control(),form:new Control(),category:new Control(),period:new Control(),source:new Control(),reset:new Control(),close:new Control(),city:new Control(),advanced:new Control()};
 const language=new Control();language.value='ro';language.addEventListener('change',()=>language.changes++);
 const nodes=new Map([
  ['#home-news-options',elements.dialog],['#home-news-options-toggle',elements.trigger],['#home-news-options-form',elements.form],
  ['#home-news-category',elements.category],['#home-news-period',elements.period],['#home-news-source-scope',elements.source],
  ['#home-news-reset',elements.reset],['#home-news-options-close',elements.close],['#home-city',elements.city],['#home-news-advanced',elements.advanced],
  ['#reader-language',language],
 ]);
 const commits=[],context={completeNewsEdition:initial.complete===true,bindNewsFilters,newsFilter:initial.category,newsPeriod:initial.period,newsSourceScope:initial.sourceScope,
  required(selector){assert.ok(nodes.has(selector),'the binding only reaches known controls: '+selector);return nodes.get(selector);},
  renderDiscovery(){commits.push(selection());},
 };
 function selection(){return {category:context.newsFilter,period:context.newsPeriod,sourceScope:context.newsSourceScope};}
 runInNewContext(binding,context);
 return {binding,elements,document,language,commits,read:selection,submit:()=>elements.form.dispatchEvent(new Event('submit',{cancelable:true}))};
}
