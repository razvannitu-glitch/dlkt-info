import type {Locale} from '../i18n/catalog.js';
import type {NewsStreamFilter} from './news-stream.js';
import type {NewsPeriod} from './news-day.js';
import type {NewsSourceScope} from './news-page-contracts.js';
import {isNewsCategoryId} from './news-taxonomy.js';

export interface NewsFilterSelection {
 readonly complete?:boolean;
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
 if(category!=='complete'&&category!=='all'&&category!=='other'&&!isNewsCategoryId(category))return null;
 if(period!=='today'&&period!=='recent'||sourceScope!=='all'&&sourceScope!=='edition')return null;
 return category==='complete'?{category:'all',period,sourceScope,complete:true}:{category,period,sourceScope};
}

const completeLabel:Readonly<Record<Locale,string>>={
 en:'Complete edition',ro:'Ediția completă',fr:'Édition complète',es:'Edición completa',pt:'Edição completa',de:'Vollständige Ausgabe',
 it:'Edizione completa',nl:'Volledige editie',pl:'Pełne wydanie',tr:'Tam sayı',ru:'Полный выпуск',uk:'Повний випуск',
 ar:'النسخة الكاملة',he:'המהדורה המלאה',fa:'نسخهٔ کامل',ur:'مکمل ایڈیشن',hi:'पूरा संस्करण',bn:'সম্পূর্ণ সংস্করণ',
 'zh-Hans':'完整版本','zh-Hant':'完整版本',ja:'完全版',ko:'전체판',id:'Edisi lengkap',ms:'Edisi penuh',
 vi:'Ấn bản đầy đủ',th:'ฉบับเต็ม',sw:'Toleo kamili',ta:'முழுப் பதிப்பு',te:'పూర్తి సంచిక',fil:'Buong edisyon',
};
export const completeNewsEditionLabel=(locale:Locale):string=>completeLabel[locale];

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

/** Scope keyboard boundaries to controls that are currently reachable in this modal. */
function filterTabStops(dialog:HTMLDialogElement):readonly HTMLElement[] {
 const view=dialog.ownerDocument.defaultView;
 return [...dialog.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],summary,[tabindex]')].filter(node=>{
  if(node.tabIndex<0||node.hidden||node.inert||node.matches(':disabled,[aria-disabled="true"]')||node.getClientRects().length===0)return false;
  const style=view?.getComputedStyle(node);
  if(style?.display==='none'||style?.visibility==='hidden'||style?.visibility==='collapse')return false;
  for(let parent=node.parentElement;parent&&parent!==dialog;parent=parent.parentElement){
   if(parent.hidden||parent.inert)return false;
   if(parent.tagName==='DETAILS'&&!(parent as HTMLDetailsElement).open&&!parent.querySelector(':scope > summary')?.contains(node))return false;
  }
  return true;
 }).sort((left,right)=>(left.tabIndex>0?left.tabIndex:Number.MAX_SAFE_INTEGER)-(right.tabIndex>0?right.tabIndex:Number.MAX_SAFE_INTEGER));
}

/** Native modality keeps the page inert; explicit boundary wrapping keeps ordinary Tab inside. */
export function bindNewsFilters(elements:NewsFilterElements,read:()=>NewsFilterSelection,apply:(selection:NewsFilterSelection)=>void):void {
 const {dialog,trigger,form,category,period,source,reset,close:closeButton,city,advanced}=elements;
 let returnFocus=true;
 const write=(selection:NewsFilterSelection):void=>{
  category.value=selection.complete?'complete':selection.category;period.value=selection.period;source.value=selection.sourceScope;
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
 dialog.addEventListener('keydown',event=>{
  if(!dialog.open||event.key!=='Tab'||event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey)return;
  const stops=filterTabStops(dialog),first=stops[0],last=stops[stops.length-1],active=dialog.ownerDocument.activeElement;
  const destination=event.shiftKey?last:first,boundary=event.shiftKey?first:last;
  if(!destination){event.preventDefault();closeButton.focus({preventScroll:true});return;}
  if(active===boundary||active===dialog||!dialog.contains(active)){
   event.preventDefault();destination.focus({preventScroll:true});
  }
 });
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
