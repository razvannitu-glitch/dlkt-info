import type {NewsCategoryId} from './news-taxonomy.js';

/** Inference evidence, not source truth and not a calibrated probability. */
export interface SubjectEvidence {
 readonly category:NewsCategoryId;
 readonly role:'development'|'context';
 readonly rule:string;
 readonly clause:number;
}
export interface SubjectDecision {
 readonly state:'resolved'|'ambiguous'|'insufficient';
 readonly category:NewsCategoryId|null;
 readonly evidence:readonly SubjectEvidence[];
}
const fold=(value:string):string=>value.normalize('NFKC').toLowerCase().normalize('NFKD')
 .replace(/(\p{Script=Latin})\p{M}+/gu,'$1').normalize('NFC').replace(/[’‘]/gu,"'").replace(/\s+/gu,' ').trim();

/** A tie is a state, never an array-order tiebreaker. Inputs are bounded trusted rule outputs. */
export function resolveSubjectEvidence(input:readonly SubjectEvidence[]):SubjectDecision {
 const evidence=Object.freeze(input.map(item=>Object.freeze({...item})).sort((a,b)=>
  a.clause-b.clause||a.category.localeCompare(b.category)||a.role.localeCompare(b.role)||a.rule.localeCompare(b.rule)));
 const primary=[...new Set(evidence.filter(item=>item.role==='development').map(item=>item.category))];
 return Object.freeze({state:primary.length===1?'resolved':primary.length>1?'ambiguous':'insufficient',
  category:primary.length===1?primary[0]??null:null,evidence});
}
type Frame=Readonly<{category:NewsCategoryId;rule:string;subject:RegExp;development:RegExp;exclude?:RegExp}>;
const FRAMES:readonly Frame[]=[
 {category:'02000000',rule:'judicial-action',subject:/\b(?:police|prosecutors?|courts?|judges?|polit(?:ia|ie)|procuror\w*|tribunal\w*|judecator\w*)\b/u,
  development:/\b(?:investigat\w*|arrest\w*|convict\w*|sentenc\w*|charges?|rules?|upholds?|rejects?|hears?|anchet\w*|aresta\w*|condamna\w*|trimis in judecata)\b/u},
 {category:'03000000',rule:'transport-incident',subject:/\b(?:bus|buses|cars?|trains?|planes?|aircraft|vehicles?|motorcycles?|autobuz\w*|autocar\w*|masin\w*|vehicul\w*|tren\w*|avion\w*|sofer\w*)\b/u,
  development:/\b(?:crash(?:es|ed|ing)?|collid\w*|derail\w*|overturn\w*|accident(?:ul|e|ele)?|coliziune|rasturn\w*|derai\w*|prabus\w*)\b/u},
 {category:'03000000',rule:'physical-collapse',subject:/\b(?:buildings?|bridges?|stadiums?|stands?|roofs?|tribun\w*|cladir\w*|pod(?:ul|uri)?|acoperis\w*)\b/u,
  development:/\b(?:collaps\w*|prabus\w*|surpat\w*)\b/u},
 {category:'03000000',rule:'hazard-occurrence',subject:/\b(?:earthquakes?|tsunami|wildfires?|floods?|flooding|cutremur\w*|inundati\w*|incendi\w*)\b/u,
  development:/\b(?:hit|hits|struck|damag\w*|destroy\w*|evacuat\w*|lovit|distrus|afectat|evacue\w*)\b/u},
 {category:'03000000',rule:'injurious-incident',subject:/\b(?:accident(?:ul|e|ele)?|collision|coliziune)\b/u,
  development:/\b(?:injur\w*|killed|ranit\w*|rani|cazut|spital|hospital|victim\w*)\b/u},
 {category:'04000000',rule:'financial-results',subject:/\b(?:quarterly|annual|financial|trimestrial\w*|financiar\w*)\b/u,
  development:/\b(?:earnings|profits?|revenue|results|profit\w*|venitur\w*|rezultat\w*)\b/u},
 {category:'05000000',rule:'education-programme',subject:/\b(?:schools?|universit(?:y|ies)|students?|pupils?|scoal\w*|scoli|elev\w*|student\w*|universitat\w*)\b/u,
  development:/\b(?:curriculum|scholarships?|tuition|exam(?:s|ination)?|enrol\w*|learning|programa|burse|examen\w*|inscrier\w*|curs(?:ul|uri|urile)?)\b/u,
  exclude:/\b(?:strike|greva|layoffs?|concedier\w*)\b/u},
 {category:'06000000',rule:'environment-protection',subject:/\b(?:biodiversity|pollution|deforestation|conservation|endangered species|biodiversitate|poluare|defrisari|conservarea naturii|specii protejate)\b/u,
  development:/\b(?:protect\w*|reduc\w*|restore\w*|restaur\w*|ban\w*|interzic\w*)\b/u},
 {category:'07000000',rule:'care-delivery',subject:/\b(?:doctors?|hospitals?|healthcare|health insurance|asigurari de sanatate|medical|medici\w*|spital\w*)\b/u,
  development:/\b(?:treat(?:s|ed|ing|ment|ments)?|therap\w*|rehabilitat\w*|vaccin\w*|tratament\w*|recuperar\w*|ingrijir\w*|terapi\w*)\b/u,
  exclude:/\b(?:medical school|medical students?|medical education|facultatea de medicina)\b/u},
 {category:'07000000',rule:'clinical-subject',subject:/\b(?:clinical|clinic\w*|disease|cancer|diabetes|boala|diabet|scleroza)\b/u,
  development:/\b(?:trials?|treat(?:ment|ments)?|therap\w*|vaccin\w*|tratament\w*|terapi\w*|curativ\w*|complicati\w*)\b/u},
 {category:'08000000',rule:'personal-life',subject:/\b(?:celebrit(?:y|ies)|hollywood|actors?|actresses|vedet\w*|actor\w*|actrit\w*)\b/u,
  development:/\b(?:wedding|engagement|married|divorce|birthday|nunta|logodn\w*|casatori\w*|divort\w*)\b/u},
 {category:'09000000',rule:'employment-action',subject:/\b(?:workers?|teachers?|staff|unions?|employees?|jobs?|workforce|profesor\w*|angajat\w*|sindicat\w*|personalul|compani\w*)\b/u,
  development:/\b(?:strike|layoffs?|vacancies|hiring|recruitment|salary cuts?|pay cuts?|greva|concedier\w*|posturi vacante|angajar\w*|recrutar\w*|salari\w*)\b/u},
 {category:'10000000',rule:'leisure-activity',subject:/\b(?:hobbies|hobby|gardening|birdwatching|vacations?|tourism|gradinarit|vacante|turism)\b/u,
  development:/\b(?:becomes?|popular|tips|guides?|destinations?|sfaturi|ghid\w*|destinati\w*)\b/u},
 {category:'11000000',rule:'government-decision',subject:/\b(?:parliament|government|city council|lawmakers?|guvern\w*|parlament\w*|consiliul local)\b/u,
  development:/\b(?:votes?|adopts?|approves?|bills?|legislation|policy|voteaz\w*|adopt\w*|aproba\w*|legea|proiectul de lege)\b/u},
 {category:'12000000',rule:'religious-practice',subject:/\b(?:pope|church|worshippers?|pilgrims?|papa|biseric\w*|patriarh\w*|credincios\w*)\b/u,
  development:/\b(?:mass|worship|pilgrimage|prayers?|liturghi\w*|pelerinaj\w*|rugaciun\w*)\b/u},
 {category:'13000000',rule:'technical-development',subject:/\b(?:software|engineers?|inginer\w*|machine learning|artificial intelligence|inteligenta artificiala|semiconductor\w*|programatori\w*)\b/u,
  development:/\b(?:launch\w*|unveil\w*|develop\w*|predict\w*|introduc\w*|improv\w*|prevent\w*|lanseaz\w*|dezvolt\w*|preveni\w*|previn\w*|imbunatat\w*|prezic\w*)\b/u},
 {category:'14000000',rule:'social-support',subject:/\b(?:homeless|homelessness|child protection|social services|persoane fara adapost|protectia copilului|asistenta sociala)\b/u,
  development:/\b(?:support|shelter\w*|help|protect\w*|sprijin\w*|adapost\w*|ajutor\w*)\b/u},
 {category:'15000000',rule:'sporting-development',subject:/\b(?:football|soccer|tennis|rugby|basketball|fotbal|handbal|baschet|tenis|echipa|atacant\w*)\b/u,
  development:/\b(?:wins?|defeat\w*|championship|final[ae]?|match|castig\w*|meci\w*|campionat\w*|calific\w*|lot(?:ul)?)\b/u},
 {category:'16000000',rule:'armed-hostilities',subject:/\b(?:airstrikes?|air strikes?|armed conflict|troops|soldiers?|conflict armat|trupe|soldat\w*|bombardamente)\b/u,
  development:/\b(?:hit|hits|attack\w*|kill\w*|launch\w*|ceasefire|atac\w*|ucis|impuscat\w*|lovit|armistitiu|incetarea focului)\b/u},
 {category:'17000000',rule:'weather-forecast',subject:/\b(?:meteorologists?|weather forecast|meteorologi\w*|prognoza meteo|prognoza anm)\b/u,
  development:/\b(?:forecast|predict\w*|warn\w*|rain|snow|temperatures?|anunt\w*|avertiz\w*|ploi|ninsoare|vremea|temperatur\w*)\b/u},
 {category:'01000000',rule:'creative-work',subject:/\b(?:films?|movies?|cinema|novels?|books?|directors?|regizor\w*|film\w*|serial\w*|roman(?:ul|e)?)\b/u,
  development:/\b(?:premier\w*|trailer\w*|release\w*|reviews?|depict\w*|recreat\w*|portray\w*|scene|scenei|filmarea|ecranizar\w*)\b/u},
];

const FICTION=/\b(?:scene|scenei|fictional|fictiv\w*|depict\w*|recreat\w*|portray\w*|filmarea|ecranizar\w*)\b/u;
const PREVENTION=/\b(?:prevent\w*|preveni\w*|previn\w*|predict\w*|simulat\w*|risk of|riscul de|risc de)\b/u;
const LEGAL_EVENT=/\b(?:charged with|convicted|sentenced|class action lawsuit|lawsuit filed|files? (?:a )?lawsuit|criminal trial|trimis in judecata|condamnat\w*|arestat\w*)\b/u;
// Causal/history and explicit object complements are eligible for a secondary role only
// when the independent foreground already expresses a supported development.
const CONTEXT_START=/\b(?:after|following|due to|because of|dupa(?: ce)?|in urma|din cauza|involved in|implicat(?:a|i|e)? in|for (?:the )?patients? (?:injured|hurt)|pentru pacienti\w* ranit\w*|on|about|regarding|privind|despre|asupra)\b/u;
const contextual=(value:string):string=>{
 const match=CONTEXT_START.exec(value);
 if(!match)return value;
 if(match.index===0){const comma=value.indexOf(',');return comma<0?value:value.slice(comma+1);}
 return value.slice(0,match.index);
};

function near(text:string,left:RegExp,right:RegExp):boolean {
 const a=[...text.matchAll(new RegExp(left.source,'gu'))],b=[...text.matchAll(new RegExp(right.source,'gu'))];
 return a.some(x=>b.some(y=>Math.abs(x.index-y.index)<=180));
}
function frames(text:string,clause:number,role:SubjectEvidence['role']):SubjectEvidence[]{
 const found:SubjectEvidence[]=[];
 const fiction=FICTION.test(text)&&/\b(?:films?|movies?|cinema|novels?|regizor\w*|film\w*|serial\w*)\b/u.test(text);
 for(const frame of FRAMES){
  if(frame.exclude?.test(text)||!near(text,frame.subject,frame.development))continue;
  const represented=(frame.category==='03000000'||frame.category==='02000000'||frame.category==='16000000')&&fiction;
  const anticipated=frame.category==='03000000'&&(PREVENTION.test(text)||/\b(?:did not|didn't|has not|never|nu s-a|nu a)\b[^.!?]{0,35}\b(?:crash\w*|collid\w*|rasturn\w*|produs|prabus\w*)\b/u.test(text));
  found.push({category:frame.category,rule:frame.rule,clause,role:represented||anticipated?'context':role});
 }
 if(LEGAL_EVENT.test(text))found.push({category:'02000000',rule:'explicit-judicial-event',clause,role:fiction?'context':role});
 return found;
}

// An explicit new subject/action after coordination cannot disappear inside an
// earlier object complement. Merely listing participants does not open a new event.
const COORDINATED_ACTION=/\b(?:crashes|crashed|collides|collided|overturns|overturned|collapses|collapsed|introduces|introduced|approves|approved|investigates|investigated|arrests|arrested|launches|launched|treats|treated|wins|won|s-a rasturnat|s-a prabusit|introduce|aproba|ancheteaza|lanseaza|castiga|trateaza)\b/u;
function independentClauses(clause:string):readonly string[] {
 for(const match of clause.matchAll(/\b(?:and|but|while|iar|dar|si)\b/gu)){
  const left=clause.slice(0,match.index).trim(),right=clause.slice(match.index+match[0].length).trim();
  if(COORDINATED_ACTION.test(right)&&frames(left,0,'development').some(item=>item.role==='development')
    &&frames(right,0,'development').some(item=>item.role==='development')){
   return [left,...independentClauses(right)];
  }
 }
 return [clause];
}

/**
 * Input is the existing quotation/temporal-safe headline projection, never a body,
 * summary, slug, person lookup or publisher name. Rules describe relationships, not
 * universal language understanding. Unsupported relationships fall back explicitly.
 */
export function analyzeSubjectContext(projectedHeadline:string):SubjectDecision {
 if(!projectedHeadline.trim()||projectedHeadline.length>4000||/[\u0000-\u001f\u007f]/u.test(projectedHeadline))return resolveSubjectEvidence([]);
 const clauses=fold(projectedHeadline).split(/[.!?;]+/u).filter(Boolean).flatMap(independentClauses);
 const evidence:SubjectEvidence[]=[];
 for(const [index,clause] of clauses.entries()){
  const foreground=contextual(clause.trim()),focus=frames(foreground,index,'development');
  // Only an independently recognized development makes a causal/history clause secondary.
  if(foreground!==clause.trim()&&focus.some(item=>item.role==='development')){
   evidence.push(...focus,...frames(clause,index,'context'));
  }else evidence.push(...frames(clause,index,'development'));
 }
 return resolveSubjectEvidence(evidence);
}

/** A domain adjective in an ordinary clothing compound is not a sporting event. */
export function withoutIncidentalTopicModifiers(value:string):string {
 return value.replace(/\b(?:pantofi|incaltaminte|echipament) sport\b|\bsports? (?:shoes|footwear|clothing)\b/giu,' . ');
}
