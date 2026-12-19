import {localeFromPreference,resolveLocale} from '../i18n/locale.js';
import {NEWS_CATEGORY_LABELS} from '../i18n/news-category-labels.js';
import type {EvidenceCard} from './contracts.js';
import {analyzeSubjectContext,withoutIncidentalTopicModifiers,resolveSubjectEvidence,type SubjectDecision,type SubjectEvidence} from './news-subject-context.js';
import {withoutTemporalWeatherPhrases} from './editorial-subject-semantics.js';
import {validArticleSubject} from './article-subject.js';
import type {LocalCard} from '../local/contracts.js';
import {classifyNewsHeadline,headlineSubjectText} from './editorial-categories.js';

/**
 * IPTC Media Topics, 17 top-level concepts, checked 2026-11-22.
 * Source: https://www.iptc.org/std/NewsCodes/treeview/mediatopic/mediatopic-en-US.html
 * Vocabulary snapshot: 2026-10-16; © IPTC, CC BY 4.0.
 * Official names are en-US. Short reader labels and Romanian translations are DLKT's.
 * Concept URIs deliberately retain IPTC's canonical http scheme.
 */
const DEFINITIONS = [
 ['01000000','arts, culture, entertainment and media','Culture','Cultura'],
 ['02000000','crime, law and justice','Crime & justice','Justitie'],
 ['03000000','disaster, accident and emergency incident','Disasters & accidents','Accidente si dezastre'],
 ['04000000','economy, business and finance','Economy','Economie'],
 ['05000000','education','Education','Educatie'],
 ['06000000','environment','Environment','Mediu'],
 ['07000000','health','Health','Sanatate'],
 ['08000000','human interest','Human interest','Fapt divers'],
 ['09000000','labor','Labour','Munca'],
 ['10000000','lifestyle and leisure','Lifestyle','Stil de viata'],
 ['11000000','politics and government','Politics','Politica'],
 ['12000000','religion','Religion','Religie'],
 ['13000000','science and technology','Science & technology','Stiinta si tehnologie'],
 ['14000000','society','Society','Societate'],
 ['15000000','sport','Sport','Sport'],
 ['16000000','conflict, war and peace','War & peace','Razboi si pace'],
 ['17000000','weather','Weather','Vreme'],
] as const;
export type NewsCategoryId = typeof DEFINITIONS[number][0];
export interface NewsCategoryDefinition {
 readonly id:NewsCategoryId; readonly qcode:`medtop:${NewsCategoryId}`; readonly uri:string;
 readonly iptcLabel:string; readonly label:string; readonly labelRo:string;
}
export const NEWS_TAXONOMY_VERSION='iptc-media-topics-top-level-2026-10-16-dlkt-10' as const;
export const NEWS_CATEGORIES:readonly NewsCategoryDefinition[]=Object.freeze(DEFINITIONS.map(([id,iptcLabel,label,labelRo])=>
 Object.freeze({id,qcode:('medtop:'+id) as `medtop:${NewsCategoryId}`,uri:'http://cv.iptc.org/newscodes/mediatopic/'+id,iptcLabel,label,labelRo})));
const ids:ReadonlySet<string>=new Set(NEWS_CATEGORIES.map(category=>category.id));
export function isNewsCategoryId(value:unknown):value is NewsCategoryId{return typeof value==='string'&&ids.has(value);}
export function newsCategoryLabel(id:NewsCategoryId,locale='en'):string{
 const index=NEWS_CATEGORIES.findIndex(item=>item.id===id);
 const category=NEWS_CATEGORIES[index];
 if(!category)return '';
 const language=localeFromPreference(locale)??resolveLocale(locale.replaceAll('_','-'));
 if(language==='en')return category.label;
 if(language==='ro')return category.labelRo;
 return NEWS_CATEGORY_LABELS[language][index]??'';
}
export interface NewsClassification {
 readonly category:NewsCategoryId;
 readonly basis:'publisher-metadata'|'publisher-section'|'headline'|'legacy-topic'|'record-kind';
}
const result=(category:NewsCategoryId,basis:NewsClassification['basis']):NewsClassification=>Object.freeze({category,basis});

/** Compatibility projection only. Never rewrites stored topic/category IDs or preferences.
 * Ambiguous work-education and other are deliberately unmapped. These are not IPTC mappings.
 */
const LEGACY:Readonly<Record<string,NewsCategoryId>>=Object.freeze({
 culture:'01000000',business:'04000000',money:'04000000',shopping:'04000000',education:'05000000',
 environment:'06000000',energy:'06000000',health:'07000000',work:'09000000',
 gaming:'10000000',travel:'10000000',food:'10000000',world:'11000000','public-affairs':'11000000',
 housing:'11000000',regulation:'02000000',technology:'13000000',science:'13000000',space:'13000000',
 'digital-life':'13000000',family:'14000000',sport:'15000000',weather:'17000000',
});
export function legacyCategoryToNewsCategory(value:string):NewsCategoryId|null{
 return Object.hasOwn(LEGACY,value)?LEGACY[value]??null:null;
}
const fold=(value:string):string=>value.normalize('NFKC').toLowerCase().normalize('NFKD')
 .replace(/(\p{Script=Latin})\p{M}+/gu,'$1').normalize('NFC').replace(/[’‘]/gu,"'").replace(/\s+/gu,' ').trim();
const SECTIONS:Readonly<Record<string,NewsCategoryId>>=Object.freeze({
 culture:'01000000',arts:'01000000',entertainment:'01000000',music:'01000000',film:'01000000',cinema:'01000000',movies:'01000000',hollywood:'01000000',television:'01000000',showbiz:'01000000',books:'01000000',cultura:'01000000',kultur:'01000000',
 crime:'02000000',justice:'02000000',law:'02000000',justitie:'02000000',justicia:'02000000',
 disasters:'03000000',accidents:'03000000',
 business:'04000000',economy:'04000000',finance:'04000000',markets:'04000000',stocks:'04000000','stock-market':'04000000',crypto:'04000000',cryptocurrency:'04000000',investing:'04000000',insurance:'04000000',industries:'04000000',economics:'04000000',economie:'04000000',economia:'04000000',wirtschaft:'04000000',asigurari:'04000000',investitii:'04000000',
 education:'05000000',educatie:'05000000',educacion:'05000000',bildung:'05000000',
 environment:'06000000',climate:'06000000',pets:'06000000',nature:'06000000',wildlife:'06000000',mediu:'06000000',environnement:'06000000',umwelt:'06000000',
 health:'07000000',medicine:'07000000',sanatate:'07000000',sante:'07000000',salud:'07000000',gesundheit:'07000000',
 'human-interest':'08000000',celebrity:'08000000',celebrities:'08000000',gossip:'08000000',monden:'08000000',
 labour:'09000000',labor:'09000000',employment:'09000000',jobs:'09000000',careers:'09000000',munca:'09000000',
 lifestyle:'10000000',leisure:'10000000',travel:'10000000',tourism:'10000000',vacations:'10000000',gardening:'10000000',hobbies:'10000000',motoring:'10000000',food:'10000000',recipes:'10000000',turism:'10000000',vacante:'10000000',gradinarit:'10000000',
 politics:'11000000',government:'11000000',politica:'11000000',politic:'11000000',politique:'11000000',politik:'11000000',
 religion:'12000000',religie:'12000000',
 // Exact subject keyword observed on the bound original France24 Spanish article; place names alone never imply war.
 'guerra-en-ucrania':'16000000',
 science:'13000000',technology:'13000000',tech:'13000000',software:'13000000',programming:'13000000','software-development':'13000000','web-development':'13000000',astronomy:'13000000',space:'13000000','science-and-technology':'13000000',stiinta:'13000000',tehnologie:'13000000',wissenschaft:'13000000',tecnologia:'13000000',
 society:'14000000',societate:'14000000',familie:'14000000',societe:'14000000',gesellschaft:'14000000',
 sport:'15000000',sports:'15000000',football:'15000000',soccer:'15000000',motorsport:'15000000',motogp:'15000000',deportes:'15000000',fotbal:'15000000',
 weather:'17000000',meteo:'17000000',
});
// Exact observed publisher sections; these labels do not classify URL paths or article keywords.
const PUBLISHER_SECTION_LABELS:Readonly<Record<string,NewsCategoryId>>=Object.freeze({
 'fotbal-intern':'15000000','liga-1':'15000000',superliga:'15000000',
 'fotbal-extern':'15000000','campionate-externe':'15000000','la-liga':'15000000',
 'alte-sporturi':'15000000',handbal:'15000000',
});
function sectionCategory(url:URL):NewsCategoryId|'conflict'|null {
 // A place/country and words inside an article slug are not publisher subject metadata.
 const path=url.pathname.split('/').filter(Boolean);
 const tail=path.at(-1)??'';
 const includesSlug=(['www.dw.com','dw.com'].includes(url.hostname)&&/^a-\d+$/u.test(tail))
  ||(['www.thehindu.com','thehindu.com'].includes(url.hostname)&&/^article\d+\.ece$/u.test(tail));
 const segments=path.slice(0,includesSlug?-2:-1);
 const categories=new Set<NewsCategoryId>();
 for(const segment of segments){
  let key:string;try{key=fold(decodeURIComponent(segment));}catch{continue;}
  const category=Object.hasOwn(SECTIONS,key)?SECTIONS[key]:undefined;if(category)categories.add(category);
 }
 return categories.size>1?'conflict':categories.size===1?[...categories][0]??null:null;
}
const FINANCIAL=/\b(?:quarterly (?:earnings|profits|results)|earnings|profits? (?:rise|fall|jump|drop)|revenue|stock market|share price|venture capital|startup funding|ipo|interest rates?|inflation|rezultate financiare|profit(?:ul|uri)?|cifra de afaceri|inflatie|dobanzi)\b/u;
const MARKET_SUBJECT=/\b(?:s\s*&\s*p\s*500|nasdaq|dow jones|ftse 100|nikkei 225|cryptocurrenc(?:y|ies)|crypto|bitcoin|ethereum|bursa de valori|indici bursieri|piete bursiere|criptomonede(?:le)?|fonduri de investitii)\b/u;
const MEDICAL=/\b(?:retail medicine|healthcare|health care|health insurance|asigurari de sanatate|veterinary|veterinar(?:i|e)?|medical treatment|general practitioners?|(?:gp|general practice) surger(?:y|ies)|medicine|medicines|vaccines?|vaccination|hospitals?|patients?|cancer|diabetes|sanatate|medicina|medicamente|vaccin(?:uri|are)?|spital(?:ul|e|ele)?|pacienti|tratament(?:e|ul)?)\b/u;
const TECH=/\b(?:machine learning|deep learning|artificial intelligence|inteligenta artificiala|semiconductors?|software|web development|software development|programming languages?|javascript|typescript|devops|information technology|cybersecurity|dezvoltare web|limbaje de programare|securitate cibernetica|quantum computing)\b/u;
// Explicit sector context is needed: a hobby, personal story or legal action is not an industry report.
// IPTC animal (including pets) sits under environment/nature; industry regulation sits under government.
const BUSINESS_VALUE_RO=/\bafacere(?:a)? de (?:(?:[0-9]+ )?(?:milioane|miliarde)|un (?:milion|miliard)) de (?:euro|lei|dolari|lire)\b/u;
const INDUSTRY=/\b(?:manufacturing|industrial production|automotive industry|motorcycle industry|transport industry|transport sector|freight|logistics|insurance|insurers?|business opportunities|antreprenoriat|oportunitati de afaceri|productie industriala|industria auto|industria transporturilor|transportul de marfa|logistica|asigurari|asiguratori|investitii)\b/u;
const ADULT_BUSINESS=/\b(?:(?:adult(?: entertainment|[- ]content)?|porn|pornography) (?:industry|industries|business(?:es)?|companies|platforms|websites)|industria(?: de divertisment)? pentru adulti|industria pornografica|platforme(?:le)? pentru adulti)\b/u;
const SECTOR_REGULATION=/\b(?:regulations?|regulators?|regulatory|legislation|laws?|rules|legal requirements?|reglement\w*|legislati\w*|legi|legea|norme legale)\b/u;
const CELEBRITY=/\b(?:celebrit(?:y|ies)|hollywood|movie stars?|pop stars?|actors?|actresses|vedet(?:a|e|ele)|actor(?:ul|i|ii)?|actrit(?:a|e|ele))\b/u;
const PERSONAL_LIFE=/\b(?:gossip|wedding|engagement|married|marriage|divorce|birthday|relationship|barfe|nunta|logodn\w*|casatori\w*|divort\w*|ziua de nastere)\b/u;
const DIRECT:readonly (readonly [NewsCategoryId,RegExp])[]=[
 ['02000000',/\b(?:charged with|convicted|sentenced|arrested|murder|homicide|police investigat\w*|court (?:rules|ruling|orders|judgment)|criminal trial|crime rates?|robber(?:y|ies)|burglar(?:y|ies)|thefts?|criminalitate|furt(?:ul|uri)?|jaf(?:ul|uri)?|sentinta|condamnat\w*|arestat\w*|arest(?:ul|ului)?|dosar penal|ancheta penala|urmarire penala|justitie|coruptie|tribunal|diicot|curtea de apel|inalta curte|procuror(?:ul|ului|i|ii|ilor)?|magistrat(?:ul|ului|i|ii|ilor)?|judecator(?:ul|ului|i|ii|ilor)?|meurtre|verurteilt|asesinato)\b/u],
 ['03000000',/\b(?:earthquakes?|tsunami|wildfires?|(?:plane|train|car|road|traffic|motorcycle|bus) (?:crash(?:es)?|accidents?|collisions?)|train derailment|building collapse|flash floods?|cutremur(?:ul(?:ui)?|e(?:le|lor)?)?|incendiu\w*|inundatii\w*|accident(?:ul|e|ele)? (?:rutier|rutiere|feroviar|feroviare|aviatic|aviatice)|coliziune rutiera|coliziuni rutiere|munitie neexplodata|bomba de aviatie|deraiere|terremoto|erdbeben|seisme)\b|地震|津波|زلزال/u],
 ['16000000',/\b(?:ceasefire|airstrikes?|air strikes?|armed conflict|peace talks|war in|war against|invasion|razboi(?:ul)?|bombardamente|armistitiu|conflict armat|incetarea focului|cessez-le-feu|waffenstillstand|alto el fuego)\b|停戦|空爆|وقف إطلاق النار/u],
 ['09000000',/\b(?:workers? strike|teachers? strike|industrial action|trade unions?|layoffs?|unemployment|workforce|(?:job|staff|management) vacancies|hiring|recruitment|labour market|labor market|greva|grevis\w*|sindicat\w*|concedieri|somaj|angajari|recrutare|posturi vacante|locuri de munca|salarizar(?:e|ea|ii)|salari(?:u|ul|ului) minim|majorari salariale|ministrul muncii)\b/u],
 ['14000000',/\b(?:homelessness|social services|public housing|human rights|child protection|parenting|childcare|saracie|asistenta sociala|protectia copilului|drepturile omului|locuinte sociale|persoan(?:e|ele|elor) fara adapost)\b/u],
 ['11000000',/\b(?:elections?|parliament|prime minister|prim[- ]ministru(?:l)?|premier(?:ul)? desemnat|government policy|city council|urban planning|election results|alegeri(?:le|lor)?|politicien(?:i|ii|ilor)|referendum(?:ul|uri)?|parlament\w*|primari[ae]|primarul|consiliul local|consiliul general|consilierii locali|politic[ai]|guvern(?:ul)?|plan urbanistic)\b/u],
 ['05000000',/\b(?:education|schools?|universit(?:y|ies)|students?|curriculum|tuition|scholarships?|educatie|scoal[ai]|scoli|liceu(?:l)?|elevi(?:i|lor)?|gradinit[ae]|universitat\w*|burse scolare|invatamant|bacalaureat)\b/u],
 ['01000000',/\b(?:concert(?:s|ul|e)?|festival(?:s|ul|uri)?|muzeu\w*|teatru\w*|expoziti[aei]|cinema|hollywood|film premieres?|box office|filme|muzica|literatura)\b/u],
 ['15000000',/\b(?:football|soccer|tennis|basketball|formula 1|formula one|grand prix|world cup|motogp|motocross|superbike|rugby|cricket|cycling championship|fotbal|baschet|tenis|handbal|campionat\w*)\b/u],
 ['12000000',/\b(?:religion|religious worship|pope|papal|ramadan|pilgrimage|pelerinaj(?:ul|e|ele|elor)?|liturghi(?:e|a|i|ile)|rugaciun(?:e|ea|i|ile|ilor)|religie|papa|patriarh(?:ul|ului|i|ii)?|episcop(?:ul|ului|i|ii)?|maica domnului|dumnezeu)\b/u],
 ['06000000',/\b(?:climate change|biodiversity|deforestation|wildlife conservation|endangered species|renewable energy|schimbari climatice|poluare|defrisari|biodiversitate|conservarea naturii|specii protejate|specii pe cale de disparitie|energie regenerabila|protectia mediului|deseuri(?:le|lor)? voluminoase|deseuri(?:le|lor)? medicale|garda de mediu)\b/u],
 ['17000000',/\b(?:weather forecast|prognoza meteo|vremea|temperatur(?:i|ile)|prognoza anm|administratia nationala de meteorologie|meteorologi(?:i|lor)?|avertizare meteorologica)\b/u],
 ['10000000',/\b(?:gardening|hobbies|hobby|knitting|birdwatching|car reviews?|motorcycle reviews?|classic cars|classic motorcycles|car enthusiasts|motoring|vacations?|holiday destinations?|gradinarit|masini clasice|motociclete clasice|pasionati (?:auto|moto)|vacante|destinatii turistice|turism)\b/u],
 ['13000000',/\b(?:cosmos|astronomie|astronauti|galaxii|exoplanete|telescop(?:ul)?|cercetatori(?:i|lor)?|studiu stiintific|biologie|botanica)\b/u],
 ['06000000',/\b(?:pet[- ]care|pet adoption|dog training|cat care|animale de companie|ingrijirea (?:cainilor|pisicilor))\b/u],
];
// Mask an explicitly figurative wave only for subject inference; stored evidence is untouched.
function literalHeadline(title:string):string {
 // Temporal phrases do not supply weather evidence; independent forecasts remain.
 return withoutTemporalWeatherPhrases(withoutIncidentalTopicModifiers(headlineSubjectText(title))
  .replace(/\btsunami(?=["'’”]?\s+of\s+(?:demand|requests|calls|appointments|paperwork)\b)/giu,' '));
}
// A bounded capitalized name plus an edition marker can identify a title in explicit game release coverage.
function crimeSubjectText(title:string):string {
 const normalized=fold(title);
 const game=/\b(?:video games?|videogames?|gaming|gameplay|playstation|xbox|nintendo)\b/u.test(normalized);
 const release=/\b(?:launch(?:es|ed|ing)?|release(?:s|d)?|debut(?:s|ed)?|trailers?|dlc|expansion packs?)\b/u.test(normalized);
 const reported=/\b(?:police|officers?|suspects?|victims?|stolen|steal(?:s|ing)?|charges?|lawsuits?|trials?|courts?|arrests?|investigations?|fraud|spree|rampant)\b/u.test(normalized)
  ||/^(?:(?:a|an|the|another|suspected|alleged)\s+)*theft\b|\btheft\s+(?:of|from|at|near|during|outside|inside|in|on|by|after|before|reported|suspected|alleged|delays?|disrupts?|hits?|rises?|surges?|falls?|increases?|decreases?|sparks?|prompts?|causes?|remains?)\b/u.test(normalized);
 return game&&release&&!reported?title.replace(/\b(\p{Lu}[\p{L}’'-]{1,60})\s+Theft\s+(\p{Lu}[\p{L}’'-]{1,60})\s+([IVX]{1,6}|\d{1,2})(?=\s|[.,:;!?'"’”]|$)/gu,'$1 $2 $3'):title;
}
// Humanitarian disruption provides explicit warfare context; commercial and fictional wars do not.
function humanitarianWar(title:string):boolean {
 return /\bwars?\b/u.test(title)
  &&/\b(?:humanitarian|aid|relief|civilians?|refugees?|displaced|food (?:routes|supplies|shipments)|supply routes)\b/u.test(title)
  &&/\b(?:chok(?:e|es|ed|ing)|disrupt(?:s|ed|ing)?|threaten(?:s|ed|ing)?|block(?:s|ed|ing)?|halt(?:s|ed|ing)?|cut(?:s|ting)?|displac(?:e|es|ed|ing)|leave|leaves|left)\b/u.test(title)
  &&!/\b(?:(?:trade|price|culture|console|streaming|tariff|currency|bidding|brand) wars?|wars? of words|war on (?:drugs|poverty)|films?|movies?|novels?|fiction(?:al)?|video games?|videogames?|gaming|gameplay|playstation|xbox|nintendo)\b/u.test(title);
}
// Commercial competition can use a Romanian war metaphor. Mask only the
// evidenced phrase, not the headline or independent military developments.
const COMMERCIAL_WAR_RO=/\brazboi(?:ul|ului)?\s+(?:comercial|tarifar|(?:al )?preturilor|de preturi|al retailerilor|al supermarketurilor|al hipermarketurilor)\b/gu;
const RETAIL_TITANS_RO=/\brazboi(?:ul|ului)?\s+(?:de (?:o zi|doua zile|\d{1,2} zile) )?(?:al )?titanilor\b/gu;
const RETAIL_SUBJECT_RO=/\b(?:retailer(?:ul|ii|ilor)?|supermarket(?:ul|uri|urile|urilor)?|hipermarket(?:ul|uri|urile|urilor)?|magazin(?:ul|e|ele|elor)?)\b/u;
const RETAIL_ACTION_RO=/\b(?:deschider(?:ea|e|ii)|deschide|deschis(?:e|a)?|inaugur\w*|reduceri(?:le|lor)?|preturi(?:le|lor)?|oferte(?:le|lor)?)\b/u;
const LITERAL_MILITARY_RO=/\b(?:bombardament(?:ul|ului|e|ele|elor)?|conflict armat|trupe(?:le|lor)?|armata|armatei|armistitiu|incetarea focului|soldat(?:ul|ului|i|ii|ilor)?|atac(?:uri|ul|ului)? (?:armat(?:e)?|aerian(?:e)?))\b/u;
function commercialWarSubject(title:string):{readonly warText:string;readonly commercial:boolean} {
 // A mixed title keeps its prior literal military interpretation; a shop can be an incidental wartime location.
 if(LITERAL_MILITARY_RO.test(title))return {warText:title,commercial:false};
 const explicit=title.replace(COMMERCIAL_WAR_RO,' ');
 const warText=RETAIL_SUBJECT_RO.test(title)&&RETAIL_ACTION_RO.test(title)?explicit.replace(RETAIL_TITANS_RO,' '):explicit;
 return {warText,commercial:warText!==title};
}
// A newly recognized shooting must not turn explicit warfare or a fictional depiction into crime reporting.
const REPORTED_SHOOTING=/\b(?:a|au) fost impuscat(?:a|e|i)?\b/u;
const FICTIONAL_SHOOTING=/\b(?:in|din) (?:(?:noul|acest|un) )?(?:film(?:ul)?|serial(?:ul)?|roman(?:ul)?)\b/u;
function headlineEvidence(title:string,originalTitle:string):SubjectDecision {
 const contextual=analyzeSubjectContext(originalTitle);
 if(contextual.state!=='insufficient')return contextual;
 const evidence:SubjectEvidence[]=[...contextual.evidence],crimeTitle=fold(crimeSubjectText(originalTitle));
 const add=(category:NewsCategoryId,rule:string,role:SubjectEvidence['role']='context'):void=>{evidence.push({category,rule,role,clause:0});};
 const excluded=new Set(contextual.evidence.filter(item=>item.role==='context').map(item=>item.category));
 const {warText,commercial}=commercialWarSubject(title);
 // Existing reviewed event predicates remain usable; a represented/anticipated event is context only.
 for(const [category,pattern] of DIRECT.slice(0,3)){
  if(pattern.test(category==='02000000'?crimeTitle:category==='16000000'?warText:title))add(category,'reported-event',excluded.has(category)?'context':'development');
 }
 // A genitive war reference needs an armed participant in the same headline.
 // Trade wars and fictional portrayals do not establish an armed conflict.
 if(/\brazboiului\b/u.test(warText)
  &&/\b(?:soldat(?:ul|ului|i|ii|ilor)?|trupe(?:le|lor)?|armata|armatei)\b/u.test(title)
  &&!/\b(?:comercial|tarifar|economic|preturilor|cuvintelor|film(?:ul)?|serial(?:ul)?|roman(?:ul)?|joc(?:ul)? video)\b/u.test(title)){
  add('16000000','military-war',excluded.has('16000000')?'context':'development');
 }
 if(humanitarianWar(warText))add('16000000','humanitarian-war','development');
 if(commercial)add('04000000','commercial-competition');
 if(REPORTED_SHOOTING.test(title)&&!DIRECT[2]?.[1].test(warText)&&!FICTIONAL_SHOOTING.test(title)&&!/\bnu (?:a|au) fost impuscat(?:a|e|i)?\b/u.test(title))add('02000000','reported-shooting','development');
 const adultBusiness=ADULT_BUSINESS.test(title);
 if(adultBusiness&&SECTOR_REGULATION.test(title))add('11000000','sector-regulation','development');
 if(FINANCIAL.test(title))add('04000000','financial-development','development');
 if(DIRECT[3]?.[1].test(title))add('09000000','employment-development','development');
 if(CELEBRITY.test(title)&&PERSONAL_LIFE.test(title))add('08000000','personal-life','development');
 // A recognized subject differs from a reported development. No first matching topic wins a tie.
 for(const [category,pattern] of DIRECT.slice(4))if(pattern.test(title)){
  // Romanian vremea can denote time. Another supported subject plus no literal weather
  // predicate cannot be turned into a second primary topic by this ambiguous noun alone.
  if(category==='17000000'&&/\bvremea\b/u.test(title)
    &&!/\b(?:prognoza|meteorolog\w*|temperatur\w*|ploaie|ploi|ninsoare|vremea (?:rea|rece|calda|buna|frumoasa|ploioasa|instabila))\b/u.test(title)
    &&DIRECT.slice(4).some(([other,candidate])=>other!=='17000000'&&candidate.test(title)))continue;
  add(category,'narrative-topic');
 }
 if(MARKET_SUBJECT.test(title)||adultBusiness||INDUSTRY.test(title)||BUSINESS_VALUE_RO.test(title))add('04000000','economic-topic');
 if(TECH.test(title))add('13000000','technical-topic');
 if(MEDICAL.test(title)&&!/\b(?:medical school|medical students?|medical education|facultatea de medicina)\b/u.test(title))add('07000000','medical-topic');
 const selected=resolveSubjectEvidence(evidence);
 if(selected.state!=='insufficient')return selected;
 const topics=[...new Set(evidence.filter(item=>!excluded.has(item.category)).map(item=>item.category))];
 return Object.freeze({state:topics.length===1?'resolved':topics.length>1?'ambiguous':'insufficient',
  category:topics.length===1?topics[0]??null:null,evidence:selected.evidence});
}

// Operational transport alone does not establish an IPTC lifestyle or leisure subject.
const LEISURE_TRAVEL=/\b(?:tourism|tourists?|vacations?|holiday destinations?|city breaks?|backpacking|cruises?|getaways?|(?:solo|family|budget|leisure) travel|travel (?:guides?|tips|destinations?|itineraries|inspiration)|turism|turisti|vacante|calatorii de agrement|destinatii turistice|ghid turistic)\b/u;

const retailCare=(title:string):boolean=>/\bretail medicine\b/u.test(title)&&!FINANCIAL.test(title);

interface HeadlineAnalysis {
 readonly context:SubjectDecision;
 readonly narrative:NewsClassification|null;
 readonly section:NewsCategoryId|'conflict'|null;
 readonly invalid:boolean;
}
function analyzeHeadline(title:string,sourceUrl:string):HeadlineAnalysis {
 const empty=():HeadlineAnalysis=>({context:resolveSubjectEvidence([]),narrative:null,section:null,invalid:true});
 if(!title.trim()||title.length>4000||/[\u0000-\u001f\u007f]/u.test(title))return empty();
 let url:URL;try{url=new URL(sourceUrl);}catch{return empty();}
 if(url.protocol!=='https:'||url.username||url.password||url.port)return empty();
 const headline=literalHeadline(title),normalized=fold(headline),section=sectionCategory(url);
 const context=analyzeSubjectContext(headline),direct=headlineEvidence(normalized,headline);
 if(direct.state==='ambiguous')return {context:direct,narrative:null,section,invalid:false};
 if(direct.category!==null)return {context,narrative:result(direct.category,'headline'),section,invalid:false};
 if(context.evidence.length)return {context,narrative:null,section,invalid:false};
 // Preserve reviewed language coverage only when the evidence resolver found no conflict.
 const semanticUrl=new URL(url.href),language=/^\/(fr|de|es|pt-br|pt-002|ar|japanese)(?:\/|$)/u.exec(url.pathname)?.[1];
 semanticUrl.pathname=language?'/'+language+'/':'/';semanticUrl.search='';semanticUrl.hash='';
 const legacy=classifyNewsHeadline(headline,semanticUrl.href,{publisherFallback:false});
 const category=legacy===null||legacy==='housing'||legacy==='travel'&&!LEISURE_TRAVEL.test(normalized)?null:legacyCategoryToNewsCategory(legacy);
 return {context,narrative:category===null?null:result(category,'headline'),section,invalid:false};
}
export interface NewsSubjectExplanation {
 readonly state:'resolved'|'ambiguous'|'insufficient';
 readonly classification:NewsClassification|null;
 readonly reason:'reported-development'|'corroborated-subject'|'publisher-metadata'|'publisher-section'|'headline'|'legacy-topic'|'conflicting-sections'|'competing-subjects'|'insufficient-evidence'|'invalid-input';
 readonly evidence:readonly SubjectEvidence[];
}
const explanation=(classification:NewsClassification|null,reason:NewsSubjectExplanation['reason'],evidence:readonly SubjectEvidence[],ambiguous=false):NewsSubjectExplanation=>
 Object.freeze({state:classification?'resolved':ambiguous?'ambiguous':'insufficient',classification,reason,evidence});

/** DLKT classification over IPTC, not an IPTC-provided classifier. */
export function explainNewsSubject(title:string,sourceUrl:string):NewsSubjectExplanation {
 return resolveOriginalSubject(title,sourceUrl);
}
export function classifyNewsSubject(title:string,sourceUrl:string):NewsClassification|null {
 return explainNewsSubject(title,sourceUrl).classification;
}
type EvidenceInput=Pick<EvidenceCard,'title'|'sourceUrl'|'sourceIds'|'topic'|'articleSubject'>;
type LocalInput=Pick<LocalCard,'title'|'sourceUrl'|'kind'|'news'>;
function publisherSubject(card:EvidenceInput):Readonly<{classification:NewsClassification|null;conflict:boolean;keywords:ReadonlySet<NewsCategoryId>}> {
 const metadata=card.articleSubject;
 if(!validArticleSubject(metadata,card.sourceUrl))return {classification:null,conflict:false,keywords:new Set()};
  const termCategory=(term:string,section:boolean):NewsCategoryId|null=>{
  const normalized=fold(term),key=normalized.replaceAll(' ','-');
  const definition=NEWS_CATEGORIES.find(category=>[category.iptcLabel,category.label,category.labelRo,category.qcode,category.uri].some(label=>fold(label)===normalized));
   return definition?.id??(Object.hasOwn(SECTIONS,key)?SECTIONS[key]??null:null)
    ??(section&&Object.hasOwn(PUBLISHER_SECTION_LABELS,key)?PUBLISHER_SECTION_LABELS[key]??null:null);
 };
 // Some publishers encode a section hierarchy as "Actualitate, Politic".
 // Keep complete IPTC labels intact, then inspect explicit separated section terms.
 // Multiple distinct subjects remain ambiguous; a quota never supplies a subject.
  const mapped=(values:readonly string[],section:boolean):Set<NewsCategoryId>=>new Set(values.flatMap(term=>{
   const whole=termCategory(term,section);if(whole)return [whole];
   return term.split(/[,;|]/u).map(part=>termCategory(part,section)).filter(isNewsCategoryId);
 }));
  const sections=mapped(metadata.sections,true),keywords=mapped(metadata.keywords,false);
 const words=(value:string):string=>' '+fold(value).replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
 // Each contiguous narrative segment supplies its own corroborating words.
 // Unicode clause boundaries and the quotation-removal sentinel must not join terms.
 const segments=(value:string):readonly string[]=>fold(value).split(/[\p{Terminal_Punctuation}|]+/u);
 const narrativeSegments=segments(literalHeadline(card.title));
 const corroborationWords=narrativeSegments.flatMap(segment=>[
  words(segment),
  words(fold(segment).replace(/\bai(?=[\s-]+(?:models?|systems?|assistants?|chatbots?|tools?|agents?|software)\b)/gu,'artificial intelligence')),
 ]);
 const corroboratedTerms=metadata.keywords.filter(term=>{
  // A publisher's explicit list keeps its original mapping. Each component must
  // occur intact in the narrative; an undelimited phrase is never reconstructed.
  const parts=segments(term).map(words).filter(part=>part.trim().length>0);
  return parts.length>0&&parts.every(part=>corroborationWords.some(segment=>segment.includes(part)));
 });
 const corroborated=mapped(corroboratedTerms,false);
 // These concepts contribute only to headline/keyword agreement. They do not
 // create a publisher-only category that could override a financial development.
 if(corroboratedTerms.some(term=>/^(?:artificial intelligence|machine learning|deep learning|large language models?|inteligenta artificiala)$/u.test(fold(term))))corroborated.add('13000000');
 // A precise section takes precedence over broad keywords. Conflicting sections are not collapsed into one label.
 if(sections.size>1)return {classification:null,conflict:true,keywords:corroborated};
 const choices=sections.size?sections:keywords;
 const category=choices.size===1?[...choices][0]:undefined;
 return {classification:category?result(category,'publisher-metadata'):null,conflict:false,keywords:corroborated};
}
/** All original types use one evidence precedence. Feed IDs and a publisher's
 * general specialty do not describe the subject of an individual article. */
function resolveOriginalSubject(title:string,sourceUrl:string,card?:EvidenceInput):NewsSubjectExplanation {
 const {invalid,context,narrative,section}=analyzeHeadline(title,sourceUrl);
 if(invalid)return explanation(null,'invalid-input',context.evidence);
 const provided=card?.articleSubject?publisherSubject(card):null;
 if(provided?.conflict||section==='conflict')return explanation(null,'conflicting-sections',context.evidence,true);
 if(context.state==='ambiguous')return explanation(null,'competing-subjects',context.evidence,true);
 if(context.category!==null){
  const supported=provided?.classification?.category===context.category?provided.classification:
   result(context.category,section===context.category?'publisher-section':'headline');
  return explanation(supported,'reported-development',context.evidence);
 }
 if(retailCare(fold(literalHeadline(title))))return explanation(result('07000000','headline'),'reported-development',context.evidence);
 if(narrative&&provided?.keywords.has(narrative.category))
  return explanation(provided.classification?.category===narrative.category?provided.classification:narrative,'corroborated-subject',context.evidence);
 if(provided?.classification)return explanation(provided.classification,'publisher-metadata',context.evidence);
 if(section!==null)return explanation(result(section,'publisher-section'),'publisher-section',context.evidence);
 return explanation(narrative,narrative?'headline':'insufficient-evidence',context.evidence);
}
export function explainEvidenceSubject(card:EvidenceInput):NewsSubjectExplanation {
 return resolveOriginalSubject(card.title,card.sourceUrl,card);
}
export function classifyEvidenceCard(card:EvidenceInput):NewsClassification|null {
 return explainEvidenceSubject(card).classification;
}
export function classifyLocalCard(card:LocalInput):NewsClassification|null{
 if(card.kind==='forecast')return result('17000000','record-kind');
 if(card.kind==='local-news'&&card.news)return classifyNewsSubject(card.news.title,card.news.url);
 const subject=classifyNewsSubject(card.title,card.sourceUrl);
 if(subject)return subject;
 return card.kind==='event'?result('01000000','record-kind'):null;
}
export function newsCategory(card:EvidenceCard|LocalCard):NewsCategoryId|null{
 return ('sourceIds' in card?classifyEvidenceCard(card):classifyLocalCard(card))?.category??null;
}
