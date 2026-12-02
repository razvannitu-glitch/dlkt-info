import {LOCALES,localeFromPreference,t,type Locale} from '../i18n/locale.js';
import {editorialTranslationMessages} from '../i18n/editorial-translation-messages.js';
import {safeLink} from './card-validation.js';
import {newsOriginalLanguage,type NewsStorySource} from './news-page-contracts.js';
import {editorialPlainText,validEditorialTranslationQuery,type EditorialTranslationQuery} from './editorial-translation-contracts.js';
import {
 createEditorialTranslationController,mountEditorialTranslationView,validEditorialTranslationBranding,
 type EditorialTranslationBranding,type EditorialTranslationBrowserContext,type EditorialTranslationBrowserOptions,
} from './editorial-translation-browser.js';

/** Reviewed build choice. URL parameters, browser storage and DOM data cannot enable this feature. */
export const EDITORIAL_TRANSLATION_READER_ENABLED=false;
export interface EditorialTranslationReaderOptions {
 readonly host:HTMLElement;
 readonly locale:Locale;
 readonly enabled?:boolean;
 readonly branding:EditorialTranslationBranding|null;
 readonly fetcher?:typeof fetch;
 readonly now?:()=>number;
 readonly schedule?:EditorialTranslationBrowserOptions['schedule'];
}
export interface EditorialTranslationReader {
 register(node:HTMLElement,source:NewsStorySource,epoch:string|null):void;
 retain(current:HTMLElement,incoming:HTMLElement):void;
 setLocale(locale:Locale):void;
 setContext(key:string):void;
 afterRender():void;
 reset():void;
 dispose():void;
}
/** Build a public reference only. The server independently resolves the original and its current rights. */
export function editorialTranslationReaderContext(source:NewsStorySource,epoch:string|null,targetLanguage:Locale):EditorialTranslationBrowserContext|null {
 let query:EditorialTranslationQuery,title:string,summary:string|undefined;
 if(source.kind==='global'){
  const card=source.card;if(card.kind!=='publication'||card.dateLabel!=='Published')return null;
  query={id:card.id,revision:card.contentHash,cityId:null,epoch,targetLanguage};title=card.title;summary=card.summary;
 }else{
  const article=source.card.news;
  if(!article||source.card.kind!=='local-news'||source.card.id!==article.id)return null;
  query={id:article.id,revision:article.documentHash,cityId:article.cityId,epoch,targetLanguage};
  title=article.title;summary=article.summary;
 }
 if(!validEditorialTranslationQuery(query)||!editorialPlainText(title,4000)||summary!==undefined&&!editorialPlainText(summary,1000))return null;
 return Object.freeze({query:Object.freeze(query),originalFields:Object.freeze({title,...(summary===undefined?{}:{summary})})});
}
interface OriginalProvenance {
 readonly publisher:string;readonly url:string;readonly publishedAt:string;readonly attribution:string;
 readonly byline:string|null;readonly licenseUrl:string|null;readonly language:string;
}
interface RegisteredOriginal {
 readonly source:NewsStorySource;readonly epoch:string|null;readonly context:EditorialTranslationBrowserContext;
 readonly provenance:OriginalProvenance;readonly reference:string;readonly fingerprint:string;readonly button:HTMLButtonElement;
}
const inert:EditorialTranslationReader=Object.freeze({
 register(){},retain(){},setLocale(){},setContext(){},afterRender(){},reset(){},dispose(){},
});
/** One request owner and one dialog; card bindings contain no request or per-card event handler. */
export function createEditorialTranslationReader(options:EditorialTranslationReaderOptions):EditorialTranslationReader {
 const branding=options.branding;
 if(options.enabled!==true||!validEditorialTranslationBranding(branding))return inert;
 if(localeFromPreference(options.locale)!==options.locale)throw Error('I18N_LOCALE_INVALID');
 const host=options.host,document=host.ownerDocument,view=document.defaultView;
 if(!view)return inert;
 const win=view as Window&typeof globalThis;
 let locale=options.locale,contextKey='',disposed=false;
 const controller=createEditorialTranslationController({enabled:true,
  ...(options.fetcher===undefined?{}:{fetcher:options.fetcher}),
  ...(options.now===undefined?{}:{now:options.now}),
  ...(options.schedule===undefined?{}:{schedule:options.schedule})});
 const originals=new WeakMap<HTMLElement,RegisteredOriginal>(),owners=new WeakMap<HTMLButtonElement,HTMLElement>();
 let dialog:HTMLDialogElement|null=null,originalHost:HTMLElement|null=null,translationHost:HTMLElement|null=null,closeButton:HTMLButtonElement|null=null;
 let unmount:(()=>void)|null=null,observer:MutationObserver|null=null;
 let selected:Readonly<{node:HTMLElement;fingerprint:string;button:HTMLButtonElement}>|null=null;
 const close=(restoreFocus=true):void=>{
  const previous=selected;selected=null;observer?.disconnect();observer=null;controller.setContext(null);
  if(dialog?.open)dialog.close();
  originalHost?.replaceChildren();
  if(restoreFocus&&previous?.button.isConnected)previous.button.focus({preventScroll:true});
 };
 const refresh=():void=>{
  if(!selected)return;
  const current=originals.get(selected.node);
  if(!selected.node.isConnected||!host.contains(selected.node)||!current||current.fingerprint!==selected.fingerprint
   ||!current.button.isConnected||!host.contains(current.button))close(false);
 };
 const remount=():void=>{
  if(!dialog||!translationHost||!closeButton)return;
  const direction=LOCALES.find(value=>value.code===locale)?.direction??'auto';
  dialog.lang=locale;dialog.dir=direction;closeButton.textContent=t(locale,'close');
  unmount?.();unmount=mountEditorialTranslationView(translationHost,controller,{locale,branding});
 };
 const ensureDialog=():void=>{
  if(dialog)return;
  dialog=document.createElement('dialog');dialog.id='editorial-reading-dialog';dialog.className='focus-dialog';dialog.setAttribute('aria-labelledby','editorial-reading-original-title');
  closeButton=document.createElement('button');closeButton.type='button';closeButton.className='text-button';
  closeButton.addEventListener('click',()=>close());
  originalHost=document.createElement('section');originalHost.className='glance-detail-body';
  translationHost=document.createElement('div');translationHost.className='card-content glance-detail-body';
  originalHost.setAttribute('data-editorial-original-copy','');
  dialog.append(closeButton,originalHost,translationHost);
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('close',()=>{if(selected)close(false);});
  host.append(dialog);remount();
 };
 const originalCopy=(record:RegisteredOriginal):void=>{
  if(!originalHost)return;
  originalHost.replaceChildren();
  const originalText=(tag:'h2'|'p',text:string):HTMLElement=>{
   const element=document.createElement(tag);element.textContent=text;element.lang=record.provenance.language;
   element.dir='auto';element.setAttribute('translate','no');return element;
  };
  const title=originalText('h2',record.context.originalFields.title??'');title.id='editorial-reading-original-title';
  const heading=document.createElement('div'),headingBody=document.createElement('div');heading.className='dialog-header';headingBody.append(title);heading.append(headingBody);originalHost.append(heading);
  if(record.context.originalFields.summary!==undefined)originalHost.append(originalText('p',record.context.originalFields.summary));
  const publisher=originalText('p',record.provenance.publisher),date=document.createElement('time');
  date.dateTime=record.provenance.publishedAt;date.textContent=record.provenance.publishedAt;publisher.append(document.createTextNode(' · '),date);
  const link=document.createElement('a');link.href=record.provenance.url;link.target='_blank';link.rel='noopener noreferrer';
  link.textContent=t(locale,'openSource');link.className='text-button';originalHost.append(publisher,link);
  if(record.provenance.byline)originalHost.append(originalText('p',record.provenance.byline));
  if(record.provenance.attribution)originalHost.append(originalText('p',record.provenance.attribution));
  if(record.provenance.licenseUrl){
   const license=document.createElement('a');license.href=record.provenance.licenseUrl;license.target='_blank';license.rel='noopener noreferrer';
   license.textContent=record.provenance.licenseUrl;license.className='insight-hash';originalHost.append(license);
  }
 };
 const open=(node:HTMLElement):void=>{
  const record=originals.get(node);
  if(disposed||!record||!node.isConnected||!host.contains(node)||!record.button.isConnected)return;
  if(selected?.node===node&&selected.fingerprint===record.fingerprint&&dialog?.open)return;
  close(false);ensureDialog();originalCopy(record);
  const query=Object.freeze({...record.context.query,targetLanguage:locale});
  controller.setContext({query,originalFields:record.context.originalFields});
  selected=Object.freeze({node,fingerprint:record.fingerprint,button:record.button});
  if(typeof win.MutationObserver==='function'){observer=new win.MutationObserver(refresh);observer.observe(host,{childList:true,subtree:true});}
  dialog?.showModal();
  // This is reached only from the user's delegated button click.
  void controller.load();
 };
 const click=(event:Event):void=>{
  if(disposed||!(event.target instanceof win.Element))return;
  const button=event.target.closest<HTMLButtonElement>('button[data-editorial-translation-open]');
  if(!button||!host.contains(button))return;
  const owner=owners.get(button);if(!owner)return;
  event.preventDefault();open(owner);
 };
 host.addEventListener('click',click);
 const reader:EditorialTranslationReader={
  register(node,source,epoch){
   if(disposed)return;
   const context=editorialTranslationReaderContext(source,epoch,locale),url=safeLink(source.card.sourceUrl);
   if(!context||!url){
    const previous=originals.get(node);previous?.button.remove();originals.delete(node);delete node.dataset.editorialReference;refresh();return;
   }
   const article=source.kind==='local'?source.card.news:undefined;
   const publishedAt=source.kind==='global'?source.card.date:article!.publishedAt;
   const byline=source.kind==='global'?source.card.byline:article?.byline,license=source.kind==='global'?source.card.licenseUrl:article?.licenseUrl;
   const provenance:OriginalProvenance=Object.freeze({publisher:source.card.publisher,url,publishedAt,
    attribution:source.kind==='global'?source.card.attribution:article!.attribution,byline:byline??null,
    licenseUrl:license===undefined?null:safeLink(license),language:newsOriginalLanguage(source)??''});
   const reference=JSON.stringify([source.kind,context.query.id,context.query.revision,context.query.cityId,epoch]);
   const fingerprint=JSON.stringify([reference,context.originalFields,provenance]);
   const previous=originals.get(node),button=previous?.button??document.createElement('button');
   button.type='button';button.className='text-button';button.dataset.editorialTranslationOpen='true';button.textContent=editorialTranslationMessages(locale).translate;
   if(!previous)node.append(button);
   originals.set(node,Object.freeze({source,epoch,context,provenance,reference,fingerprint,button}));owners.set(button,node);
   node.dataset.editorialReference=reference;refresh();
  },
  retain(current,incoming){
   if(disposed)return;
   const root=originals.get(incoming);if(root)reader.register(current,root.source,root.epoch);
   const fresh=new Map<string,RegisteredOriginal>();
   for(const node of incoming.querySelectorAll<HTMLElement>('[data-editorial-reference]')){
    const value=originals.get(node);if(value)fresh.set(value.reference,value);
   }
   // Extra source pages already open in the retained DOM keep their own exact receipt.
   for(const node of current.querySelectorAll<HTMLElement>('[data-editorial-reference]')){
    const value=fresh.get(node.dataset.editorialReference??'');if(value)reader.register(node,value.source,value.epoch);
   }
   refresh();
  },
  setLocale(next){
   if(disposed||next===locale)return;
   if(localeFromPreference(next)!==next)throw Error('I18N_LOCALE_INVALID');
   close(false);locale=next;remount();reader.afterRender();
  },
  setContext(key){if(disposed||key===contextKey)return;contextKey=key;close(false);},
  afterRender(){
   if(disposed)return;
   for(const button of host.querySelectorAll<HTMLButtonElement>('button[data-editorial-translation-open]')){
    if(owners.has(button))button.textContent=editorialTranslationMessages(locale).translate;
   }
   refresh();
  },
  reset(){if(!disposed)close(false);},
  dispose(){
   if(disposed)return;close(false);disposed=true;host.removeEventListener('click',click);unmount?.();unmount=null;controller.dispose();dialog?.remove();dialog=null;
   for(const node of host.querySelectorAll<HTMLElement>('[data-editorial-reference]')){
    const record=originals.get(node);if(record){record.button.remove();originals.delete(node);delete node.dataset.editorialReference;}
   }
  },
 };
 return Object.freeze(reader);
}
