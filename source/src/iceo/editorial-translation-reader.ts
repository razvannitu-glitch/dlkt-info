import {LOCALES,localeFromPreference,t,type Locale} from '../i18n/locale.js';
import {languageLabel} from '../i18n/browser.js';
import {editorialTranslationMessages} from '../i18n/editorial-translation-messages.js';
import {safeLink} from './card-validation.js';
import {newsSourceForUrl,localNewsPublisherTerms} from '../local/news-policy.js';
import {newsOriginalLanguage,newsTranslationContext,type NewsStorySource} from './news-page-contracts.js';
import {editorialSameLanguage,matchesEditorialOriginal,preparedTranslationShape,sameEditorialReadingText,validEditorialTranslationReply,type PreparedTranslationReading} from './editorial-translation-contracts.js';
import {
 createEditorialTranslationController,mountEditorialTranslationView,validEditorialTranslationBranding,
 type EditorialTranslationBranding,type EditorialTranslationBrowserContext,type EditorialTranslationBrowserOptions,
} from './editorial-translation-browser.js';

/** Reviewed build choice. URL parameters, browser storage and DOM data cannot enable this feature. */
export const EDITORIAL_TRANSLATION_READER_ENABLED=true;
export interface EditorialTranslationReaderOptions {
 readonly host:HTMLElement;
 readonly locale:Locale;
 readonly enabled?:boolean;
 /** Translate only visible exact title/excerpt leaves when explicitly enabled. */
 readonly automatic?:boolean;
 readonly branding:EditorialTranslationBranding|null;
 readonly fetcher?:typeof fetch;
 readonly now?:()=>number;
 readonly schedule?:EditorialTranslationBrowserOptions['schedule'];
}
type TranslationActivation='automatic'|'on-request'|'prepared-only';
export interface EditorialTranslationReader {
 register(node:HTMLElement,source:NewsStorySource,epoch:string|null,activation?:TranslationActivation,prepared?:PreparedTranslationReading):void;
 retain(current:HTMLElement,incoming:HTMLElement):void;
 setLocale(locale:Locale):void;
 setContext(key:string):void;
 afterRender():void;
 reset():void;
 dispose():void;
}
/** Build a public reference only. The server independently resolves the original and its current rights. */
export function editorialTranslationReaderContext(source:NewsStorySource,epoch:string|null,targetLanguage:Locale):EditorialTranslationBrowserContext|null {
 return newsTranslationContext(source,epoch,targetLanguage);
}
interface OriginalProvenance {
 readonly publisher:string;readonly url:string;readonly publishedAt:string;readonly attribution:string;
 readonly byline:string|null;readonly licenseUrl:string|null;readonly publisherTermsUrl:string|null;readonly language:string;
}
interface RegisteredOriginal {
 readonly confirmedLocale:Locale|null;readonly guarded:boolean;readonly activation:TranslationActivation;
 readonly source:NewsStorySource;readonly epoch:string|null;readonly context:EditorialTranslationBrowserContext;readonly prepared?:PreparedTranslationReading;
 readonly provenance:OriginalProvenance;readonly reference:string;readonly fingerprint:string;readonly button:HTMLButtonElement;
}

/** A retained original is restored from its exact admitted receipt, never
 * from a previous UI placeholder. Reviewed and translated projections belong
 * to their own presentation owner and must not be overwritten. */
function reconcileOriginalFields(node:HTMLElement,context:EditorialTranslationBrowserContext):void {
 if(node.dataset.readingGuard!=='true'&&node.dataset.readingFields!=='original')return;
 const normalize=(text:string):string=>text.trim().replace(/\s+/gu,' ');
 let repaired=false;
 for(const element of node.querySelectorAll<HTMLElement>('[data-reading-field]')){
  const field=element.dataset.readingField;
  if((field!=='title'&&field!=='summary')||element.dataset.editorialOriginalField!==field
   ||element.closest('[data-editorial-reference]')!==node||element.childElementCount!==0)continue;
  const status=field==='title'?'readingTitle':'readingSummary';
  if(node.dataset[status]!=='original'&&node.dataset[status]!=='unavailable')continue;
  const source=context.originalFields[field]??'';
  const original=field==='summary'&&normalize(source)===normalize(context.originalFields.title??'')?'':source;
  if(element.textContent===original)continue;
  element.textContent=original;element.lang='und';element.dir='auto';element.setAttribute('translate','no');
  // Damaged visible wording is not an independent language receipt.
  node.dataset[status]='unavailable';repaired=true;
 }
 if(repaired){node.dataset.readingGuard='true';node.dataset.readingFields='unavailable';}
}

// Only the reviewed edition or local source can establish that an original already matches the reader.
function nativeOriginal(record:RegisteredOriginal,locale:Locale):boolean {
 const language=record.provenance.language;
 return record.confirmedLocale===locale||!record.guarded&&(language===locale||(language!==''&&editorialSameLanguage(language,locale)));
}

export const EDITORIAL_TRANSLATION_AUTO_LIMITS=Object.freeze({concurrent:2,queued:24,nodes:128,attempts:80,screeningsPerMinute:120} as const);
interface AutomaticField {
 readonly element:HTMLElement;readonly field:'title'|'summary';readonly native:boolean;readonly initial:string;
 readonly language:string;readonly direction:string;readonly translate:string|null;
 projected:string|null;
}
interface ReadingLanguageNote {
 readonly element:HTMLElement;readonly text:string;readonly title:string;projected:string|null;
}
interface AutomaticOriginal {
 readonly node:HTMLElement;readonly fingerprint:string;readonly fields:readonly AutomaticField[];
 readonly status:HTMLElement;readonly attribution:HTMLElement;readonly badge:HTMLImageElement;
 readonly languageNotes:readonly ReadingLanguageNote[];readonly extraLanguage:HTMLElement|null;
 job:string|null;visible:boolean;badgeFailed:boolean;
}
interface AutomaticJob {
 readonly key:string;readonly context:EditorialTranslationBrowserContext;readonly prepared?:PreparedTranslationReading;readonly preparedOnly?:boolean;
 readonly nodes:Set<HTMLElement>;controller:ReturnType<typeof createEditorialTranslationController>|null;
 state:ReturnType<typeof createEditorialTranslationController>['state']|null;
 unsubscribe:(()=>void)|null;cancelExpiry:(()=>void)|null;started:boolean;settled:boolean;completed:boolean;delivery:'prepared'|'request'|'manual'|null;
}
interface AutomaticReader {
 accept(node:HTMLElement,fingerprint:string,state:AutomaticJob['state']):void;
 afterRender():void;refresh():void;invalidate(preserveCompleted?:boolean):void;dispose():void;
}
/** Bounded, visible-original projection. Canonical cards, source identity and provenance are never rewritten. */
function createAutomaticReader(
 host:HTMLElement,originals:WeakMap<HTMLElement,RegisteredOriginal>,options:EditorialTranslationReaderOptions,
 branding:EditorialTranslationBranding,currentLocale:()=>Locale,
):AutomaticReader {
 const document=host.ownerDocument,win=document.defaultView;
 if(options.automatic!==true||!win||typeof win.IntersectionObserver!=='function')return {accept(){},afterRender(){},refresh(){},invalidate(){},dispose(){}};
 const observedNodes=new Set<HTMLElement>(),preflightDenied=new WeakMap<HTMLElement,string>();
 const clock=options.now??Date.now;
 const schedule=options.schedule??((callback:()=>void,delay:number)=>{const timer=setTimeout(callback,delay);return ()=>clearTimeout(timer);});
 const nodes=new Map<HTMLElement,AutomaticOriginal>(),jobs=new Map<string,AutomaticJob>(),queue:AutomaticJob[]=[];
 // A valid attached pair may be projected again after its offscreen view is recycled.
 // This weak record only prevents a later expiry from silently starting a provider request.
 let completedPrepared=new WeakMap<HTMLElement,string>();
 let active=0,attempts=0,screenings=0,screenMinute=-1,generation=0,disposed=false;
 let cancelScreenWake:(()=>void)|null=null;
 let mutations:MutationObserver|null=null;
 const connected=(node:HTMLElement):boolean=>node.isConnected&&host.contains(node);
 const jobKey=(record:RegisteredOriginal):string=>JSON.stringify([{...record.context.query,targetLanguage:currentLocale()},record.fingerprint]);
 // An exact user-requested pair or a genuine headline-only original can be
 // projected for this card and locale without a new automatic request.
 const eligible=(record:RegisteredOriginal|undefined):boolean=>record!==undefined&&!nativeOriginal(record,currentLocale())
  &&(record.activation==='automatic'||record.activation==='prepared-only'&&(record.prepared?.reading.query.targetLanguage===currentLocale()
   ||jobs.get(jobKey(record))?.delivery==='manual'));
 const valid=(entry:AutomaticOriginal):boolean=>{
  const record=originals.get(entry.node);
  return connected(entry.node)&&record?.fingerprint===entry.fingerprint&&eligible(record);
 };
 const owns=(entry:AutomaticOriginal,field:AutomaticField):boolean=>entry.node.contains(field.element)
  &&field.element.closest('[data-editorial-reference]')===entry.node
  &&field.element.dataset.editorialOriginalField===field.field&&field.element.childElementCount===0;
 const updateOriginalNote=(entry:AutomaticOriginal):void=>{
  if(originals.get(entry.node)?.fingerprint!==entry.fingerprint)return;
  for(const note of entry.node.querySelectorAll<HTMLElement>('[data-reading-original-note]')){
   if(note.closest('[data-editorial-reference]')!==entry.node)continue;
   note.hidden=entry.node.dataset.readingTitle!=='unavailable';
   note.textContent=t(currentLocale(),'originalTitle');note.lang=currentLocale();
  }
 };
 const restore=(entry:AutomaticOriginal):void=>{
  for(const field of entry.fields){
   if(field.projected!==null&&owns(entry,field)&&field.element.textContent===field.projected){
    field.element.textContent=field.initial;field.element.lang=field.language;field.element.dir=field.direction;
    if(field.translate===null)field.element.removeAttribute('translate');else field.element.setAttribute('translate',field.translate);
   }
   field.projected=null;
  }
  for(const note of entry.languageNotes){
   if(note.projected!==null&&note.element.textContent===note.projected&&note.element.closest('[data-editorial-reference]')===entry.node){
    note.element.textContent=note.text;note.element.title=note.title;delete note.element.dataset.detectedOriginalLanguage;
   }
   note.projected=null;
  }
  if(entry.extraLanguage){entry.extraLanguage.hidden=true;entry.extraLanguage.textContent='';delete entry.extraLanguage.dataset.detectedOriginalLanguage;}
  entry.attribution.hidden=true;
  if(entry.node.dataset.readingGuard){
   entry.node.dataset.readingFields='unavailable';
   for(const field of entry.fields)entry.node.dataset[field.field==='title'?'readingTitle':'readingSummary']=field.native?'original':'unavailable';
   const record=originals.get(entry.node);
   if(record?.fingerprint===entry.fingerprint&&record.context.originalFields.summary===undefined)entry.node.dataset.readingSummary='unavailable';
  }
  updateOriginalNote(entry);
  const record=originals.get(entry.node);
  if(record?.fingerprint===entry.fingerprint)record.button.textContent=editorialTranslationMessages(currentLocale()).translate;
 };
 const show=(entry:AutomaticOriginal,state:AutomaticJob['state']):void=>{
  restore(entry);if(!valid(entry))return;
  const messages=editorialTranslationMessages(currentLocale());
  entry.node.dataset.editorialReadingStatus=entry.badgeFailed?'unavailable':state?.status??'idle';
  entry.status.textContent=entry.badgeFailed?messages.unavailable:state?.status==='loading'?messages.loading
   :state?.status==='pending'?messages.pending:state?.status==='unavailable'||state?.status==='expired'?messages.unavailable:'';
  const reply=state?.reply;
  if(entry.badgeFailed||state?.status!=='ready'||reply===null||reply===undefined
   ||!('fields' in reply)||reply.query.targetLanguage!==currentLocale()||Date.parse(reply.expiresAt)<=clock())return;
  const record=originals.get(entry.node);
  // A title-only detection cannot certify a separately supplied excerpt; conflicting field languages stay unspecified.
  const source=reply.sourceLanguages.title;
  if(record&&source&&(!record.provenance.language||record.provenance.language===source)
   &&(!record.context.originalFields.summary||reply.sourceLanguages.summary===source)
   &&entry.fields.every(field=>owns(entry,field)&&field.element.textContent===field.initial)){
   const name=languageLabel(source,currentLocale()),description=t(currentLocale(),'sourceLanguage',{language:name});
   for(const note of entry.languageNotes){
    if(note.element.dataset.originalLanguage!=='unknown'||note.element.textContent!==note.text
     ||note.element.closest('[data-editorial-reference]')!==entry.node)continue;
    note.projected=note.element.tagName==='SPAN'?name:description;
    note.element.textContent=note.projected;note.element.title=description;note.element.dataset.detectedOriginalLanguage=source;
   }
   if(entry.extraLanguage){entry.extraLanguage.textContent=description;entry.extraLanguage.dataset.detectedOriginalLanguage=source;entry.extraLanguage.hidden=false;}
  }
  if(reply.status==='original'&&!record?.guarded){entry.node.dataset.editorialReadingStatus='original';entry.status.textContent='';return;}
  const projection=entry.fields.flatMap(field=>{
   const text=reply.fields[field.field],source=reply.sourceLanguages[field.field];
   if(text===undefined||source===undefined||record?.guarded&&(field.native||(
    reply.outcomes[field.field]==='original'?text!==record.context.originalFields[field.field]:text===record.context.originalFields[field.field]))
    ||(reply.outcomes[field.field]!=='translated'&&!(record?.guarded&&reply.outcomes[field.field]==='original'))||!owns(entry,field)||field.element.textContent!==field.initial)return [];
   return [{field,text,source}];
  });
  // The actual displayed pair may combine a translated field and a previously
  // verified native field. Check both before mutating either, in either order.
  const displayed=(name:'title'|'summary'):string|undefined=>projection.find(item=>item.field.field===name)?.text
   ??entry.fields.find(field=>field.field===name&&owns(entry,field))?.element.textContent??undefined;
  const title=displayed('title'),summary=displayed('summary');
  if(projection.length>0&&title!==undefined&&summary!==undefined&&sameEditorialReadingText(title,summary)){
   restore(entry);entry.node.dataset.editorialReadingStatus='unavailable';entry.status.textContent=messages.unavailable;return;
  }
  const projected=projection.length>0;
  for(const {field,text,source} of projection){
   field.element.textContent=text;field.element.lang=reply.outcomes[field.field]==='original'?reply.query.targetLanguage:reply.query.targetLanguage+'-x-mtfrom-'+source;
   field.element.dir=LOCALES.find(value=>value.code===reply.query.targetLanguage)?.direction??'auto';
   field.element.setAttribute('translate','no');field.projected=text;
   if(record?.guarded)entry.node.dataset[field.field==='title'?'readingTitle':'readingSummary']=reply.outcomes[field.field]==='original'?'original':'translated';
  }
  // A headline reading never certifies a missing excerpt, even if a stale DOM
  // receipt left a positive summary flag. Aggregate coverage still requires both fields.
  if(record?.guarded&&projected&&record.context.originalFields.summary!==undefined
   &&entry.node.dataset.readingTitle!=='unavailable'&&entry.node.dataset.readingSummary!=='unavailable'){
   entry.node.dataset.readingFields=reply.status;
  }
  updateOriginalNote(entry);
  if(reply.status==='original'){entry.node.dataset.editorialReadingStatus='original';entry.status.textContent='';return;}
  if(projected||reply.status==='reviewed'){
   entry.status.textContent=reply.status==='reviewed'?messages.reviewed:messages.machine;entry.attribution.hidden=false;
   entry.badge.src=document.documentElement.dataset.readerTheme==='night'?branding.nightBadgeUrl:branding.badgeUrl;
   if(record)record.button.textContent=messages.showOriginal;
  }
 };
 const update=(job:AutomaticJob):void=>{for(const node of job.nodes){const entry=nodes.get(node);if(entry?.job===job.key)show(entry,job.state);}};
 /** Retain only the exact, validated reading for the fields that genuinely
  * exist. A missing source summary is not a complete pair. Conversely a
  * title-only reply for an original with a summary remains a partial pair. */
 const reusableReading=(context:EditorialTranslationBrowserContext,state:AutomaticJob['state']):boolean=>{
  if(state?.status!=='ready'||!state.reply||!('fields' in state.reply)||!context.contentBinding)return false;
  const reply=state.reply;if(reply.status!=='translated'&&reply.status!=='original')return false;
  const {title,summary}=reply.fields,shape=preparedTranslationShape(context.originalFields);
  if(shape===null||!validEditorialTranslationReply(reply,context.query,clock())||!matchesEditorialOriginal(reply,context)
   ||typeof title!=='string'||(reply.outcomes.title!=='translated'&&reply.outcomes.title!=='original'))return false;
  if(shape==='headline')return summary===undefined;
  return typeof summary==='string'&&!sameEditorialReadingText(title,summary)&&(reply.outcomes.summary==='translated'||reply.outcomes.summary==='original');
 };
 const releaseController=(job:AutomaticJob):void=>{
  job.cancelExpiry?.();job.cancelExpiry=null;
  job.unsubscribe?.();job.unsubscribe=null;job.controller?.dispose();job.controller=null;
 };
 const expireCompleted=(job:AutomaticJob):void=>{
  if(!job.completed)return;
  const reply=job.state?.reply;
  if(job.state?.status==='ready'&&reply&&'expiresAt' in reply&&Date.parse(reply.expiresAt)<=clock()){
   job.state=Object.freeze({status:'expired',query:job.context.query,reply:null});update(job);
  }
  // Keep the spent-attempt marker, not private output or a renewed provider request.
  if(job.state?.status==='expired')releaseController(job);
 };
 const subscribeJob=(job:AutomaticJob):void=>{
  job.unsubscribe?.();job.unsubscribe=null;
  const controller=job.controller;if(!controller)return;
  const token=generation;
  const unsubscribe=controller.subscribe(state=>{
   if(disposed||token!==generation)return;
   if(job.delivery==='prepared'&&state.status==='ready')for(const node of job.nodes)completedPrepared.set(node,job.key);
   if(job.delivery==='request'&&reusableReading(job.context,state))job.completed=true;
   job.state=state;expireCompleted(job);update(job);
  });
  if(job.controller===controller)job.unsubscribe=unsubscribe;else unsubscribe();
 };
 const remove=(entry:AutomaticOriginal,keepObserved=false):void=>{
  restore(entry);entry.status.remove();entry.attribution.remove();entry.extraLanguage?.remove();
  if(!keepObserved){observer.unobserve(entry.node);observedNodes.delete(entry.node);}
  delete entry.node.dataset.editorialReadingStatus;nodes.delete(entry.node);
  if(entry.job!==null){
   const job=jobs.get(entry.job);job?.nodes.delete(entry.node);
   if(job&&job.nodes.size===0){
    // Both request attempts and accepted manual readings have bounded ownership.
    // Their controllers already validated exact content, rights receipt and expiry.
    if(job.completed&&job.settled){expireCompleted(job);return;}
    // Network work retains its attempt. A prepared pair can be validated again
    // after its offscreen projection is recycled without retaining that controller.
    releaseController(job);job.settled=true;
    job.state=Object.freeze({status:'unavailable',query:job.context.query,reply:null});
    if(job.delivery!=='request'||preflightDenied.get(entry.node)===job.key)jobs.delete(job.key);
    const queued=queue.indexOf(job);if(queued>=0)queue.splice(queued,1);
   }
  }
 };
 const prune=():void=>{
  for(const job of jobs.values())expireCompleted(job);
  for(const entry of [...nodes.values()])if(!valid(entry))remove(entry);
 };
 const canScreen=():boolean=>{
  const now=clock(),minute=Math.floor(now/60000);
  if(minute!==screenMinute){screenMinute=minute;screenings=0;}
  if(screenings<EDITORIAL_TRANSLATION_AUTO_LIMITS.screeningsPerMinute)return true;
  if(cancelScreenWake===null)cancelScreenWake=schedule(()=>{
   cancelScreenWake=null;
   if(disposed||document.visibilityState==='hidden')return;
   pump();
   for(const entry of nodes.values())if(entry.visible)enqueue(entry);
  },Math.max(1,(minute+1)*60000-now));
  return false;
 };
 // A cache receipt can expire while its card is offscreen or waiting for a
 // bounded automatic slot. It must not bypass the ordinary attempt budget.
 const usablePrepared=(job:AutomaticJob):PreparedTranslationReading|undefined=>
  job.prepared&&job.prepared.reading.query.targetLanguage===job.context.query.targetLanguage
   &&Date.parse(job.prepared.reading.expiresAt)>clock()?job.prepared:undefined;
 const previouslyPrepared=(job:AutomaticJob):boolean=>job.nodes.size>0
  &&[...job.nodes].every(node=>completedPrepared.get(node)===job.key);
 const pump=():void=>{
  if(disposed||document.visibilityState==='hidden')return;prune();
  while(active<EDITORIAL_TRANSLATION_AUTO_LIMITS.concurrent&&queue.length){
   // A prepared pair does not consume the network/provider attempt allowance.
   const preparedIndex=queue.findIndex(job=>usablePrepared(job)!==undefined||job.preparedOnly===true||previouslyPrepared(job));
   if(preparedIndex<0&&(attempts>=EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts||!canScreen()))break;
   const job=queue.splice(preparedIndex<0?0:preparedIndex,1)[0]!;if(job.started||job.settled||![...job.nodes].some(node=>{const entry=nodes.get(node);return entry?.visible===true&&valid(entry)&&entry.node.getClientRects().length>0;}))continue;
   const prepared=usablePrepared(job);
   // Prepared-only activation never enters the network branch, even on expiry
   // before mounting, during queueing or after recycling an offscreen projection.
   if(!prepared&&(job.preparedOnly===true||previouslyPrepared(job))){
    job.settled=true;job.state=Object.freeze({status:'expired',query:job.context.query,reply:null});update(job);continue;
   }
   // Recheck the selected receipt at dispatch, not only at queue insertion.
   if(!prepared&&(attempts>=EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts||!canScreen())){queue.unshift(job);break;}
   job.started=true;job.delivery=prepared?'prepared':'request';if(!prepared){attempts++;screenings++;}active++;const token=generation;
   const controller=createEditorialTranslationController({enabled:true,
    ...(options.fetcher===undefined?{}:{fetcher:options.fetcher}),
    ...(options.now===undefined?{}:{now:options.now}),
    ...(options.schedule===undefined?{}:{schedule:options.schedule})});
   job.controller=controller;controller.setContext(job.context);
   subscribeJob(job);
   void controller.load(prepared).finally(()=>{
    if(disposed||token!==generation)return;
    // Only the explicitly preflight-only response releases a potential provider attempt.
    if(!prepared&&job.state?.reply?.status==='unavailable'&&job.state.reply.code==='TRANSLATION_NO_REVIEWED_GRANT'){
     attempts--;for(const node of job.nodes)preflightDenied.set(node,job.key);
    }
    job.settled=true;active--;update(job);pump();
   });
  }
 };
 const enqueue=(entry:AutomaticOriginal):void=>{
  if(!valid(entry)||!entry.visible||entry.badgeFailed)return;
  const record=originals.get(entry.node);if(!record)return;
  const query=Object.freeze({...record.context.query,targetLanguage:currentLocale()});
  const context=Object.freeze({...record.context,query});
  const key=jobKey(record);
  let job=jobs.get(key);
  // A later validated manual reading also belongs to an exact shared copy whose
  // earlier preflight denial survived its offscreen projection being recycled.
  if(preflightDenied.get(entry.node)===key&&job?.delivery!=='manual')return;
  if(!job){
   if(queue.length>=EDITORIAL_TRANSLATION_AUTO_LIMITS.queued)return;
   job={key,context,preparedOnly:record.activation==='prepared-only',...(record.prepared?.reading.query.targetLanguage===query.targetLanguage?{prepared:record.prepared}:{}),nodes:new Set(),controller:null,state:null,unsubscribe:null,cancelExpiry:null,started:false,settled:false,completed:false,delivery:null};
   jobs.set(key,job);queue.push(job);
  }
  job.nodes.add(entry.node);entry.job=key;
  expireCompleted(job);
  if(job.delivery==='prepared'&&job.state?.status==='ready')completedPrepared.set(entry.node,job.key);
  show(entry,job.state);
  if(!job.started&&!job.settled&&!queue.includes(job)&&queue.length<EDITORIAL_TRANSLATION_AUTO_LIMITS.queued)queue.push(job);
  pump();
 };
 const attachVisible=(node:HTMLElement):AutomaticOriginal|undefined=>{
  const record=originals.get(node);if(!record||!eligible(record))return undefined;
  const fields:AutomaticField[]=[];
  for(const element of node.querySelectorAll<HTMLElement>('[data-editorial-original-field]')){
   const field=element.dataset.editorialOriginalField;
   if((field!=='title'&&field!=='summary')||element.closest('[data-editorial-reference]')!==node||element.childElementCount!==0)continue;
   const original=record.context.originalFields[field];
   if(original===undefined||(record.guarded?element.dataset.readingField!==field:element.textContent!==original))continue;
   fields.push({element,field,native:record.guarded&&node.dataset[field==='title'?'readingTitle':'readingSummary']==='original',initial:element.textContent??'',language:element.lang,direction:element.dir,translate:element.getAttribute('translate'),projected:null});
   if(fields.length===4)break;
  }
  if(!fields.some(field=>field.field==='title'))return undefined;
  if(nodes.size>=EDITORIAL_TRANSLATION_AUTO_LIMITS.nodes){
   const removable=[...nodes.values()].find(entry=>{
    const job=entry.job===null?undefined:jobs.get(entry.job);
    return !entry.visible&&(entry.attribution.hidden||job?.delivery==='prepared')&&(entry.job===null||job?.settled===true);
   });
   if(!removable)return undefined;
   remove(removable,true);
  }
  const status=document.createElement('span'),attribution=document.createElement('span'),provider=document.createElement('a'),
   badge=document.createElement('img'),notice=document.createElement('a');
  status.className='privacy-note';status.dataset.editorialReadingStatusText='true';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  attribution.className='card-source-context';attribution.dataset.editorialReadingAttribution='true';attribution.hidden=true;
  provider.href='https://translate.google.com/';provider.rel='noopener noreferrer';badge.alt='Google Translate';
  provider.append(badge);notice.href=branding.noticeUrl;notice.textContent=editorialTranslationMessages(currentLocale()).details;
  attribution.append(provider,document.createTextNode(' '),notice);node.append(status,attribution);
  const languageNotes:ReadingLanguageNote[]=[];
  const labels=[...node.querySelectorAll<HTMLElement>('[data-original-language]')]
   .filter(element=>element.closest('[data-editorial-reference]')===node);
  for(const element of labels)if(element.dataset.originalLanguage==='unknown'&&element.childElementCount===0){
   languageNotes.push({element,text:element.textContent??'',title:element.title,projected:null});
  }
  const extraLanguage=labels.length===0&&!record.provenance.language?document.createElement('span'):null;
  if(extraLanguage){extraLanguage.hidden=true;extraLanguage.className='privacy-note';node.append(extraLanguage);}
  const entry:AutomaticOriginal={node,fingerprint:record.fingerprint,fields:Object.freeze(fields),status,attribution,badge,
   languageNotes,extraLanguage,job:null,visible:false,badgeFailed:false};
  badge.addEventListener('error',()=>{if(!disposed&&nodes.get(node)===entry){entry.badgeFailed=true;show(entry,null);}},{once:true});
  nodes.set(node,entry);return entry;
 };
 const observer=new win.IntersectionObserver(entries=>{
  if(disposed)return;
  for(const observed of entries){
   const node=observed.target as HTMLElement;
   const visible=observed.isIntersecting&&document.visibilityState!=='hidden'&&connected(node)&&node.getClientRects().length>0;
   const entry=nodes.get(node)??(visible&&observedNodes.has(node)?attachVisible(node):undefined);
   if(!entry||!valid(entry))continue;
   entry.visible=visible;
   if(entry.visible)enqueue(entry);
  }
 },{root:null,rootMargin:'0px',threshold:0});
 const badgeTheme=():void=>{
  for(const entry of nodes.values())if(!entry.attribution.hidden)
   entry.badge.src=document.documentElement.dataset.readerTheme==='night'?branding.nightBadgeUrl:branding.badgeUrl;
 };
 const visibilityChanged=():void=>{
  if(disposed)return;
  for(const entry of nodes.values())entry.visible=false;
  // Resuming requires fresh intersection evidence for every mounted receipt.
  if(document.visibilityState!=='hidden')for(const node of observedNodes){observer.unobserve(node);observer.observe(node);}
 };
 document.addEventListener('dlkt:theme-changed',badgeTheme);
 document.addEventListener('visibilitychange',visibilityChanged);
 const api:AutomaticReader={
  accept(node,fingerprint,state){
   const record=originals.get(node);
   if(disposed||!connected(node)||record?.fingerprint!==fingerprint||nativeOriginal(record,currentLocale())||record.activation==='on-request')return;
   const context=Object.freeze({...record.context,query:Object.freeze({...record.context.query,targetLanguage:currentLocale()})});
   if(!reusableReading(context,state)||!state?.reply||!('expiresAt' in state.reply))return;
   const key=jobKey(record);let job=jobs.get(key);
   // Manual clicks do not replenish request attempts. Their retained readings use
   // a separate fixed memory bound, including expired attempt markers.
   if(job?.delivery!=='manual'&&[...jobs.values()].filter(value=>value.delivery==='manual').length>=EDITORIAL_TRANSLATION_AUTO_LIMITS.attempts)return;
   if(!job){
    job={key,context,nodes:new Set(),controller:null,state:null,unsubscribe:null,cancelExpiry:null,started:true,settled:true,completed:true,delivery:'manual'};
    jobs.set(key,job);
   }else{
    // Preserve the job identity: an older load still owns its active slot until
    // its finally callback settles, but cannot overwrite this validated reading.
    releaseController(job);
    const queued=queue.indexOf(job);if(queued>=0)queue.splice(queued,1);
    job.started=true;job.settled=true;job.completed=true;job.delivery='manual';
   }
   job.state=state;
   const entry=nodes.get(node);if(entry?.fingerprint===fingerprint){entry.job=key;job.nodes.add(node);}
   preflightDenied.delete(node);for(const shared of job.nodes)preflightDenied.delete(shared);
   const accepted=job;
   job.cancelExpiry=schedule(()=>{
    if(disposed||jobs.get(key)!==accepted||accepted.state!==state)return;
    accepted.cancelExpiry=null;expireCompleted(accepted);
   },Math.max(1,Date.parse(state.reply.expiresAt)-clock()));
   update(job);
   // A prepared-only card without a page receipt was not previously observed.
   // The accepted, settled job now enables visibility-bound projection.
   if(record.activation==='prepared-only')api.afterRender();
  },
  refresh(){if(!disposed)prune();},
  afterRender(){
   if(disposed)return;prune();
   // One browser observer covers every attached receipt. Heavier projection state is created only on intersection.
   for(const node of observedNodes)if(!connected(node)||!eligible(originals.get(node))){
    observer.unobserve(node);observedNodes.delete(node);completedPrepared.delete(node);
   }
   for(const node of host.querySelectorAll<HTMLElement>('[data-editorial-reference]')){
    const record=originals.get(node);
    if(eligible(record)&&!observedNodes.has(node)){observedNodes.add(node);observer.observe(node);}
   }
   for(const entry of nodes.values())if(entry.job!==null){const job=jobs.get(entry.job);if(job)show(entry,job.state);}
   pump();
  },
  invalidate(preserveCompleted=false){
   if(disposed)return;generation++;cancelScreenWake?.();cancelScreenWake=null;
   const retained=new Set(preserveCompleted?[...jobs.values()].filter(job=>(job.delivery==='request'||job.delivery==='manual')&&job.completed&&job.settled).map(job=>job.key):[]);
   for(const job of jobs.values()){
    job.unsubscribe?.();job.unsubscribe=null;
    if(!retained.has(job.key))releaseController(job);
   }
   for(const entry of [...nodes.values()])remove(entry);
   observer.disconnect();observedNodes.clear();queue.splice(0);active=0;completedPrepared=new WeakMap<HTMLElement,string>();
   for(const [key,job] of jobs){
    if(!retained.has(key)){jobs.delete(key);continue;}
    expireCompleted(job);subscribeJob(job);
   }
   // The lifetime attempt allowance never resets when language or geography is toggled.
  },
  dispose(){if(disposed)return;api.invalidate();disposed=true;document.removeEventListener('dlkt:theme-changed',badgeTheme);document.removeEventListener('visibilitychange',visibilityChanged);observer.disconnect();mutations?.disconnect();mutations=null;},
 };
 if(typeof win.MutationObserver==='function'){
  mutations=new win.MutationObserver(records=>{
   if(disposed)return;
   // Cover Explore, saved cards and source-page mounts without observing our own text projections.
   const registered=(node:Node):boolean=>node instanceof win.Element
    &&(node.matches('[data-editorial-reference]')||node.querySelector('[data-editorial-reference]')!==null);
   if(records.some(record=>[...record.addedNodes,...record.removedNodes].some(registered)))api.afterRender();
  });
  mutations.observe(host,{childList:true,subtree:true});
 }
 return api;
}

const inert:EditorialTranslationReader=Object.freeze({
 register(){},retain(){},setLocale(){},setContext(){},afterRender(){},reset(){},dispose(){},
});
/** One manual dialog plus a bounded shared automatic queue; original records remain immutable. */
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
 const automatic=createAutomaticReader(host,originals,options,branding,()=>locale);
 let dialog:HTMLDialogElement|null=null,originalHost:HTMLElement|null=null,translationHost:HTMLElement|null=null,closeButton:HTMLButtonElement|null=null;
 let unmount:(()=>void)|null=null,observer:MutationObserver|null=null;
 let selected:Readonly<{node:HTMLElement;fingerprint:string;button:HTMLButtonElement}>|null=null;
 const unsubscribeManual=controller.subscribe(state=>{
  if(selected&&state.status==='ready')automatic.accept(selected.node,selected.fingerprint,state);
 });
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
  translationHost=document.createElement('div');translationHost.className='glance-detail-body';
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
  if(record.provenance.publisherTermsUrl){
   const credit=document.createElement('p');credit.textContent=t(locale,'localNewsCredit',{publisher:record.provenance.publisher});
   const terms=document.createElement('a');terms.href=record.provenance.publisherTermsUrl;terms.target='_blank';terms.rel='noopener noreferrer';
   terms.textContent=t(locale,'localNewsTerms');terms.className='text-button';originalHost.append(credit,terms);
  }else if(record.provenance.attribution)originalHost.append(originalText('p',record.provenance.attribution));
  if(record.provenance.licenseUrl){
   const license=document.createElement('a');license.href=record.provenance.licenseUrl;license.target='_blank';license.rel='noopener noreferrer';
   license.textContent=record.provenance.licenseUrl;license.className='insight-hash';originalHost.append(license);
  }
 };
 const open=(node:HTMLElement):void=>{
  const record=originals.get(node);
  if(disposed||!record||nativeOriginal(record,locale)||!node.isConnected||!host.contains(node)||!record.button.isConnected)return;
  if(selected?.node===node&&selected.fingerprint===record.fingerprint&&dialog?.open)return;
  close(false);ensureDialog();originalCopy(record);
  const query=Object.freeze({...record.context.query,targetLanguage:locale});
  controller.setContext({...record.context,query});
  selected=Object.freeze({node,fingerprint:record.fingerprint,button:record.button});
  if(typeof win.MutationObserver==='function'){observer=new win.MutationObserver(refresh);observer.observe(host,{childList:true,subtree:true});}
  dialog?.showModal();
  // This is reached only from the user's delegated button click.
  void controller.load(record.prepared?.reading.query.targetLanguage===locale&&Date.parse(record.prepared.reading.expiresAt)>(options.now??Date.now)()?record.prepared:undefined);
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
  register(node,source,epoch,activation='automatic',prepared){
   if(disposed)return;
   const context=editorialTranslationReaderContext(source,epoch,locale),article=source.kind==='local'?source.card.news:undefined;
   const localFeed=article?newsSourceForUrl(source.card.sourceUrl):undefined;
   // Local reports have their own reviewed publisher registry; do not broaden global source links.
   const url=source.kind==='global'?safeLink(source.card.sourceUrl)
    :article&&localFeed&&source.card.sourceUrl===article.url&&localFeed.id===article.sourceId
     &&localFeed.cityId===article.cityId&&localFeed.publisher===article.publisher&&source.card.publisher===article.publisher?article.url:null;
   if(!context||!url){
    const previous=originals.get(node);previous?.button.remove();originals.delete(node);delete node.dataset.editorialReference;automatic.refresh();refresh();return;
   }
   const publishedAt=source.kind==='global'?source.card.date:article!.publishedAt;
   const byline=source.kind==='global'?source.card.byline:article?.byline?.replace(/^By /u,'');
   const provenance:OriginalProvenance=Object.freeze({publisher:source.card.publisher,url,publishedAt,
    attribution:source.kind==='global'?source.card.attribution:'',byline:byline??null,publisherTermsUrl:localFeed?localNewsPublisherTerms(localFeed.id):null,
    licenseUrl:source.kind==='global'&&source.card.licenseUrl?safeLink(source.card.licenseUrl):null,language:newsOriginalLanguage(source)??''});
   const reference=JSON.stringify([source.kind,context.query.id,context.query.revision,context.query.cityId,epoch]);
   node.dataset.editorialReference=reference;
   reconcileOriginalFields(node,context);
   const guarded=node.dataset.readingGuard==='true';
   // A missing source excerpt is a coverage gap, not text a provider can translate.
   const confirmedLocale=node.dataset.readingFields==='original'||(guarded&&node.dataset.readingTitle==='original'&&context.originalFields.summary===undefined&&Array.from(node.querySelectorAll<HTMLElement>('[data-reading-field]')).some(element=>element.dataset.readingField==='title'&&element.lang===locale&&element.textContent===context.originalFields.title))?locale:null;
   const fingerprint=JSON.stringify([reference,context.originalFields,context.contentBinding,provenance,guarded,confirmedLocale,activation,prepared??null]);
   const previous=originals.get(node),button=previous?.button??document.createElement('button');
   button.type='button';button.className='text-button';button.dataset.editorialTranslationOpen='true';button.textContent=editorialTranslationMessages(locale).translate;
   if(!previous)node.append(button);
   const record=Object.freeze({source,epoch,context,provenance,reference,fingerprint,button,activation,guarded,confirmedLocale,...(prepared===undefined?{}:{prepared})});
   button.hidden=nativeOriginal(record,locale);originals.set(node,record);owners.set(button,node);
   node.dataset.editorialReference=reference;automatic.refresh();refresh();
  },
  retain(current,incoming){
   if(disposed)return;
   const root=originals.get(incoming);if(root)reader.register(current,root.source,root.epoch,root.activation,root.prepared);
   const fresh=new Map<string,RegisteredOriginal>();
   for(const node of incoming.querySelectorAll<HTMLElement>('[data-editorial-reference]')){
    const value=originals.get(node);if(value)fresh.set(value.reference,value);
   }
   // Extra source pages already open in the retained DOM keep their own exact receipt.
   for(const node of current.querySelectorAll<HTMLElement>('[data-editorial-reference]')){
    const value=fresh.get(node.dataset.editorialReference??'');if(value)reader.register(node,value.source,value.epoch,value.activation,value.prepared);
   }
   refresh();
  },
  setLocale(next){
   if(disposed||next===locale)return;
   if(localeFromPreference(next)!==next)throw Error('I18N_LOCALE_INVALID');
   automatic.invalidate(true);close(false);locale=next;remount();reader.afterRender();
  },
  setContext(key){if(disposed||key===contextKey)return;contextKey=key;automatic.invalidate();close(false);},
  afterRender(){
   if(disposed)return;
   for(const button of host.querySelectorAll<HTMLButtonElement>('button[data-editorial-translation-open]')){
    const owner=owners.get(button),record=owner&&originals.get(owner);
    if(record){button.hidden=nativeOriginal(record,locale);button.textContent=editorialTranslationMessages(locale).translate;}
   }
   refresh();automatic.afterRender();
  },
  reset(){if(!disposed){automatic.invalidate();close(false);}},
  dispose(){
   if(disposed)return;automatic.dispose();close(false);disposed=true;unsubscribeManual();host.removeEventListener('click',click);unmount?.();unmount=null;controller.dispose();dialog?.remove();dialog=null;
   for(const node of host.querySelectorAll<HTMLElement>('[data-editorial-reference]')){
    const record=originals.get(node);if(record){record.button.remove();originals.delete(node);delete node.dataset.editorialReference;}
   }
  },
 };
 return Object.freeze(reader);
}
