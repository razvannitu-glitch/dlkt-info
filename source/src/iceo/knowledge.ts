import {isNewsCategoryId,type NewsCategoryId} from './news-taxonomy.js';
import {LOCALES,localeFromPreference,resolveLocale,type Locale} from '../i18n/locale.js';

export const KNOWLEDGE_VERSION='dlkt-knowledge-1' as const;
export type KnowledgeLanguage='en'|'ro'|'it';
export type KnowledgeFilter='all'|NewsCategoryId;
export type KnowledgeFormat='did-you-know'|'on-this-day'|'recipe'|'care'|'useful'|'elsewhere';
export interface KnowledgeCopy {readonly title:string;readonly explanation:string;readonly connection:string}
interface KnowledgeEdition extends KnowledgeCopy {
 readonly topic:string;readonly geographyLabel?:string;
}
export interface KnowledgeCard {
 readonly kind:'knowledge';readonly id:string;readonly revision:number;readonly category:NewsCategoryId;
 readonly format?:KnowledgeFormat;readonly calendarDay?:string;
 readonly topic:Readonly<Record<KnowledgeLanguage,string>>;
 readonly source:Readonly<{publisher:string;url:string}>;
 readonly geography?:Readonly<{countryCode:string;cityIds:readonly string[];label:Readonly<Record<KnowledgeLanguage,string>>}>;
 /** Reviewed editorial suitability across borders, not a content licence or a local availability claim. */
 readonly distribution?:'cross-border';
 readonly copy:Readonly<Record<KnowledgeLanguage,KnowledgeCopy>>;
 /** Additional feed editions may be absent on older or separately admitted cards. */
 readonly readingEditions?:Readonly<Partial<Record<Exclude<Locale,KnowledgeLanguage>,KnowledgeEdition>>>;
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
interface ReviewedAnniversaryPage {
 readonly id:string;readonly url:string;readonly publisher:string;
 readonly calendarDay:string;readonly category:NewsCategoryId;readonly rights:null;
}
interface ReviewedRegionalPage {
 readonly id:string;readonly url:string;readonly publisher:string;
 readonly country:string;readonly label:Readonly<Record<KnowledgeLanguage,string>>;
 readonly rights:KnowledgeSourceRights;
}
type ReviewedKnowledgePage=ReviewedRegionalPage|ReviewedAnniversaryPage;
const reviewedKnowledgePages:readonly ReviewedKnowledgePage[]=Object.freeze([
 Object.freeze({id:"dlkt-elsewhere-nsw-fuelcheck",url:"https://www.nsw.gov.au/legal-and-justice/consumer-rights-and-protection/advertising-product-packaging-and-pricing-laws/fuel-pricing-discounts-and-signage/check-fuel-prices",publisher:"NSW Government",country:"AU",label:Object.freeze({"en":"New South Wales, Australia","ro":"New South Wales, Australia","it":"Nuovo Galles del Sud, Australia"}),rights:Object.freeze({credit:"© State of New South Wales. For current information go to www.nsw.gov.au.",licenseUrl:KNOWLEDGE_CC_BY,policyUrl:"https://www.nsw.gov.au/nsw-government/about-website/copyright"})}),
 Object.freeze({id:"dlkt-elsewhere-nz-unit-pricing",url:"https://www.comcom.govt.nz/regulated-industries/grocery/information-for-consumers/",publisher:"Commerce Commission",country:"NZ",label:Object.freeze({"en":"New Zealand","ro":"Noua Zeelanda","it":"Nuova Zelanda"}),rights:Object.freeze({credit:"Crown Copyright ©, Commerce Commission.",licenseUrl:KNOWLEDGE_CC_BY,policyUrl:"https://www.comcom.govt.nz/using-our-website/copyright/"})}),
 // Original text from public biographical facts. No DVIDS image, footage or excerpt is reused.
 Object.freeze({id:'grace-hopper-born-december-9',url:'https://www.dvidshub.net/video/442304/rear-admiral-grace-hopper-honored-anc',publisher:'Mary Cochran, Arlington National Cemetery / DVIDS',
  calendarDay:'12-09',category:'13000000',rights:null}),
]);
function reviewedKnowledgeBinding(id:unknown,url:unknown):ReviewedKnowledgePage|undefined {
 return reviewedKnowledgePages.find(page=>page.id===id||page.url===url);
}
function matchesReviewedKnowledgeBinding(value:Record<string,unknown>,source:Record<string,unknown>):boolean {
 const page=reviewedKnowledgeBinding(value.id,source.url);
 if(page===undefined)return true;
 if('calendarDay' in page)return value.id===page.id&&source.url===page.url&&source.publisher===page.publisher&&
  value.format==='on-this-day'&&value.calendarDay===page.calendarDay&&value.category===page.category&&
  value.distribution===undefined&&value.geography===undefined;
 const geography=value.geography;
 if(value.id!==page.id||source.url!==page.url||source.publisher!==page.publisher||
  value.format!=='elsewhere'||value.distribution!=='cross-border'||value.category!=='04000000'||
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
function validReadingEditions(value:unknown):boolean {
 if(value===undefined)return true;
 if(!object(value)||Object.keys(value).length===0)return false;
 return Object.entries(value).every(([code,edition])=>{
  const language=localeFromPreference(code);
  return language!==null&&!baseKnowledgeLanguage(language)&&object(edition)&&
   text(edition.topic,60)&&text(edition.title,160)&&text(edition.explanation,600)&&
   text(edition.connection,240)&&(edition.geographyLabel===undefined||text(edition.geographyLabel,100));
 });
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
  Date.parse(value.reviewBy)-Date.parse(value.reviewedAt)>366*86400000||!object(value.copy)||!object(value.topic)||!validReadingEditions(value.readingEditions))return false;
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
 const editions=LOCALES.flatMap(({code})=>{
  if(baseKnowledgeLanguage(code))return [];
  const edition=card.readingEditions?.[code];
  return edition?[[code,edition.topic,edition.title,edition.explanation,edition.connection,edition.geographyLabel??null]]:[];
 });
 return JSON.stringify(['dlkt-knowledge-editorial-v1',card.kind,card.id,card.revision,card.category,
  card.format??null,card.calendarDay??null,card.distribution??null,
  [card.source.publisher,card.source.url],
  geography===undefined?null:[geography.countryCode,[...geography.cityIds],languages.map(language=>geography.label[language])],
  languages.map(language=>[language,card.topic[language],card.copy[language].title,card.copy[language].explanation,card.copy[language].connection]),
  card.reviewedAt,card.publishAt??null,card.reviewBy,
  rights===null?null:[rights.credit,rights.licenseUrl,rights.policyUrl],
  ...editions]);
}
export interface KnowledgeEditorialApproval {
 readonly id:string;readonly revision:number;readonly payload:string;readonly digest:string;
}
// Explicit exact-content decisions only. The text-only anniversary is documented in
// tests/evidence/hopper-calendar-20261208.json. NSW pilot evidence and scope decision:
// tests/evidence/nsw-fuelcheck-admission-20261126.json. The lab copy and NZ remain denied.
// CI verifies SHA-256(payload) and the evidence binding. The browser compares
// the full canonical payload byte-for-byte; no custom crypto in client.
export const KNOWLEDGE_EDITORIAL_APPROVALS:readonly KnowledgeEditorialApproval[]=Object.freeze([
 Object.freeze({"id":"dlkt-elsewhere-nsw-fuelcheck","revision":1,"payload":"[\"dlkt-knowledge-editorial-v1\",\"knowledge\",\"dlkt-elsewhere-nsw-fuelcheck\",1,\"04000000\",\"elsewhere\",null,\"cross-border\",[\"NSW Government\",\"https://www.nsw.gov.au/legal-and-justice/consumer-rights-and-protection/advertising-product-packaging-and-pricing-laws/fuel-pricing-discounts-and-signage/check-fuel-prices\"],[\"AU\",[],[\"New South Wales, Australia\",\"New South Wales, Australia\",\"Nuovo Galles del Sud, Australia\"]],[[\"en\",\"Fuel price comparison\",\"In New South Wales, drivers can compare fuel prices before choosing a station.\",\"The NSW Government's free FuelCheck service displays current fuel prices at different stations, helping drivers compare options before refuelling.\",\"Look for a reliable local comparison service, compare the same fuel type, and consider distance. Use your phone only when you are not driving.\"],[\"ro\",\"Compararea prețurilor carburanților\",\"În New South Wales, șoferii pot compara prețurile carburanților înainte să aleagă o benzinărie.\",\"Serviciul gratuit FuelCheck, oferit de autoritățile din NSW, afișează prețurile actuale la diferite benzinării, pentru a facilita compararea opțiunilor înainte de alimentare.\",\"Verifică dacă există un comparator local de încredere, compară același tip de carburant și ia în calcul distanța. Nu folosi telefonul la volan.\"],[\"it\",\"Confronto prezzi carburanti\",\"Nel Nuovo Galles del Sud, gli automobilisti possono confrontare i prezzi dei carburanti prima di scegliere una stazione.\",\"Il servizio gratuito FuelCheck del governo del Nuovo Galles del Sud mostra i prezzi correnti dei carburanti presso diverse stazioni, aiutando a confrontare le opzioni prima del rifornimento.\",\"Cerca un servizio locale affidabile, confronta lo stesso tipo di carburante e considera la distanza. Non usare il telefono mentre guidi.\"]],\"2026-11-26T20:33:43.000Z\",null,\"2026-12-26T20:33:43.000Z\",[\"© State of New South Wales. For current information go to www.nsw.gov.au.\",\"https://creativecommons.org/licenses/by/4.0/\",\"https://www.nsw.gov.au/nsw-government/about-website/copyright\"]]","digest":"d4c1df98ae87865402292c04c46811d60eee7ed3bde9583f1e16cd243611110e"}),
 Object.freeze({"id":"grace-hopper-born-december-9","revision":1,"payload":"[\"dlkt-knowledge-editorial-v1\",\"knowledge\",\"grace-hopper-born-december-9\",1,\"13000000\",\"on-this-day\",\"12-09\",null,[\"Mary Cochran, Arlington National Cemetery / DVIDS\",\"https://www.dvidshub.net/video/442304/rear-admiral-grace-hopper-honored-anc\"],null,[[\"en\",\"Technology history\",\"Grace Hopper was born on 9 December 1906\",\"In 1944, Hopper helped program the Harvard Mark I computer.\",\"Decades later, the Cray XE6 supercomputer at Berkeley Lab was named for her.\"],[\"ro\",\"Istoria tehnologiei\",\"Grace Hopper s-a nascut pe 9 decembrie 1906\",\"In 1944, Hopper a contribuit la programarea calculatorului Harvard Mark I.\",\"Cateva decenii mai tarziu, supercalculatorul Cray XE6 de la Berkeley Lab a primit numele ei.\"],[\"it\",\"Storia della tecnologia\",\"Grace Hopper nacque il 9 dicembre 1906\",\"Nel 1944 Hopper contribuì a programmare il computer Harvard Mark I.\",\"Decenni dopo, il supercomputer Cray XE6 del Berkeley Lab ricevette il suo nome.\"]],\"2026-12-08T21:50:00.000Z\",null,\"2027-06-06T21:50:00.000Z\",null,[\"fr\",\"Histoire de l’informatique\",\"Grace Hopper est née le 9 décembre 1906\",\"En 1944, Hopper a contribué à programmer le calculateur Harvard Mark I.\",\"Des décennies plus tard, le supercalculateur Cray XE6 du Berkeley Lab a reçu son nom.\",null],[\"es\",\"Historia de la informática\",\"Grace Hopper nació el 9 de diciembre de 1906\",\"En 1944, Hopper participó en la programación del ordenador Harvard Mark I.\",\"Décadas después, el superordenador Cray XE6 de Berkeley Lab recibió su nombre.\",null],[\"pt\",\"História da informática\",\"Grace Hopper nasceu a 9 de dezembro de 1906\",\"Em 1944, Hopper ajudou a programar o computador Harvard Mark I.\",\"Décadas mais tarde, o supercomputador Cray XE6 do Berkeley Lab recebeu o seu nome.\",null],[\"de\",\"Computergeschichte\",\"Grace Hopper wurde am 9. Dezember 1906 geboren\",\"1944 arbeitete Hopper an der Programmierung des Rechners Harvard Mark I mit.\",\"Jahrzehnte später wurde der Supercomputer Cray XE6 am Berkeley Lab nach ihr benannt.\",null],[\"nl\",\"Computergeschiedenis\",\"Grace Hopper werd geboren op 9 december 1906\",\"In 1944 hielp Hopper bij het programmeren van de Harvard Mark I.\",\"Tientallen jaren later werd de Cray XE6-supercomputer van Berkeley Lab naar haar vernoemd.\",null],[\"pl\",\"Historia informatyki\",\"Grace Hopper urodziła się 9 grudnia 1906 roku\",\"W 1944 roku Hopper uczestniczyła w programowaniu komputera Harvard Mark I.\",\"Po kilkudziesięciu latach jej nazwiskiem nazwano superkomputer Cray XE6 w Berkeley Lab.\",null],[\"tr\",\"Bilişim tarihi\",\"Grace Hopper 9 Aralık 1906’da doğdu\",\"Hopper, 1944'te Harvard Mark I bilgisayarının programlanmasına katkıda bulundu.\",\"On yıllar sonra Berkeley Lab'daki Cray XE6 süper bilgisayarına onun adı verildi.\",null],[\"ru\",\"История вычислительной техники\",\"Грейс Хоппер родилась 9 декабря 1906 года\",\"В 1944 году Хоппер участвовала в программировании компьютера Harvard Mark I.\",\"Спустя десятилетия в её честь назвали суперкомпьютер Cray XE6 в лаборатории Беркли.\",null],[\"uk\",\"Історія обчислювальної техніки\",\"Грейс Гоппер народилася 9 грудня 1906 року\",\"У 1944 році Гоппер брала участь у програмуванні комп'ютера Harvard Mark I.\",\"Через кілька десятиліть на її честь назвали суперкомп'ютер Cray XE6 у лабораторії Берклі.\",null],[\"ar\",\"تاريخ الحوسبة\",\"وُلدت غريس هوبر في 9 ديسمبر 1906\",\"في عام 1944، ساهمت هوبر في برمجة حاسوب Harvard Mark I.\",\"وبعد عقود، حمل الحاسوب الفائق Cray XE6 في مختبر بيركلي اسمها.\",null],[\"he\",\"היסטוריה של המחשוב\",\"גרייס הופר נולדה ב־9 בדצמבר 1906\",\"בשנת 1944 השתתפה הופר בתכנות המחשב Harvard Mark I.\",\"כעבור עשרות שנים נקרא מחשב העל Cray XE6 במעבדת ברקלי על שמה.\",null],[\"fa\",\"تاریخ رایانه\",\"گریس هاپر در ۹ دسامبر ۱۹۰۶ به دنیا آمد\",\"هاپر در سال ۱۹۴۴ در برنامه‌نویسی رایانهٔ Harvard Mark I مشارکت داشت.\",\"چند دهه بعد، ابررایانهٔ Cray XE6 در آزمایشگاه برکلی به افتخار او نام‌گذاری شد.\",null],[\"ur\",\"کمپیوٹر کی تاریخ\",\"گریس ہوپر 9 دسمبر 1906 کو پیدا ہوئیں\",\"1944 میں ہوپر نے Harvard Mark I کمپیوٹر کی پروگرامنگ میں حصہ لیا۔\",\"کئی دہائیوں بعد برکلے لیب کے Cray XE6 سپر کمپیوٹر کو ان کا نام دیا گیا۔\",null],[\"hi\",\"कंप्यूटर का इतिहास\",\"ग्रेस हॉपर का जन्म 9 दिसंबर 1906 को हुआ था\",\"1944 में हॉपर ने Harvard Mark I कंप्यूटर की प्रोग्रामिंग में योगदान दिया।\",\"कई दशकों बाद बर्कले लैब के Cray XE6 सुपरकंप्यूटर का नाम उनके सम्मान में रखा गया।\",null],[\"bn\",\"কম্পিউটারের ইতিহাস\",\"১৯০৬ সালের ৯ ডিসেম্বর গ্রেস হপারের জন্ম\",\"১৯৪৪ সালে হপার Harvard Mark I কম্পিউটারের প্রোগ্রামিংয়ে অবদান রাখেন।\",\"কয়েক দশক পরে বার্কলে ল্যাবের Cray XE6 সুপারকম্পিউটারের নাম তাঁর সম্মানে রাখা হয়।\",null],[\"zh-Hans\",\"计算机史\",\"格蕾丝·霍珀出生于1906年12月9日\",\"1944年，霍珀参与了 Harvard Mark I 计算机的编程工作。\",\"几十年后，伯克利实验室的一台 Cray XE6 超级计算机以她的名字命名。\",null],[\"zh-Hant\",\"電腦史\",\"葛麗絲·霍普生於1906年12月9日\",\"1944年，霍普參與了 Harvard Mark I 電腦的程式設計工作。\",\"數十年後，柏克萊實驗室的一台 Cray XE6 超級電腦以她的名字命名。\",null],[\"ja\",\"コンピューターの歴史\",\"1906年12月9日、グレース・ホッパーが誕生\",\"1944年、ホッパーは Harvard Mark I のプログラミングに携わりました。\",\"数十年後、バークレー研究所のスーパーコンピューター Cray XE6 には彼女の名が付けられました。\",null],[\"ko\",\"컴퓨터의 역사\",\"1906년 12월 9일, 그레이스 호퍼가 태어났다\",\"1944년 호퍼는 Harvard Mark I 컴퓨터의 프로그래밍에 참여했습니다.\",\"수십 년 뒤 버클리 연구소의 Cray XE6 슈퍼컴퓨터에 호퍼의 이름이 붙었습니다.\",null],[\"id\",\"Sejarah komputer\",\"Grace Hopper lahir pada 9 Desember 1906\",\"Pada 1944, Hopper ikut memprogram komputer Harvard Mark I.\",\"Beberapa dasawarsa kemudian, superkomputer Cray XE6 di Berkeley Lab diberi nama untuk menghormatinya.\",null],[\"ms\",\"Sejarah komputer\",\"Grace Hopper lahir pada 9 Disember 1906\",\"Pada tahun 1944, Hopper membantu memprogramkan komputer Harvard Mark I.\",\"Beberapa dekad kemudian, superkomputer Cray XE6 di Berkeley Lab dinamakan sempena beliau.\",null],[\"vi\",\"Lịch sử máy tính\",\"Grace Hopper sinh ngày 9 tháng 12 năm 1906\",\"Năm 1944, Hopper tham gia lập trình máy tính Harvard Mark I.\",\"Nhiều thập kỷ sau, siêu máy tính Cray XE6 ở Phòng thí nghiệm Berkeley được đặt theo tên bà.\",null],[\"th\",\"ประวัติศาสตร์คอมพิวเตอร์\",\"เกรซ ฮอปเปอร์ เกิดเมื่อวันที่ 9 ธันวาคม ค.ศ. 1906\",\"ในปี 1944 ฮอปเปอร์มีส่วนร่วมในการเขียนโปรแกรมให้คอมพิวเตอร์ Harvard Mark I\",\"หลายทศวรรษต่อมา ซูเปอร์คอมพิวเตอร์ Cray XE6 ของห้องปฏิบัติการเบิร์กลีย์ได้รับการตั้งชื่อตามเธอ\",null],[\"sw\",\"Historia ya kompyuta\",\"Grace Hopper alizaliwa tarehe 9 Desemba 1906\",\"Mwaka 1944, Hopper alishiriki katika kuandika programu za kompyuta ya Harvard Mark I.\",\"Miongo kadhaa baadaye, kompyuta kuu ya Cray XE6 katika maabara ya Berkeley ilipewa jina lake.\",null],[\"ta\",\"கணினி வரலாறு\",\"கிரேஸ் ஹாப்பர் 1906 டிசம்பர் 9 அன்று பிறந்தார்\",\"1944 ஆம் ஆண்டில் Harvard Mark I கணினிக்கு நிரல் எழுதுவதில் ஹாப்பர் பங்காற்றினார்.\",\"பல பத்தாண்டுகளுக்குப் பின் பெர்க்லி ஆய்வகத்தின் Cray XE6 மீத்திறன் கணினிக்கு அவரது பெயர் சூட்டப்பட்டது.\",null],[\"te\",\"కంప్యూటర్ల చరిత్ర\",\"గ్రేస్ హాపర్ 1906 డిసెంబర్ 9న జన్మించారు\",\"1944లో Harvard Mark I కంప్యూటర్‌కు ప్రోగ్రామ్‌లు రాయడంలో హాపర్ పాల్గొన్నారు.\",\"కొన్ని దశాబ్దాల తర్వాత బర్కిలీ ల్యాబ్‌లోని Cray XE6 సూపర్‌కంప్యూటర్‌కు ఆమె పేరు పెట్టారు.\",null],[\"fil\",\"Kasaysayan ng kompyuter\",\"Ipinanganak si Grace Hopper noong Disyembre 9, 1906\",\"Noong 1944, tumulong si Hopper sa pagprograma ng computer na Harvard Mark I.\",\"Makalipas ang ilang dekada, ipinangalan sa kaniya ang supercomputer na Cray XE6 sa Berkeley Lab.\",null]]","digest":"f863ed046aea8315c15217c44dd7757d4f9157f1e321bc7077ede049234e6a62"}),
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
export function knowledgeLanguage(locale:string):KnowledgeLanguage{
 const root=locale.toLowerCase().split(/[-_]/u)[0];return root==='ro'||root==='it'?root:'en';
}
function baseKnowledgeLanguage(language:Locale):language is KnowledgeLanguage {
 return language==='en'||language==='ro'||language==='it';
}
export function knowledgeReadingLanguage(locale:string):Locale {
 return resolveLocale(locale.replace(/_/gu,'-'));
}
function additionalEdition(card:KnowledgeCard,language:Exclude<Locale,KnowledgeLanguage>):KnowledgeEdition|undefined {
 const edition=card.readingEditions?.[language];
 return card.geography&&!edition?.geographyLabel?undefined:edition;
}
export function knowledgeCatalogForReading(cards:readonly KnowledgeCard[],locale:string):readonly KnowledgeCard[] {
 const language=knowledgeReadingLanguage(locale);
 return baseKnowledgeLanguage(language)?cards:cards.filter(card=>additionalEdition(card,language)!==undefined);
}
export function knowledgeReading(card:KnowledgeCard,locale:string):{
 readonly language:Locale;readonly copy:KnowledgeCopy;readonly geographyLabel:string|undefined;
} {
 const language=knowledgeReadingLanguage(locale);
 if(baseKnowledgeLanguage(language))return {language,copy:card.copy[language],geographyLabel:card.geography?.label[language]};
 const edition=additionalEdition(card,language);
 if(!edition)throw Error('KNOWLEDGE_READING_UNAVAILABLE');
 return {language,copy:edition,geographyLabel:edition.geographyLabel};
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
 const url=new URL('https://www.dlkt.info/');url.searchParams.set('lang',language);url.hash='know/'+card.id;return url.href;
}
export function knowledgeTargetFromHash(hash:string):string|null{
 const match=/^#know\/([a-z][a-z0-9-]{2,79})$/u.exec(hash);return match?.[1]??null;
}
