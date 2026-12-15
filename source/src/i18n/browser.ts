import {LOCALES,resolveLocale,localeFromUrl,localeFromPreference,localeUrl,t,categoryLabel,type Locale,type MessageKey} from './locale.js';
import {PUBLIC_EDITORIAL_CATEGORIES,type PublicEditorialCategory} from '../iceo/editorial-categories.js';

const LANGUAGE_STORAGE_KEY='dlkt-reader-language-v1';
type LanguageState={manualLocale:Locale|null;countryCode:string|null;languageRegion:string|null};
const languageStates=new WeakMap<Document,LanguageState>();

/** Reader preference and automatic country context never rewrite a profile or a source record. */
export function getLocale():Locale {
  const state=typeof document==='undefined'?undefined:languageStates.get(document);
  return resolveLocale(typeof window==='undefined'?null:window.location.href,typeof navigator==='undefined'?[]:navigator.languages??[navigator.language],state);
}

// An explicit selection or a current country can resolve the reading language before fallback.
export function hasReadingLanguageContext():boolean {
  const state=languageStates.get(document);
  return Boolean(state?.manualLocale||localeFromUrl(window.location.href)||state?.countryCode);
}

/** Only a current estimated city can supply the automatic language context. */
function detectedCountry(event:Event):string|null {
  if(!(event instanceof CustomEvent)||!event.detail||typeof event.detail!=='object'||Array.isArray(event.detail))return null;
  const detail=event.detail as Record<string,unknown>;
  if(detail.estimated!==true||detail.restored!==false||!detail.city||typeof detail.city!=='object'||Array.isArray(detail.city))return null;
  const city=detail.city as Record<string,unknown>;
  return typeof city.countryCode==='string'&&/^[A-Z]{2}$/u.test(city.countryCode)?city.countryCode:null;
}
/** A country-only hint remains usable when the location service cannot match a city. */
function detectedCountryHint(event:Event):{countryCode:string;languageRegion:string|null}|null {
  if(!(event instanceof CustomEvent)||!event.detail||typeof event.detail!=='object'||Array.isArray(event.detail))return null;
  const detail=event.detail as Record<string,unknown>;
  const hasRegion=Object.hasOwn(detail,'languageRegion');
  if(Reflect.ownKeys(detail).length!==(hasRegion?3:2)||!Object.hasOwn(detail,'countryCode')||!Object.hasOwn(detail,'estimated')
    ||detail.estimated!==true||typeof detail.countryCode!=='string'||!/^[A-Z]{2}$/u.test(detail.countryCode)||detail.countryCode==='ZZ')return null;
  if(hasRegion&&(typeof detail.languageRegion!=='string'||!/^[A-Z0-9]{1,3}$/u.test(detail.languageRegion)))return null;
  return {countryCode:detail.countryCode,languageRegion:typeof detail.languageRegion==='string'?detail.languageRegion:null};
}
export function translate(key:MessageKey,params?:Readonly<Record<string,string|number>>):string {return t(getLocale(),key,params);}
export function translatedCategory(category:PublicEditorialCategory):string {return categoryLabel(getLocale(),category);}
/** Presentation alias already used by the local reader; canonical city identity remains unchanged. */
export function cityLabel(city:Readonly<{id:string;name:string;countryCode:string}>):string {
  return city.id==='683506'&&city.countryCode==='RO'?translate('bucharestName'):city.name;
}
export function countryLabel(code:string,fallback=code):string {
  if(!/^[A-Z]{2}$/u.test(code))return fallback;
  try{return new Intl.DisplayNames([getLocale()],{type:'region',fallback:'none'}).of(code)??fallback;}catch{return fallback;}
}
export function languageLabel(code:string,locale:Locale=getLocale()):string {
  try{return new Intl.DisplayNames([locale],{type:'language',fallback:'none'}).of(code)??code;}catch{return code;}
}

/** Appearance stays in its own controller; translation changes only the action label. */
function applyAppearanceLabel():void {
  const button=document.getElementById('reader-theme-toggle');if(!button)return;
  const key:MessageKey=document.documentElement.dataset.readerTheme==='night'?'switchToLightMode':'switchToDarkMode';
  const label=translate(key);button.dataset.i18nLabel=key;
  button.setAttribute('aria-label',label);button.setAttribute('title',label);
}

const FOOTER_LINK_KEYS:Readonly<Record<string,MessageKey>>=Object.freeze({
  '/about':'footerAbout','/sources':'footerSourcesMethod','/organizations':'footerOrganizations','/contact':'footerContact',
  '/company':'footerCompany','/accessibility':'footerAccessibility','/terms':'footerTerms','/privacy':'footerPrivacy',
  '/cookies':'footerCookies','/disclaimer':'footerDisclaimer','#top':'footerBackToTop',
});
/** Localize only the canonical shared footer labels; keep hrefs, brand and arrow node intact. */
function applyFooterLanguage(root:ParentNode):void {
  for(const nav of root.querySelectorAll<HTMLElement>('.site-footer .footer-nav')){
    nav.setAttribute('aria-label',translate('footerInformation'));
  }
  for(const link of root.querySelectorAll<HTMLAnchorElement>('.site-footer .footer-nav .footer-link,.site-footer .footer-bottom .footer-link')){
    const href=link.getAttribute('href'),label=link.firstChild;
    if(!href||!Object.hasOwn(FOOTER_LINK_KEYS,href)||label?.nodeType!==3)continue;
    const key=FOOTER_LINK_KEYS[href];if(!key)continue;
    label.nodeValue=translate(key)+(href==='#top'?' ':'');
  }
}

/** Bind explicitly marked interface nodes and the canonical shared footer labels. Publisher wording is never traversed or replaced. */
export function applyInterfaceLanguage(root:ParentNode=document):void {
  applyAppearanceLabel();
  applyFooterLanguage(root);
  for(const brand of root.querySelectorAll<HTMLElement>('.brand-header,.brand-footer')){brand.lang='en';brand.dir='ltr';brand.setAttribute('translate','no');}
  for(const item of root.querySelectorAll<HTMLElement>('[data-i18n]')){
    const key=item.dataset.i18n as MessageKey|undefined;
    if(key==='photoArchiveLabel'){
      const year=item.dataset.i18nYear;if(year&&/^(?:19|20)\d{2}$/u.test(year))item.textContent=translate(key,{year});
    }else if(key)item.textContent=translate(key);
  }
  for(const item of root.querySelectorAll<HTMLElement>('[data-i18n-label]')){
    const key=item.dataset.i18nLabel as MessageKey|undefined;if(key)item.setAttribute('aria-label',translate(key));
  }
  for(const item of root.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')){
    const key=item.dataset.i18nPlaceholder as MessageKey|undefined;if(key)item.placeholder=translate(key);
  }
  // Existing native topic inputs retain their identity, selection and private persistence behavior.
  for(const input of root.querySelectorAll<HTMLInputElement>('input[name="topic"]')){
    if(!(PUBLIC_EDITORIAL_CATEGORIES as readonly string[]).includes(input.value))continue;
    const span=input.parentElement?.querySelector('span');if(span)span.textContent=translatedCategory(input.value as PublicEditorialCategory);
  }
}

export function setupLanguage(options:Readonly<{updateUrl?:boolean}>={}):void {
  const picker=document.getElementById('reader-language');
  if(!(picker instanceof HTMLSelectElement))throw Error('I18N_PICKER_MISSING');
  for(const locale of LOCALES){
    const option=document.createElement('option');option.value=locale.code;option.lang=locale.code;option.dir=locale.direction;option.textContent=locale.nativeName;picker.append(option);
  }
  let manualLocale:Locale|null=null;
  try{manualLocale=localeFromPreference(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));}catch{/* Unavailable storage leaves the picker usable. */}
  const state:LanguageState={manualLocale,countryCode:null,languageRegion:null};languageStates.set(document,state);
  let applied:Locale|null=null;
  const apply=():void=>{
    const locale=getLocale(),definition=LOCALES.find(value=>value.code===locale);
    if(!definition)throw Error('I18N_CATALOG_INVALID');
    document.documentElement.lang=locale;document.documentElement.dir=definition.direction;picker.value=locale;
    applyInterfaceLanguage();
    if(applied!==locale){applied=locale;document.dispatchEvent(new CustomEvent('dlkt:language-changed',{detail:{locale}}));}
  };
  picker.addEventListener('change',()=>{
    const locale=localeFromPreference(picker.value);if(!locale)return;
    state.manualLocale=locale;
    try{window.localStorage.setItem(LANGUAGE_STORAGE_KEY,locale);}catch{/* The current visit still uses the manual choice. */}
    if(options.updateUrl!==false)history.pushState(null,'',localeUrl(window.location.href,locale));apply();
  });
  const applyCountry=(country:string,languageRegion:string|null):void=>{
    if(state.countryCode===country&&state.languageRegion===languageRegion)return;
    state.countryCode=country;state.languageRegion=languageRegion;apply();
  };
  document.addEventListener('dlkt:city-selected',event=>{
    const country=detectedCountry(event);
    if(country!==null&&country!==state.countryCode)applyCountry(country,null);
  });
  document.addEventListener('dlkt:country-detected',event=>{
    const hint=detectedCountryHint(event);
    if(hint)applyCountry(hint.countryCode,hint.languageRegion);
  });
  window.addEventListener('popstate',apply);
  window.addEventListener('languagechange',apply);
  // Entry controllers may update contextual labels, but never the source content.
  document.addEventListener('dlkt:entry-view',()=>applyInterfaceLanguage());
  document.addEventListener('dlkt:theme-changed',applyAppearanceLabel);
  apply();
}

