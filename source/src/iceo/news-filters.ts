import type {Locale} from '../i18n/catalog.js';
import type {NewsStreamFilter} from './news-stream.js';
import type {NewsPeriod} from './news-day.js';
import type {NewsSourceScope} from './news-page-contracts.js';
import {isNewsCategoryId} from './news-taxonomy.js';

export interface NewsFilterSelection {
 readonly category:NewsStreamFilter;
 readonly period:NewsPeriod;
 readonly sourceScope:NewsSourceScope;
}
export interface NewsFilterElements {
 readonly dialog:HTMLDialogElement;
 readonly trigger:HTMLButtonElement;
 readonly form:HTMLFormElement;
 readonly category:HTMLSelectElement;
 readonly period:HTMLSelectElement;
 readonly source:HTMLSelectElement;
 readonly reset:HTMLButtonElement;
 readonly close:HTMLButtonElement;
 readonly city:HTMLButtonElement;
 readonly advanced:HTMLDetailsElement;
}
export const DEFAULT_NEWS_FILTERS:NewsFilterSelection=Object.freeze({category:'all',period:'recent',sourceScope:'all'});

/** A draft cannot change reader language, geography or the live selection before Apply. */
export function readNewsFilterSelection(category:string,period:string,sourceScope:string):NewsFilterSelection|null {
 if(category!=='all'&&category!=='other'&&!isNewsCategoryId(category))return null;
 if(period!=='today'&&period!=='recent'||sourceScope!=='all'&&sourceScope!=='edition')return null;
 return {category,period,sourceScope};
}

const actionRows:Readonly<Record<Locale,readonly [string,string]>>={
 en:['Apply','Reset'],ro:['Aplică','Resetează'],fr:['Appliquer','Réinitialiser'],es:['Aplicar','Restablecer'],
 pt:['Aplicar','Repor'],de:['Anwenden','Zurücksetzen'],it:['Applica','Reimposta'],nl:['Toepassen','Herstellen'],
 pl:['Zastosuj','Resetuj'],tr:['Uygula','Sıfırla'],ru:['Применить','Сбросить'],uk:['Застосувати','Скинути'],
 ar:['تطبيق','إعادة ضبط'],he:['החלה','איפוס'],fa:['اعمال','بازنشانی'],ur:['لاگو کریں','دوبارہ ترتیب دیں'],
 hi:['लागू करें','रीसेट करें'],bn:['প্রয়োগ করুন','রিসেট করুন'],'zh-Hans':['应用','重置'],'zh-Hant':['套用','重設'],
 ja:['適用','リセット'],ko:['적용','초기화'],id:['Terapkan','Atur ulang'],ms:['Gunakan','Tetapkan semula'],
 vi:['Áp dụng','Đặt lại'],th:['ใช้','รีเซ็ต'],sw:['Tumia','Weka upya'],ta:['பயன்படுத்து','மீட்டமை'],
 te:['వర్తింపజేయి','రీసెట్ చేయి'],fil:['Ilapat','I-reset'],
};
export function newsFilterActionLabels(locale:Locale):Readonly<{apply:string;reset:string}> {
 const [apply,reset]=actionRows[locale];return {apply,reset};
}

/** Native modal semantics supply focus containment, inert background and Escape. */
export function bindNewsFilters(elements:NewsFilterElements,read:()=>NewsFilterSelection,apply:(selection:NewsFilterSelection)=>void):void {
 const {dialog,trigger,form,category,period,source,reset,close:closeButton,city,advanced}=elements;
 let returnFocus=true;
 const write=(selection:NewsFilterSelection):void=>{
  category.value=selection.category;period.value=selection.period;source.value=selection.sourceScope;
 };
 const close=(restore=true):void=>{
  if(!dialog.open)return;
  returnFocus=restore;dialog.close();trigger.setAttribute('aria-expanded','false');
 };
 trigger.addEventListener('click',()=>{
  if(dialog.open)return;
  write(read());advanced.open=false;returnFocus=true;dialog.showModal();trigger.setAttribute('aria-expanded','true');
 });
 reset.addEventListener('click',()=>write(DEFAULT_NEWS_FILTERS));
 closeButton.addEventListener('click',()=>close());
 dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
 dialog.addEventListener('close',()=>{
  if(dialog.open)return;
  trigger.setAttribute('aria-expanded','false');
  if(returnFocus)trigger.focus({preventScroll:true});
  returnFocus=true;
 });
 dialog.addEventListener('click',event=>{
  if(event.target!==dialog)return;
  const rect=dialog.getBoundingClientRect();
  if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)close();
 });
 // The city chooser owns the next modal and its return focus.
 city.addEventListener('click',()=>close(false),{capture:true});
 form.addEventListener('submit',event=>{
  event.preventDefault();
  const selection=readNewsFilterSelection(category.value,period.value,source.value);
  if(!selection)return;
  close();apply(selection);
 });
}
