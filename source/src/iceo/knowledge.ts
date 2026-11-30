import {isNewsCategoryId,type NewsCategoryId} from './news-taxonomy.js';

export const KNOWLEDGE_VERSION='dlkt-knowledge-1' as const;
export type KnowledgeLanguage='en'|'ro'|'it';
export type KnowledgeFilter='all'|NewsCategoryId;
export type KnowledgeFormat='did-you-know'|'on-this-day'|'recipe'|'care'|'useful'|'elsewhere';
export interface KnowledgeCopy {readonly title:string;readonly explanation:string;readonly connection:string}
export interface KnowledgeCard {
 readonly kind:'knowledge';readonly id:string;readonly revision:number;readonly category:NewsCategoryId;
 readonly format?:KnowledgeFormat;readonly calendarDay?:string;
 readonly topic:Readonly<Record<KnowledgeLanguage,string>>;
 readonly source:Readonly<{publisher:string;url:string}>;
 readonly geography?:Readonly<{countryCode:string;cityIds:readonly string[];label:Readonly<Record<KnowledgeLanguage,string>>}>;
 /** Reviewed editorial suitability across borders, not a content licence or a local availability claim. */
 readonly distribution?:'cross-border';
 readonly copy:Readonly<Record<KnowledgeLanguage,KnowledgeCopy>>;
 /** Editorial release is separate from the source review; omission preserves existing cards. */
 readonly publishAt?:string;
 readonly reviewedAt:string;readonly reviewBy:string;
}
export const DLKT_PLUS_PLAN=Object.freeze({
 id:'dlkt-plus',currency:'EUR',monthlyMinor:699,trialDays:7,status:'planned',billingAvailable:false,
} as const);
const languages:readonly KnowledgeLanguage[]=['en','ro','it'];
const origins=new Set([
 'https://science.nasa.gov','https://home.cern','https://www.kew.org',
 'https://oceanservice.noaa.gov','https://weather.metoffice.gov.uk','https://www.qrcode.com',
 'https://www.nps.gov','https://www.ecb.europa.eu','https://www.olympics.com','https://www.afb.org',
 'https://www.museoegizio.it','https://www.filarmonicaenescu.ro',
 'https://www.computerhistory.org','https://foodhero.org',
 'https://www.who.int','https://fundatiarenasterea.ro','https://hospice.ro',
 'https://support.google.com','https://www.ncsc.gov.uk','https://www.repaircafe.org',
 'https://oodihelsinki.fi','https://www.paris.fr','https://www.zooniverse.org',
]);
/** Exact page/card bindings. A publisher domain is not a commercial licence.
 * Lab candidates only: the live catalogue is deliberately unchanged.
 * Admission requires a fresh item-level editorial and permitted-use review.
 */
const KNOWLEDGE_CC_BY='https://creativecommons.org/licenses/by/4.0/' as const;
export interface KnowledgeSourceRights {
 readonly credit:string;
 readonly licenseUrl:typeof KNOWLEDGE_CC_BY;
 readonly policyUrl:string;
}
type ReviewedKnowledgePage = {
 readonly id:string;readonly url:string;readonly publisher:string;
 readonly rights:KnowledgeSourceRights;
} & (
 | {readonly scope:'country';readonly country:string;readonly label:Readonly<Record<KnowledgeLanguage,string>>}
 | {readonly scope:'global-research';readonly category:NewsCategoryId}
);
const reviewedKnowledgePages:readonly ReviewedKnowledgePage[]=Object.freeze([
 Object.freeze({scope:'country' as const,id:"dlkt-elsewhere-nsw-fuelcheck",url:"https://www.nsw.gov.au/legal-and-justice/consumer-rights-and-protection/advertising-product-packaging-and-pricing-laws/fuel-pricing-discounts-and-signage/check-fuel-prices",publisher:"NSW Government",country:"AU",label:Object.freeze({"en":"New South Wales, Australia","ro":"New South Wales, Australia","it":"Nuovo Galles del Sud, Australia"}),rights:Object.freeze({credit:"© State of New South Wales. For current information go to www.nsw.gov.au.",licenseUrl:KNOWLEDGE_CC_BY,policyUrl:"https://www.nsw.gov.au/nsw-government/about-website/copyright"})}),
 Object.freeze({scope:'country' as const,id:"dlkt-elsewhere-nz-unit-pricing",url:"https://www.comcom.govt.nz/regulated-industries/grocery/information-for-consumers/",publisher:"Commerce Commission",country:"NZ",label:Object.freeze({"en":"New Zealand","ro":"Noua Zeelanda","it":"Nuova Zelanda"}),rights:Object.freeze({credit:"Crown Copyright ©, Commerce Commission.",licenseUrl:KNOWLEDGE_CC_BY,policyUrl:"https://www.comcom.govt.nz/using-our-website/copyright/"})}),
 // Exact publication bindings; admission requires the separate full-payload decision below.
 Object.freeze({scope:'global-research' as const,id:"dlkt-research-oecd-social-connections",url:"https://www.oecd.org/en/publications/social-connections-and-loneliness-in-oecd-countries_6df2d6a0-en.html",publisher:"OECD",category:"14000000" as const,rights:Object.freeze({credit:"OECD (2025), Social Connections and Loneliness in OECD Countries, OECD Publishing, Paris, DOI: 10.1787/6df2d6a0-en. Data: OECD calculations based on Eurostat EU-SILC. DLKT independently authored summaries and translations; no OECD endorsement. This is an adaptation of an original work by the OECD. The opinions expressed and arguments employed in this adaptation should not be reported as representing the official views of the OECD or of its Member countries. In the event of any discrepancy between the original work and the translation, only the text of the original work should be considered valid.",licenseUrl:KNOWLEDGE_CC_BY,policyUrl:"https://www.oecd.org/content/dam/oecd/en/publications/reports/2025/10/social-connections-and-loneliness-in-oecd-countries_d6404192/6df2d6a0-en.pdf"})}),
 Object.freeze({scope:'global-research' as const,id:"dlkt-research-eurostat-ai-education",url:"https://ec.europa.eu/eurostat/web/products-eurostat-news/w/edn-20260210-1",publisher:"Eurostat",category:"13000000" as const,rights:Object.freeze({credit:"Source: Eurostat, 64% of 16-24-year-olds used AI in 2025, 10 February 2026 (accessed 30 November 2026). © European Union, 2026. Dataset isoc_ai_iaiu. Independent DLKT summary of the statistics and translations of DLKT text, not a translation of the original article. Eurostat is not responsible for this adaptation.",licenseUrl:KNOWLEDGE_CC_BY,policyUrl:"https://ec.europa.eu/eurostat/help/copyright-notice"})}),
]);
function reviewedKnowledgeBinding(id:unknown,url:unknown):ReviewedKnowledgePage|undefined {
 return reviewedKnowledgePages.find(page=>page.id===id||page.url===url);
}
function matchesReviewedKnowledgeBinding(value:Record<string,unknown>,source:Record<string,unknown>):boolean {
 const page=reviewedKnowledgeBinding(value.id,source.url);
 if(page===undefined)return true;
 if(value.id!==page.id||source.url!==page.url||source.publisher!==page.publisher)return false;
 // International research can be useful globally without inventing a country
 // or declaring local applicability. The same exact-payload admission still applies.
 if(page.scope==='global-research')return value.format==='useful'&&value.category===page.category&&
  value.geography===undefined&&value.distribution===undefined;
 const geography=value.geography;
 if(value.format!=='elsewhere'||value.distribution!=='cross-border'||value.category!=='04000000'||
  !object(geography)||geography.countryCode!==page.country||!Array.isArray(geography.cityIds)||geography.cityIds.length!==0||
  !object(geography.label))return false;
 const label=geography.label;
 return languages.every(language=>label[language]===page.label[language]);
}

function object(value:unknown):value is Record<string,unknown>{return typeof value==='object'&&value!==null&&!Array.isArray(value);}
function text(value:unknown,max:number):value is string{return typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/u.test(value);}
function validKnowledgeGeography(value:unknown):boolean{
 if(!object(value)||typeof value.countryCode!=='string'||!/^[A-Z]{2}$/u.test(value.countryCode)||!Array.isArray(value.cityIds)||value.cityIds.length>20||!object(value.label))return false;
 if(value.cityIds.some(id=>typeof id!=='string'||!/^[1-9]\d{0,11}$/u.test(id))||new Set(value.cityIds).size!==value.cityIds.length)return false;
 const label=value.label;return languages.every(language=>text(label[language],100));
}
function instant(value:unknown):value is string{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value))return false;
 const ms=Date.parse(value);return Number.isFinite(ms)&&new Date(ms).toISOString()===value;
}
export function safeKnowledgeSource(input:unknown):input is string{
 if(typeof input!=='string'||input.length>1000||/[\s\\]/u.test(input))return false;
 try{const url=new URL(input);return url.protocol==='https:'&&(origins.has(url.origin)||reviewedKnowledgePages.some(page=>page.url===input))&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&url.pathname.length>1&&url.href===input;}catch{return false;}
}
export function validKnowledgeCard(value:unknown):value is KnowledgeCard {
 if(!object(value)||value.kind!=='knowledge'||typeof value.id!=='string'||!/^[a-z][a-z0-9-]{2,79}$/u.test(value.id)||
  !Number.isSafeInteger(value.revision)||Number(value.revision)<1||!isNewsCategoryId(value.category)||
  !object(value.source)||!text(value.source.publisher,100)||!safeKnowledgeSource(value.source.url)||!matchesReviewedKnowledgeBinding(value,value.source)||
  value.geography!==undefined&&!validKnowledgeGeography(value.geography)||
  value.distribution!==undefined&&(!Object.hasOwn(value,'distribution')||value.distribution!=='cross-border'||!Object.hasOwn(value,'format')||value.format!=='elsewhere'||!Object.hasOwn(value,'geography')||value.geography===undefined)||
  value.format!==undefined&&!['did-you-know','on-this-day','recipe','care','useful','elsewhere'].includes(String(value.format))||
  value.format==='on-this-day'&&(!/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/u.test(String(value.calendarDay))||!Number.isFinite(Date.parse('2024-'+String(value.calendarDay)+'T12:00:00.000Z'))||new Date('2024-'+String(value.calendarDay)+'T12:00:00.000Z').toISOString().slice(5,10)!==value.calendarDay)||
  value.format!=='on-this-day'&&value.calendarDay!==undefined||
  !instant(value.reviewedAt)||!instant(value.reviewBy)||Date.parse(value.reviewBy)<=Date.parse(value.reviewedAt)||
  value.publishAt!==undefined&&(!instant(value.publishAt)||Date.parse(value.publishAt)<Date.parse(value.reviewedAt)||Date.parse(value.publishAt)>=Date.parse(value.reviewBy))||
  Date.parse(value.reviewBy)-Date.parse(value.reviewedAt)>366*86400000||!object(value.copy)||!object(value.topic))return false;
 return languages.every(language=>{
  const copy=value.copy as Record<string,unknown>,topic=value.topic as Record<string,unknown>,entry=copy[language];
  return object(entry)&&text(entry.title,160)&&text(entry.explanation,600)&&text(entry.connection,240)&&text(topic[language],60);
 });
}
/** Attribution is derived from the exact reviewed binding, not visitor-supplied URLs. */
export function knowledgeRightsForCard(card:KnowledgeCard):KnowledgeSourceRights|null {
 const page=reviewedKnowledgeBinding(card.id,card.source.url);
 if(page===undefined)return null;
 if(!validKnowledgeCard(card))throw Error('KNOWLEDGE_RIGHTS_BINDING_INVALID');
 return page.rights;
}
/** Canonical visible editorial payload. Explicit fields avoid property-order
 * changes or unrelated metadata changing the identity of a reviewed edition.
 */
export function knowledgeEditorialPayload(card:KnowledgeCard):string {
 if(!validKnowledgeCard(card))throw Error('KNOWLEDGE_EDITORIAL_PAYLOAD_INVALID');
 const rights=knowledgeRightsForCard(card),geography=card.geography;
 return JSON.stringify(['dlkt-knowledge-editorial-v1',card.kind,card.id,card.revision,card.category,
  card.format??null,card.calendarDay??null,card.distribution??null,
  [card.source.publisher,card.source.url],
  geography===undefined?null:[geography.countryCode,[...geography.cityIds],languages.map(language=>geography.label[language])],
  languages.map(language=>[language,card.topic[language],card.copy[language].title,card.copy[language].explanation,card.copy[language].connection]),
  card.reviewedAt,card.publishAt??null,card.reviewBy,
  rights===null?null:[rights.credit,rights.licenseUrl,rights.policyUrl]]);
}
export interface KnowledgeEditorialApproval {
 readonly id:string;readonly revision:number;readonly payload:string;readonly digest:string;
}
// Explicit exact-content decisions only. NSW pilot evidence and scope decision:
// tests/evidence/nsw-fuelcheck-admission-20261126.json and eurostat-ai-education-admission-20261130.json.
// Laboratory copies, OECD and NZ remain denied; Eurostat is a separately reviewed 24-hour feed-only pilot.
// CI verifies SHA-256(payload) and the evidence binding. The browser compares
// the full canonical payload byte-for-byte; no custom crypto in client.
export const KNOWLEDGE_EDITORIAL_APPROVALS:readonly KnowledgeEditorialApproval[]=Object.freeze([
 Object.freeze({"id":"dlkt-elsewhere-nsw-fuelcheck","revision":1,"payload":"[\"dlkt-knowledge-editorial-v1\",\"knowledge\",\"dlkt-elsewhere-nsw-fuelcheck\",1,\"04000000\",\"elsewhere\",null,\"cross-border\",[\"NSW Government\",\"https://www.nsw.gov.au/legal-and-justice/consumer-rights-and-protection/advertising-product-packaging-and-pricing-laws/fuel-pricing-discounts-and-signage/check-fuel-prices\"],[\"AU\",[],[\"New South Wales, Australia\",\"New South Wales, Australia\",\"Nuovo Galles del Sud, Australia\"]],[[\"en\",\"Fuel price comparison\",\"In New South Wales, drivers can compare fuel prices before choosing a station.\",\"The NSW Government's free FuelCheck service displays current fuel prices at different stations, helping drivers compare options before refuelling.\",\"Look for a reliable local comparison service, compare the same fuel type, and consider distance. Use your phone only when you are not driving.\"],[\"ro\",\"Compararea prețurilor carburanților\",\"În New South Wales, șoferii pot compara prețurile carburanților înainte să aleagă o benzinărie.\",\"Serviciul gratuit FuelCheck, oferit de autoritățile din NSW, afișează prețurile actuale la diferite benzinării, pentru a facilita compararea opțiunilor înainte de alimentare.\",\"Verifică dacă există un comparator local de încredere, compară același tip de carburant și ia în calcul distanța. Nu folosi telefonul la volan.\"],[\"it\",\"Confronto prezzi carburanti\",\"Nel Nuovo Galles del Sud, gli automobilisti possono confrontare i prezzi dei carburanti prima di scegliere una stazione.\",\"Il servizio gratuito FuelCheck del governo del Nuovo Galles del Sud mostra i prezzi correnti dei carburanti presso diverse stazioni, aiutando a confrontare le opzioni prima del rifornimento.\",\"Cerca un servizio locale affidabile, confronta lo stesso tipo di carburante e considera la distanza. Non usare il telefono mentre guidi.\"]],\"2026-11-26T20:33:43.000Z\",null,\"2026-12-26T20:33:43.000Z\",[\"© State of New South Wales. For current information go to www.nsw.gov.au.\",\"https://creativecommons.org/licenses/by/4.0/\",\"https://www.nsw.gov.au/nsw-government/about-website/copyright\"]]","digest":"d4c1df98ae87865402292c04c46811d60eee7ed3bde9583f1e16cd243611110e"}),
 Object.freeze({"id":"dlkt-research-eurostat-ai-education","revision":1,"payload":"[\"dlkt-knowledge-editorial-v1\",\"knowledge\",\"dlkt-research-eurostat-ai-education\",1,\"13000000\",\"useful\",null,null,[\"Eurostat\",\"https://ec.europa.eu/eurostat/web/products-eurostat-news/w/edn-20260210-1\"],null,[[\"en\",\"AI and education\",\"Young people in the EU report more AI use for education than for work.\",\"Eurostat published 2025 EU survey results on 10 February 2026. Among people aged 16–24, 39.3% reported using generative AI for formal education and 15.8% for work. For ages 16–74, the shares were 9.4% and 15.1%.\",\"The age groups overlap and the survey covers the preceding three months. These shares do not show how often generative AI was used or its effects on learning or productivity.\"],[\"ro\",\"AI si educatie\",\"Mai multi tineri din UE declara ca folosesc AI generativ pentru educatie decat pentru munca.\",\"Eurostat a publicat la 10 februarie 2026 rezultatele sondajului UE din 2025. Dintre persoanele de 16–24 de ani, 39,3% au declarat ca folosesc AI generativ pentru educatie formala si 15,8% pentru munca. Pentru varstele de 16–74 de ani, ponderile au fost 9,4% si 15,1%.\",\"Grupele de varsta se suprapun, iar sondajul acopera cele trei luni precedente. Aceste ponderi nu arata cat de des a fost folosit AI generativ sau efectele sale asupra invatarii ori productivitatii.\"],[\"it\",\"IA e istruzione\",\"Nell’UE, più giovani dichiarano di usare l’IA generativa per lo studio che per il lavoro.\",\"Eurostat ha pubblicato il 10 febbraio 2026 i risultati dell’indagine UE del 2025. Tra le persone di 16–24 anni, il 39,3% ha dichiarato di usare l’IA generativa per l’istruzione formale e il 15,8% per il lavoro. Per la fascia 16–74 anni, le quote erano 9,4% e 15,1%.\",\"Le fasce di età si sovrappongono e l’indagine riguarda i tre mesi precedenti. Queste quote non indicano con quale frequenza sia stata usata l’IA generativa né i suoi effetti sull’apprendimento o sulla produttività.\"]],\"2026-11-30T15:18:55.000Z\",null,\"2026-12-01T15:18:55.000Z\",[\"Source: Eurostat, 64% of 16-24-year-olds used AI in 2025, 10 February 2026 (accessed 30 November 2026). © European Union, 2026. Dataset isoc_ai_iaiu. Independent DLKT summary of the statistics and translations of DLKT text, not a translation of the original article. Eurostat is not responsible for this adaptation.\",\"https://creativecommons.org/licenses/by/4.0/\",\"https://ec.europa.eu/eurostat/help/copyright-notice\"]]","digest":"8f9b6f6a5e16a8480b5032dacef03e24119ca6e24a9f96ec10c65d442362c1b8"}),
]);
export function matchesKnowledgeEditorialApproval(card:KnowledgeCard,approval:KnowledgeEditorialApproval):boolean {
 return validKnowledgeCard(card)&&approval.id===card.id&&approval.revision===card.revision&&
  /^[a-f0-9]{64}$/u.test(approval.digest)&&approval.payload===knowledgeEditorialPayload(card);
}
function hasRequiredKnowledgeEditorialApproval(card:KnowledgeCard):boolean {
 // Preserve legacy cards; the new reviewed-page source bindings require
 // explicit exact editorial admission independently of source attribution.
 if(reviewedKnowledgeBinding(card.id,card.source.url)===undefined)return true;
 const decisions=KNOWLEDGE_EDITORIAL_APPROVALS.filter(approval=>approval.id===card.id);
 return decisions.length===1&&matchesKnowledgeEditorialApproval(card,decisions[0]!);
}
export function validateKnowledgeCatalog(input:unknown):readonly KnowledgeCard[]{
 if(!Array.isArray(input)||input.length>5000)throw Error('KNOWLEDGE_CATALOG_INVALID');
 const ids=new Set<string>(),cards:KnowledgeCard[]=[];
 for(const value of input){
  if(!validKnowledgeCard(value)||ids.has(value.id))throw Error('KNOWLEDGE_CARD_INVALID');
  if(!hasRequiredKnowledgeEditorialApproval(value))throw Error('KNOWLEDGE_EDITORIAL_APPROVAL_REQUIRED');
  ids.add(value.id);cards.push(value);
 }
 return cards;
}

/** Exact research admission acknowledgement for the existing public poll.
 * Display eligibility only: this is not a licence, signature or credential.
 * Legacy knowledge never requires this lease.
 */
export const RESEARCH_ADMISSION_HEADER='X-DLKT-Research-Admissions' as const;
export const EMPTY_RESEARCH_ADMISSIONS='v1' as const;
export const RESEARCH_ADMISSION_LEASE_MS=60_000 as const;
// Bound the pilot HTTP header, not the general information catalogue.
const MAX_RESEARCH_ADMISSIONS=32;
const RESEARCH_DIGEST=/^[a-f0-9]{64}$/u;
export interface ResearchAdmissionLease {
 readonly digests:readonly string[];readonly startedAt:number;readonly expiresAt:number;
}
function needsResearchAdmission(card:KnowledgeCard):boolean {
 return card.id.startsWith('dlkt-research-')||reviewedKnowledgeBinding(card.id,card.source.url)?.scope==='global-research';
}
function exactResearchDigest(card:KnowledgeCard,approvals:readonly KnowledgeEditorialApproval[]):string|null {
 if(reviewedKnowledgeBinding(card.id,card.source.url)?.scope!=='global-research')return null;
 const matches=approvals.filter(approval=>approval.id===card.id);
 return matches.length===1&&matchesKnowledgeEditorialApproval(card,matches[0]!)?matches[0]!.digest:null;
}
/** Renew only exact, approved, currently eligible research catalogue entries.
 * No acquisition, personal data or new editorial approval is created here.
 */
export function researchAdmissionHeader(cards:readonly KnowledgeCard[],now:number,approvals:readonly KnowledgeEditorialApproval[]=KNOWLEDGE_EDITORIAL_APPROVALS):string {
 if(!Number.isSafeInteger(now)||cards.length>5000||approvals.length>5000)return EMPTY_RESEARCH_ADMISSIONS;
 const digests=new Set<string>(),ids=new Set<string>();
 for(const card of cards){
  if(!needsResearchAdmission(card))continue;
  const digest=exactResearchDigest(card,approvals);
  if(digest===null||ids.has(card.id)||digests.has(digest))return EMPTY_RESEARCH_ADMISSIONS;
  ids.add(card.id);
  if(Date.parse(card.publishAt??card.reviewedAt)>now||Date.parse(card.reviewBy)<=now)continue;
  digests.add(digest);
  if(digests.size>MAX_RESEARCH_ADMISSIONS)return EMPTY_RESEARCH_ADMISSIONS;
 }
 return [EMPTY_RESEARCH_ADMISSIONS,...[...digests].sort()].join('.');
}
/** Fail closed for missing, stale or malformed acknowledgement. The monotonic
 * lease starts at request initiation, not late response settlement.
 */
export function readResearchAdmissionLease(raw:string|null,age:string|null,startedAt:number,now:number):ResearchAdmissionLease|null {
 if(!Number.isFinite(startedAt)||!Number.isFinite(now)||startedAt<0||now<startedAt||
  typeof raw!=='string'||raw.length>2+MAX_RESEARCH_ADMISSIONS*65||
  (age!==null&&(!/^\d{1,2}$/u.test(age)||Number(age)>10)))return null;
 const [version,...digests]=raw.split('.');
 if(version!==EMPTY_RESEARCH_ADMISSIONS||!digests.length||digests.length>MAX_RESEARCH_ADMISSIONS||
  digests.some((digest,index)=>!RESEARCH_DIGEST.test(digest)||(index>0&&digest<=digests[index-1]!)))return null;
 const expiresAt=startedAt+RESEARCH_ADMISSION_LEASE_MS-Number(age??0)*1000;
 if(!Number.isFinite(expiresAt)||now>=expiresAt)return null;
 return Object.freeze({digests:Object.freeze(digests),startedAt,expiresAt});
}
export function researchKnowledgeVisible(card:KnowledgeCard,lease:ResearchAdmissionLease|null,now:number,approvals:readonly KnowledgeEditorialApproval[]=KNOWLEDGE_EDITORIAL_APPROVALS):boolean {
 if(!needsResearchAdmission(card))return true;
 if(!lease||!Number.isFinite(now)||now<lease.startedAt||now>=lease.expiresAt)return false;
 const digest=exactResearchDigest(card,approvals);
 return digest!==null&&lease.digests.includes(digest);
}

export function knowledgeLanguage(locale:string):KnowledgeLanguage{
 const root=locale.toLowerCase().split(/[-_]/u)[0];return root==='ro'||root==='it'?root:'en';
}
function score(value:string):number{let hash=2166136261;for(const c of value){hash=Math.imul(hash^c.charCodeAt(0),16777619);}return hash>>>0;}
function knowledgeCalendar(now:number,timeZone:string):{readonly day:string;readonly formatter:Intl.DateTimeFormat}{
 if(!Number.isSafeInteger(now)||Math.abs(now)>8_640_000_000_000_000-48*3_600_000)throw Error('KNOWLEDGE_CONTEXT_INVALID');
 if(typeof timeZone!=='string'||!timeZone||timeZone.length>70)throw Error('KNOWLEDGE_TIMEZONE_INVALID');
 try{
  const formatter=new Intl.DateTimeFormat('en-CA',{timeZone,calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit'});
  return{day:knowledgeCalendarDay(formatter,now),formatter};
 }catch{throw Error('KNOWLEDGE_TIMEZONE_INVALID');}
}
function knowledgeCalendarDay(formatter:Intl.DateTimeFormat,now:number):string{
 const parts=formatter.formatToParts(now),part=(name:Intl.DateTimeFormatPartTypes):string=>parts.find(item=>item.type===name)?.value??'';
 return part('year')+'-'+part('month')+'-'+part('day');
}
/** Absolute next lifecycle boundary; this schedules presentation only, never source research.
 * Calendar search is bounded to48 hours and uses the selected zone, including DST.
 * The caller may cap its timer delay and recheck when the page returns to the foreground.
 */
export function nextKnowledgeBoundary(cards:readonly KnowledgeCard[],now:number,timeZone='UTC'):number|null{
 const calendar=knowledgeCalendar(now,timeZone),catalog=validateKnowledgeCatalog(cards),boundaries:number[]=[];
 let needsCalendar=false;
 for(const card of catalog){
  const release=Date.parse(card.publishAt??card.reviewedAt),expiry=Date.parse(card.reviewBy);
  if(expiry<=now)continue;
  if(release>now)boundaries.push(release);
  boundaries.push(expiry);
  if(card.format==='on-this-day'&&release<=now)needsCalendar=true;
 }
 if(needsCalendar){
  let low=now+1,high=now+48*3_600_000;
  // At most28 comparisons over the bounded millisecond interval.
  while(low<high){const middle=Math.floor((low+high)/2);if(knowledgeCalendarDay(calendar.formatter,middle)===calendar.day)low=middle+1;else high=middle;}
  boundaries.push(low);
 }
 return boundaries.length?Math.min(...boundaries):null;
}
/** Stable category rounds. The finite catalogue is never recycled to imitate new facts. */
export function selectKnowledgeCards(cards:readonly KnowledgeCard[],filter:KnowledgeFilter,now:number,seed:string,timeZone='UTC'):readonly KnowledgeCard[]{
 if(filter!=='all'&&!isNewsCategoryId(filter))throw Error('KNOWLEDGE_CATEGORY_INVALID');
 if(!Number.isFinite(now)||typeof seed!=='string'||seed.length>100)throw Error('KNOWLEDGE_CONTEXT_INVALID');
 const day=knowledgeCalendar(now,timeZone).day;
 const valid=validateKnowledgeCatalog(cards).filter(card=>Date.parse(card.publishAt??card.reviewedAt)<=now&&now<Date.parse(card.reviewBy)&&(filter==='all'||card.category===filter)&&(card.format!=='on-this-day'||card.calendarDay===day.slice(-5)));
 const groups=new Map<NewsCategoryId,KnowledgeCard[]>();
 for(const card of valid){const group=groups.get(card.category)??[];group.push(card);groups.set(card.category,group);}
 for(const group of groups.values())group.sort((a,b)=>score(seed+a.id)-score(seed+b.id)||a.id.localeCompare(b.id));
 const result:KnowledgeCard[]=[];let round=0,last:NewsCategoryId|null=null;
 while(groups.size){
  const order=[...groups.keys()].sort((a,b)=>score(seed+round+a)-score(seed+round+b)||a.localeCompare(b));
  if(order.length>1&&order[0]===last){const first=order.shift();if(first)order.push(first);}
  for(const category of order){const group=groups.get(category),card=group?.shift();if(card){result.push(card);last=category;}if(!group?.length)groups.delete(category);}
  round++;
 }
 return result;
}
export function knowledgeShareUrl(card:KnowledgeCard,language:KnowledgeLanguage):string {
 if(!validKnowledgeCard(card)||!languages.includes(language))throw Error('KNOWLEDGE_SHARE_INVALID');
 const url=new URL('https://www.dlkt.ee/');url.searchParams.set('lang',language);url.hash='know/'+card.id;return url.href;
}
export function knowledgeTargetFromHash(hash:string):string|null{
 const match=/^#know\/([a-z][a-z0-9-]{2,79})$/u.exec(hash);return match?.[1]??null;
}
