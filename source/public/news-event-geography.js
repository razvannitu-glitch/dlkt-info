import { eventPlaceMention, exactNativeEventPlace, isEditionTerritoryName, namedCountryJurisdiction, isNamedCountryQualifier, isKnownGeographicName } from './explore-geography.js';
import { foldEventPlace, eventCountryCode, isGuardedEventCountryLabel, isEventCountryLabel, resolveEventCityProof, validEventCityProof } from './explore-event-city-identity.js';
import { newsFeed } from './local-news-policy.js';
import { contextForCard } from './context.js';
import { validArticleSubject } from './article-subject.js';
import { equivalentNeighborhood, validNewsNeighborhood } from './local-edition-area.js';
export { validNewsNeighborhood };
// A name in a byline, comparison or description of a visitor is not the
// reported place. Preserve editorial prefixes such as “VIDEO | …”.
const agencies = new Set(['reuters', 'afp', 'ap', 'associated press', 'agence france-presse']);
const originOfActor = /(?:^|[^\p{L}])(?:tourists?|visitors?|players?|athletes?|runners?|officials?|turi[sș]t(?:ul|a|i|ii|ele)?|sportiv(?:ul|a|i|ii|ele)?)\s+(?:from|din)\s+[\p{Lu}][\p{L}\p{M}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}'’-]*)*/gu;
const aside = /\s*(?:[,;–—]\s*)?(?:according to|compared (?:with|to)|spre deosebire de|potrivit unui raport din)\s+/iu;
function publisherlessWording(value, publisher) {
    // A headline may contain a semantic dash before its final publisher
    // suffix. Inspect final delimiters backwards and remove only an exact
    // publisher/agency name, preserving the complete intervening assertion.
    for (const ending of [...value.matchAll(/\s+[|｜–—-]\s+/gu)].reverse()) {
        const tail = value.slice(ending.index + ending[0].length).trim().toLowerCase();
        if (agencies.has(tail) || tail === publisher.trim().toLowerCase())
            return value.slice(0, ending.index);
    }
    return value;
}
function geographicWording(value, publisher) {
    return publisherlessWording(value, publisher).split(aside, 1)[0].replace(originOfActor, ' ');
}
const locationPhrase = /(?<![\p{L}\p{N}])(?:[Ii]n|[Nn]ear|[Oo]utside|[Aa]cross|[Tt]hroughout|[Tt]o|[Îî]n|[Ll]a|[Ll][âa]ng[ăa]|[Pp]rès de|[Dd]ans|[Àà])\s+(?:(?:cartierul|zona|district|neighborhood|neighbourhood|quartier)\s+)?(?:[Ss]ector(?:ul|ului)?\s+[1-6](?![\p{L}\p{N}])|[\p{Lu}][\p{L}\p{M}'’-]*(?:\s+(?:(?:[Oo]f\s+)?[\p{Lu}][\p{L}\p{M}'’-]*|\d{1,2})){0,3})/gu;
// A location phrase must describe the development. A minister giving a reaction
// in one city does not move the subject of that reaction into that city's feed.
const commentary = /\b(?:comments? on|commented on|reacts? to|reacted to|speaks? about|spoke about|discuss(?:es|ed)?|refers? to|offers? condolences|(?:watch(?:es|ed)?|view(?:s|ed)?) (?:a |the )?(?:live ?stream|footage|video)|messages? of (?:support|solidarity)|comenteaz[aă]|comentarii despre|reac[tț]ioneaz[aă]|vorbe[sș]te despre|a vorbit despre|discut[aă] despre)\b/iu;
const development = /(?:^|[^\p{L}])(?:flood\w*|quakes?|earthquakes?|fires?|accidents?|crash\w*|attacks?|bomb\w*|protest\w*|strikes?|elections?|votes?|concerts?|festival\w*|forecasts?|storm\w*|rains?|evacuat\w*|open(?:s|ed|ing)?|reopen(?:s|ed|ing)?|clos(?:e[sd]?|ing|ure)|restrict\w*|launch\w*|approve\w*|adopt\w*|ban(?:s|ned)?|arrest\w*|outbreak\w*|outage\w*|hospitali[sz]ed|incendiu\w*|incendii\w*|inunda[\p{L}]*|seism\w*|cutremur\w*|accident\w*|prognoz[\p{L}]*|grev[\p{L}]*|alegeri\w*|redeschi[ds][\p{L}]*|deschi[ds][\p{L}]*|[iî]nchi[ds][\p{L}]*|aprob[\p{L}]*|adopt[\p{L}]*|restric[țt][\p{L}]*|avari[\p{L}]*|exploz[\p{L}]*|lovit\w*|inaugur[\p{L}]*)(?=$|[^\p{L}])/iu;
// A direct incident or weather report needs the complete place name at
// the end of the clause. Comparisons, predicted locations and nearby
// places do not establish where this report applies.
const directReport = /^(?:(?:un (?:nou )?episod de )?(?:iarn[ăa] grea|vreme sever[ăa]|ninsori abundente|viscol puternic)|vremea se [îi]nr[ăa]ut[ăa][țt]e[șs]te|urm[ăa]rire (?:[îi]n trafic|ca [îi]n filme|a poli[țt]iei)|severe weather|heavy snowfall|weather worsens|(?:high-speed )?police chase)$/iu;
// Literal temperature changes locate a weather report, including an explicit
// forecast. Only an empty or meteorological introduction may precede the
// complete subject and verb; a nearby metaphor or a speaker is not evidence.
const temperatureStatement = /(?<![\p{L}\p{N}])(?:vremea se (?:[îi]nc[ăa]lze[șşs]te|r[ăa]ce[șşs]te|va (?:[îi]nc[ăa]lzi|r[ăa]ci))|temperaturile (?:cresc|scad|vor (?:cre[șşs]te|sc[ăa]dea))|weather (?:warms|cools|will (?:warm|cool))|temperatures (?:rise|fall|will (?:rise|fall)))$/iu;
const temperaturePrelude = /^(?:(?:dup[ăa] (?:(?:un episod|episoade) de )?(?:ger|ninsori|ploi|viscol)(?: [șşs]i (?:ger|ninsori|ploi|viscol))?|after (?:(?:a period|periods) of )?(?:frost|snowfall|rain|snowstorms)(?: and (?:frost|snowfall|rain|snowstorms))?),\s*)?$/iu;
// Long descriptions can separate a development from its place. Admit only an
// explicitly launched transit service or the physical site of an excavation.
const transitLaunch = /(?:^|[^\p{L}])(?:lanseaz[ăa]|inaugureaz[ăa])\s+(?:(?:un|o|doi|dou[ăa]|trei|patru|\d{1,3})\s+)?(?:noi\s+)?(?:autobuze|tramvaie|linii|rute|curse)(?:\s+(?:noi|electrice|speciale|tematice)){0,3}(?:\s+de\s+[\p{L}]+)?$/iu;
const excavationSite = /(?:^|[^\p{L}])(?:discovered|unearthed|uncovered|excavated|found)\s+(?:in|at)\s+(?:(?:an?|the|lavish|ancient|historic|prehistoric|royal|roman|[\d,]+-year-old)\s+){0,5}(?:burial mound|tomb|grave|site)(?:\s+the\s+(?:length|size|width|height)\s+of\s+(?:an?|the)\s+(?:(?!in\b|at\b|from\b)[a-z-]+\s+){0,2}[a-z-]+)?$/iu;
const properPlace = String.raw `[\p{Lu}][\p{L}\p{M}'’-]*(?:\s+(?:(?:of|de|da|do|del|della|di|des|du|es|am|an|auf|der|den|van|von|en|sur|la|le|las|los|el)\s+){0,3}[\p{Lu}][\p{L}\p{M}'’-]*){0,5}`;
// A service jurisdiction is the operand of the decision, independent of
// the publisher, the reader and the language of the current selection.
// Keep the full assertion anchored. A later unrelated place, qualifier,
// conditional or denial must not be discarded to manufacture a match.
const serviceIssuer = String.raw `(?:[A-Z][A-Z-]{1,14}|(?:City |Municipal )?[Cc]ouncil|Public works department|Transport authority)`;
const municipalDecisions = [
    String.raw `(${properPlace}) Police (?:prohibit|ban|restrict) (?:drones|paragliders|kites)(?:(?:, | and )(?:drones|paragliders|kites)){0,2}(?: (?:during|ahead of) (?:${properPlace}[’']s visit|a state visit|elections))?`,
    String.raw `Building (?:plan approvals|permits) in (${properPlace}) to be processed (?:with)?in [1-9]\d{0,2} (?:hours?|days?|weeks?)`,
    String.raw `${serviceIssuer} invites (?:tenders|bids) for (?:white-topping|repairing|resurfacing|widening|paving) [1-9]\d{0,3}(?:\.\d{1,2})? km of roads (?:in|across) (${properPlace})`,
    String.raw `(?:SIR: )?(${properPlace})[’']s electoral rolls (?:cut|reduced|increased) by (?:over |nearly )?\d{1,2}(?:\.\d+)?%`,
    String.raw `${serviceIssuer} (?:clarifies|confirms|announces) (${properPlace}) metro[’']s (?:revised |new )?\d{1,3}-minute journey time limit`,
    String.raw `(?:Private transport associations|Transport associations|Trade unions|Farmers|Teachers|Drivers|Workers) to (?:stage|hold) (?:a )?(?:protest|strike|rally) in (${properPlace}) on (?:January|February|March|April|May|June|July|August|September|October|November|December) (?:[1-9]|[12]\d|3[01])(?:; (?:women |union )?(?:drivers|members|workers) to lead (?:broom |mass )?(?:agitation|march|rally))?`,
    String.raw `(${properPlace}) launches an? (?:new )?app for (?:public transport|parking|bus passes)(?: and (?:public transport|parking|bus passes))?`,
    String.raw `(?:Municipiul |Orașul )?(${properPlace}) (?:lansează|va avea) o aplicație (?:unică )?pentru (?:parcări|transport(?: public)?|sesizări)(?:(?:, | și )(?:parcări|transport(?: public)?|sesizări|evenimente sportive și culturale)){0,4}`,
    String.raw `(${properPlace}) lance une application pour (?:le stationnement|les transports en commun)`,
    String.raw `(${properPlace}) lanza una aplicación para (?:el transporte público|el estacionamiento)`,
    String.raw `(${properPlace}) lança um aplicativo para (?:o transporte público|estacionamento)`,
].map(pattern => new RegExp('^' + pattern + '[.!]?$', 'u'));
const landAcquisition = new RegExp(String.raw `^Exproprieri(?: cu scandal)? în (Sectorul [1-6]) din (${properPlace})(?:[.!]|\. (?:Familii|Locuitori|Proprietari) (?:revoltate|revoltați|nemulțumiți|afectați)(?: pentru că (?:vor pierde|pierd) (?:o parte din )?(?:curți|terenuri|case))?(?:: „(?:Nu vrem|Refuzăm|Cerem) despăgubiri[.!]?”)?)?$`, 'u');
function municipalPlace(text) {
    const district = landAcquisition.exec(text);
    if (district)
        return { place: district[2], district: district[1] };
    for (const pattern of municipalDecisions) {
        const name = pattern.exec(text)?.[1];
        if (name)
            return { place: name };
    }
    return null;
}
// These locatives require a named incident immediately before the place. Words like
// Spanish “en” and Italian “a” also introduce audiences, destinations and bylines.
const incidentLocation = new RegExp(String.raw `(?<![\p{L}\p{N}])(?:` +
    String.raw `(?:[Ii]ncendios?|[Ii]nundaci[oó]n(?:es)?|[Tt]erremotos?)\s+en|` +
    String.raw `(?:[Ii]ncendi(?:o)?|[Aa]lluvion[ei]|[Tt]erremot[oi])\s+(?:a|in)|` +
    String.raw `(?:[Ii]ncendies?|[Ii]nondations?|[Ss][eé]ismes?)\s+(?:à|en|au|aux)|` +
    String.raw `(?:Brand|Brände|Erdbeben|Überschwemmung(?:en)?)\s+in|` +
    String.raw `(?:[Ll]anza|[Ii]naugura)\s+(?:(?:una|dos|tres|\d{1,3})\s+)?(?:nuevas?\s+)?(?:rutas?|l[ií]neas?)\s+de\s+(?:autob[uú]s|tranv[ií]a)\s+en|` +
    String.raw `(?:[Ll]ance|[Ii]naugure)\s+(?:(?:une|deux|trois|\d{1,3})\s+)?(?:nouvelles?\s+)?lignes?\s+de\s+(?:bus|tramway)\s+à)\s+(${properPlace})`, 'gu');
// An explicitly named incident site or a territorial service withdrawal is
// stronger than the publisher's nationality. Keep the affected place separate
// from an audience, origin of an actor, or an adjacent foreign jurisdiction.
const explicitFacilityIncident = new RegExp(String.raw `^(?:[Pp]anic[ăa]|[Ii]ncident|[Aa]tac|[Ii]ncendiu|[Ee]xplozie)\s+la\s+(?:spitalul|clinica|[șşs]coala|gara|aeroportul|fabrica)\s+din\s+(${properPlace})`, 'u');
// A located hotel fire is a physical incident, not the country of the publisher.
// Admit a complete direct assertion or explicit evacuation from the burning hotel.
// The place itself still has to resolve through the existing exact city/country rules.
const hotelFireReport = new RegExp(String.raw `^[Ii]ncendiu\s+la\s+(?:hotelul|un\s+(?:cunoscut\s+)?hotel)\s+din\s+(?<place>${properPlace})$`, 'u');
const hotelFireEvacuation = new RegExp(String.raw `^(?:(?:[Zz]eci|[Ss]ute|\d{1,5}) de (?:copii|persoane|oameni|turi[șşs]ti)|[Mm]ai mul[țţt]i (?:copii|oameni|turi[șşs]ti)|[Cc]opiii|[Tt]uri[șşs]tii|[Pp]ersoanele)(?: [șşs]i (?:doi|trei|patru|\d{1,4}) (?:profesori|adul[țţt]i))?\s+au\s+(?:ie[șşs]it|fost evacua[țţt]i)\s+(?:[îi]n miezul nop[țţt]ii\s+)?din\s+hotelul\s+din\s+(?<place>${properPlace})\s+care\s+a\s+luat\s+foc$`, 'u');
// Permit only the directly related physical damage/evacuation continuation,
// never arbitrary second sentences (which can deny or relocate the incident).
const hotelFireAftermath = /^(?:\.\s*(?:Focul a afectat (?:etajul|acoperi[șşs]ul)(?: [șşs]i (?:etajul|acoperi[șşs]ul))?(?: cl[ăa]dirii)?(?:\.\s*\d{1,5} de (?:persoane|oameni) s-au autoevacuat)?\.?)?)?$/u;
const hotelFireEvacuationAftermath = /^(?:\.\s*(?:Unde a pornit incendiul\.?)?)?$/u;
const uncertainHotelFire = /(?:^|[^\p{L}])(?:nu|dac[ăa]|ipotetic[ăa]?|fictiv[ăa]?|simulare|exerci[țţt]iu|ar fi|ar putea)(?=$|[^\p{L}])/iu;
const territorialWithdrawal = new RegExp(String.raw `^(?:(?:[Uu]n|[Uu]na|[Aa]|[Tt]he)\s+)?(?:[\p{L}]+\s+){0,3}(?:post de radio|canal TV|serviciu|radio station|TV channel|service)\s+(?:dispare din|se retrage din|is withdrawn from|withdraws from|ceases operations in)\s+(${properPlace})`, 'u');
const siteNonAssertionTail = /^\s*(?:[:;–—-]\s*)?(?:nu (?:a avut loc|s-a produs|s-a [îi]nt[âa]mplat|este real)|ar (?:putea fi|fi) (?:un |o )?(?:simulare|exerci[țt]iu|fictiv[ăa]?)|(?:este|a fost) (?:un |o )?(?:simulare|exerci[țt]iu|fictiv[ăa]?)|(?:only|merely) in (?:a |the )?(?:fictional )?(?:simulation|exercise|story)|(?:did not|never) (?:happen(?:ed)?|occur(?:red)?)|(?:is|was) (?:a )?(?:simulation|fictional|fiction|exercise))(?=$|[^\p{L}\p{M}])/iu;
// A directly affected place (“floods hit Bucharest”) or a governing subject
// (“Romania adopts …”, “Bucharest City Council approves …”) is also eligible.
const affectedPlace = new RegExp(String.raw `(?:^|[^\p{L}])(?:hit|hits|strikes|struck|damages|affects|inundates|floods|evacuates|a lovit|a afectat|a inundat)\s+(${properPlace})`, 'gu');
// The title-case role belongs to the actor, not the municipality's name.
// A lazy place operand leaves an explicit civic role available to the grammar;
// do not make the entire proper-place expression case-insensitive.
const governingPlaceOperand = properPlace.replace(/\{0,5\}$/u, '{0,5}?');
// A council can approve a real exercise; it cannot establish a real approval
// when the headline explicitly situates the action itself in a simulation.
const governingSimulationTail = /(?:^|\s)(?:in (?:a|the) (?:fictional )?(?:simulation|imaginary scenario)|[îi]ntr-o simulare|[îi]ntr-un scenariu fictiv)[.!]?\s*$/iu;
const governingRole = String.raw `(?:[Cc]ity [Cc]ouncil|[Gg]overnment|[Pp]arliament|[Cc]ouncil|[Vv]oters)`;
const governingPlace = new RegExp(String.raw `(?:^|[^\p{L}])(${governingPlaceOperand})(?:['’]s)?(?:\s+(${governingRole}))?\s+(?:[Aa]pproves?|[Aa]dopts?|[Oo]pens?|[Rr]eopens?|[Cc]loses?|[Ll]aunches|[Bb]ans|[Vv]otes|[Ii]ntroduces|[Rr]estricts|[Aa]prob[ăa]|[Aa]dopt[ăa]|[Dd]eschide|[Ii]naugureaz[ăa]|[Rr]estric[țt]ioneaz[ăa])(?=$|[^\p{L}])`, 'gu');
// Read the expressly named deciding court. The country of the defendant, a
// treaty partner or a newspaper never establishes the judicial jurisdiction.
const courtName = String.raw `(?:(?:high|supreme|constitutional|federal|national)\s+)?court`;
const courtAction = String.raw `(?:rules|declares|strikes down|upholds|annuls|overturns|invalidates)`;
const courtPlace = String.raw `[\p{Lu}][\p{L}\p{M}'’-]*(?:\s+(?:[Oo]f\s+)?[\p{Lu}][\p{L}\p{M}'’-]*){0,3}?`;
const decidingCourtBefore = new RegExp(String.raw `^(${courtPlace})\s+${courtName}\s+${courtAction}\b`, 'iu');
const decidingCourtAfter = new RegExp(String.raw `^(?:(?:the\s+)?${courtName}\s+of\s+(${properPlace})\s+${courtAction}\b|` +
    String.raw `(?:la\s+)?cour\s+(?:suprême|constitutionnelle)\s+(?:du|de|des)\s+(${properPlace})\s+(?:déclare|annule|confirme|invalide)\b|` +
    String.raw `(?:el\s+)?tribunal\s+(?:supremo|constitucional)\s+de\s+(${properPlace})\s+(?:declara|anula|confirma|invalida)\b|` +
    String.raw `mahakama\s+(?:kuu|ya\s+katiba)\s+nchini\s+(${properPlace})\s+(?:yabatilisha|imebatilisha|yaamua|imeamua)\b)`, 'iu');
function courtJurisdiction(wording) {
    const match = decidingCourtBefore.exec(wording) ?? decidingCourtAfter.exec(wording);
    return match?.slice(1).find(place => place !== undefined)?.replace(/['’]s$/iu, '');
}
// A law-making body's directly reported legislative action is evidence of
// the body's jurisdiction, not of countries mentioned in the legislation.
// Match the complete territorial operand and the legislative object. These
// are original-language constructions, not a publisher-country shortcut.
const legislaturePatterns = Object.freeze([
    /^(?<place>[^\u0000-\u001f?？؟:;,]{2,100}?)(?:['’]s)?\s+(?:house(?: of representatives)?|senate|parliament|congress|national assembly|government|cabinet)\s+(?:passes|passed|approves|approved|adopts|adopted|rejects|rejected)\s+(?:[^.!?;\s]+\s+){0,8}(?:bill|law|act|budget|legislation)(?=$|[^\p{L}\p{M}])/iu,
    /^(?:le\s+)?(?:parlement|sénat|gouvernement|assemblée nationale)\s+(?:de|du|des)\s+(?<place>[^\u0000-\u001f?？؟:;,]{2,100}?)\s+(?:adopte|approuve|rejette)\s+(?:[^.!?;\s]+\s+){0,8}(?:loi|budget|législation)(?=$|[^\p{L}\p{M}])/iu,
    /^(?:el\s+)?(?:parlamento|senado|congreso|gobierno|asamblea nacional)\s+(?:de|del)\s+(?<place>[^\u0000-\u001f?？؟:;,]{2,100}?)\s+(?:aprueba|adopta|rechaza)\s+(?:[^.!?;\s]+\s+){0,8}(?:ley|presupuesto|legislación)(?=$|[^\p{L}\p{M}])/iu,
    /^(?:parlamentul|senatul|guvernul|camera deputaților)\s+din\s+(?<place>[^\u0000-\u001f?？؟:;,]{2,100}?)\s+(?:adopt[ăa]|aprob[ăa]|respinge)\s+(?:[^.!?;\s]+\s+){0,8}(?:legea|lege|legislația|bugetul|buget|proiectul de lege)(?=$|[^\p{L}\p{M}])/iu,
    /^(?:il\s+)?(?:parlamento|senato|governo)\s+(?:di|del|della)\s+(?<place>[^\u0000-\u001f?？؟:;,]{2,100}?)\s+(?:approva|adotta|respinge)\s+(?:[^.!?;\s]+\s+){0,8}(?:legge|bilancio|legislazione)(?=$|[^\p{L}\p{M}])/iu,
    /^(?:o\s+)?(?:parlamento|senado|congresso|governo)\s+(?:de|do|da|dos|das)\s+(?<place>[^\u0000-\u001f?？؟:;,]{2,100}?)\s+(?:aprova|adota|rejeita)\s+(?:[^.!?;\s]+\s+){0,8}(?:lei|orçamento|legislação)(?=$|[^\p{L}\p{M}])/iu,
]);
function legislativeJurisdiction(wording) {
    if (/[?？؟]/u.test(wording) || /\b(?:simulation|fictional|virtual|hypothetical|imaginary|forecast)\b/iu.test(wording))
        return undefined;
    for (const pattern of legislaturePatterns) {
        const place = pattern.exec(wording)?.groups?.place?.trim();
        if (place)
            return place;
    }
    return undefined;
}
// An expressly named country's central bank acting on its own policy rate
// establishes national jurisdiction, not the bank's headquarters or the
// publisher's edition. Require the complete affirmative original; do not
// truncate comparisons, predictions or a second development to fit this rule.
const monetaryPolicyCountry = String.raw `[^\u0000-\u001f?？؟:;|]{2,100}?`;
// Admit only an observed country-wide wage change or a measured pay
// distribution. A currency, a publisher or a hypothetical is insufficient.
const earningsReports = Object.freeze([
    new RegExp(String.raw `^(?<place>${monetaryPolicyCountry}) din spatele salariului mediu:\s*(?:jum[ăa]tate|\d{1,2}%) dintre (?:angaja[țt]i|salaria[țt]i) c[âa][șs]tig[ăa] (?:cel mult|cel pu[țt]in|sub|peste) \d[\d.,]{0,12} (?:de )?(?:lei|euro|dolari)(?: [îi]n m[âa]n[ăa])?[.!]?$`, 'iu'),
    new RegExp(String.raw `^salariul (?:mediu|median|minim)(?: net| brut)? (?:[îi]n|din) (?<place>${monetaryPolicyCountry}) a (?:crescut|sc[ăa]zut) cu \d{1,3}(?:[.,]\d{1,2})?\s*%[.!]?$`, 'iu'),
    new RegExp(String.raw `^(?:the )?(?:average|median|minimum) (?:wages?|earnings|pay|salar(?:y|ies)) in (?<place>${monetaryPolicyCountry}) (?:rose|fell|increased|decreased) by \d{1,3}(?:[.,]\d{1,2})?\s*%[.!]?$`, 'iu'),
]);
const monetaryPolicyAction = String.raw `(?:raises?|raised|cuts?|cut|lowers?|lowered|holds?|held|keeps?|kept|increases?|increased|reduces?|reduced)\s+(?:(?:its|the)\s+)?(?:(?:benchmark|policy|base|key)\s+)?interest rates?(?:\s+(?:by|to)\s+\d{1,4}(?:[.,]\d{1,4})?\s*(?:%|percent|percentage points?|basis points?))?(?:\s+(?:in (?:a )?bid\s+)?to\s+(?:stabili[sz]e|curb|tame|contain|combat|fight|slow|ease)\s+inflation)?(?:\s+marking\s+(?:a\s+)?(?:new\s+)?\d{1,3}-year\s+(?:high|low))?[.!]?$`;
const monetaryPolicyPatterns = Object.freeze([
    new RegExp(String.raw `^(?<place>${monetaryPolicyCountry})['’]s\s+central bank\s+${monetaryPolicyAction}`, 'iu'),
    new RegExp(String.raw `^(?:the\s+)?central bank of\s+(?<place>${monetaryPolicyCountry})\s+${monetaryPolicyAction}`, 'iu'),
]);
function monetaryPolicyJurisdiction(raw, publisher) {
    const complete = publisherlessWording(raw, publisher);
    for (const pattern of monetaryPolicyPatterns) {
        const place = pattern.exec(complete)?.groups?.place?.trim();
        if (place)
            return place;
    }
    return undefined;
}
// A named country's own statutory or regulatory decision is a national
// jurisdiction, even when the headline uses the country as the decision-maker.
// The Portuguese constructions are complete assertions: do not infer a site
// from an arbitrary actor, a foreign co-party or a place mentioned in the object.
// Preserve case in the literal country operand and require a civic/legal object.
const portugueseDecisionWord = String.raw `[\p{Ll}\p{M}][\p{Ll}\p{M}'’-]{0,40}`;
const portugueseNationalDecisions = Object.freeze([
    new RegExp(String.raw `^(?<place>${properPlace}) (?:amplia|ampliou|reduz|reduziu|restringe|restringiu|reforça|reforçou|limita|limitou) (?:os )?poderes (?:de|das|dos) (?:agências de (?:espionagem|inteligência|segurança)|autoridades (?:de saúde|policiais)|(?:órgãos|serviços) de (?:segurança|inteligência|fiscalização))[.!]?$`, 'u'),
    new RegExp(String.raw `^(?<place>${properPlace}) (?:explicita|explicitou|determina|determinou|estabelece|estabeleceu) em lei que (?:${portugueseDecisionWord} ){1,6}(?:não )?(?:é|são|constitui|constituem) (?:uma? )?(?:obrigação|obrigações|direito|direitos|dever|deveres|crime|crimes|proibição|proibições)(?: ${portugueseDecisionWord}){0,3}[.!]?$`, 'u'),
    new RegExp(String.raw `^(?<place>${properPlace}) (?:aprova|aprovam|aprovou|aprovaram|autoriza|autorizam|autorizou|autorizaram) (?:o |um )?(?:exames? de sangue|testes? (?:de sangue|genéticos?)) para detectar (?:câncer|cancro|doenças?)(?:, apesar de dúvidas sobre (?:a )?(?:eficácia|segurança|precisão))?[.!]?$`, 'u'),
]);
function portugueseNationalJurisdiction(raw, publisher) {
    const complete = publisherlessWording(raw, publisher);
    for (const pattern of portugueseNationalDecisions) {
        const place = pattern.exec(complete)?.groups?.place;
        if (place)
            return place;
    }
    return undefined;
}
// Distinguish an expressly located diplomatic meeting from readers, a
// commentary, a visitor's origin, a planned trip, or another place named
// merely as the subject of talks. A complete named place is mandatory.
const meetingSitePatterns = Object.freeze([
    new RegExp(String.raw `^${properPlace}\s+(?:welcomes?|welcomed|hosts?|hosted|meets?|met)\s+${properPlace}\s+in\s+(?<place>${properPlace})(?:,\s*(?<parent>${properPlace}))?\s+for\s+(?:(?:bilateral|peace|trade|official|diplomatic)\s+)?(?:talks|negotiations|a meeting)\b`, 'u'),
    new RegExp(String.raw `^${properPlace}\s+(?:accueille|reçoit|rencontre)\s+${properPlace}\s+à\s+(?<place>${properPlace})(?:,\s*(?<parent>${properPlace}))?\s+pour\s+(?:des\s+)?(?:pourparlers|discussions|négociations|une réunion)(?=$|[^\p{L}\p{M}])`, 'u'),
    new RegExp(String.raw `^${properPlace}\s+(?:recibe|acoge)\s+(?:a\s+)?${properPlace}\s+en\s+(?<place>${properPlace})(?:,\s*(?<parent>${properPlace}))?\s+para\s+(?:conversaciones|negociaciones|una reunión)(?=$|[^\p{L}\p{M}])`, 'u'),
    new RegExp(String.raw `^${properPlace}\s+(?:primește|primeşte|îl primește|îl primeşte)\s+(?:pe\s+)?${properPlace}\s+(?:la|în)\s+(?<place>${properPlace})(?:,\s*(?<parent>${properPlace}))?\s+pentru\s+(?:discuții|discuţii|negocieri|o întâlnire)(?=$|[^\p{L}\p{M}])`, 'u'),
]);
const otherMeetingPlace = new RegExp(String.raw `(?<![\p{L}\p{N}])(?:[Ee]n|[Ee]m|[Dd]e|[Aa]|[Aa]u|[Aa]ux)\s+(${properPlace})`, 'gu');
function directMeetingSite(wording) {
    if (/[?？؟]/u.test(wording) || /\b(?:simulation|fictional|virtual|hypothetical|imaginary|planned|proposed|forecast)\b/iu.test(wording))
        return undefined;
    for (const pattern of meetingSitePatterns) {
        const result = pattern.exec(wording), place = result?.groups?.place;
        if (!result || !place)
            continue;
        // A second explicit locative can be another event or the true meeting site.
        const tail = wording.slice(result[0].length);
        if ([...tail.matchAll(locationPhrase), ...tail.matchAll(otherMeetingPlace)].length > 0)
            return undefined;
        const parent = result.groups?.parent;
        return parent === undefined ? { place } : { place, parent };
    }
    return undefined;
}
// Observed road-surface conditions identify the expressly named national jurisdiction.
// A complete assertion is required: forecasts, comparisons, other locations and
// unrelated additional clauses must continue through the existing conservative rules.
const nationalRoadCondition = new RegExp(String.raw `^(?:(?:drumurile|[șşs]oselele)(?:\s+na[țt]ionale)?\s+din\s+(${properPlace})\s+(?:s-au transformat [îi]n (?:adev[ăa]rate\s+)?patinoare|au devenit (?:adev[ăa]rate\s+)?(?:patinoare|capcane de ghea[țt][ăa])|sunt (?:acoperite de ghea[țt][ăa]|[îi]nghe[țt]ate|alunecoase))(?:\.\s+[șşs]oferii,?\s+(?:pu[șşs]i [îi]n dificultate|au dificult[ăa][țt]i)\s+din cauza ghe[țt]ii)?|roads\s+(?:in|across)\s+(${properPlace})\s+(?:are|have become|became)\s+(?:icy|ice-covered|covered with ice|slippery))[.!]?$`, 'iu');
// Require the place to be the grammatical subject of an observation. A number
// belongs to weather only with its unit or an explicit weather superlative.
const observationSubject = new RegExp(String.raw `^(${properPlace})\s+(?:records?|recorded|[îi]nregistreaz[ăa]|enregistre|registra|registró|verzeichnet(?:e)?)\s+`, 'iu');
const weatherQuantity = /^(?:in\s+\d{4}\s+|în\s+\d{4}\s+)?(?:-?\d{1,4}(?:[.,]\d+)?\s*(?:°\s*[CF](?![\p{L}])|(?:mm|cm|inches)\s+(?:(?:of|de|di)\s+)?(?:rainfall|rain|snow|pluie|lluvia|chuva|neve|pioggia|Niederschlag|Schnee|precipita[țt]ii)(?![\p{L}]))|(?:cele mai (?:multe|pu[țt]ine) precipita[țt]ii|(?:the |its )?(?:highest|lowest|heaviest) (?:one-day |daily |monthly )?(?:rainfall|snowfall|temperature))(?![\p{L}]))/iu;
// A second named location in the measurement clause can identify the actual
// measuring station. Preserve uncertainty when the two places differ.
const otherObservationPlace = new RegExp(String.raw `(?:^|\s)(?:[Ii]n|[Îî]n|[Ee]n|[Ee]m|[Dd]ans|[Àà]|[Nn]ear|[Bb]ei)\s+(${properPlace})`, 'gu');
// A located civic service also identifies the territory the story covers, even
// in a headline describing a report rather than a new decision.
const jurisdiction = new RegExp(String.raw `(?:^|[^\p{L}])(?:[Jj]usti[țt]ia|[Ii]nstitu[țt]ii(?:le)? medicale|[Ss]pitale(?:le)?|[ȘșSs]coli(?:le)?|[Ii]nstan[țt]ele|[Ss]istemul (?:medical|judiciar)|[Tt]ransportul public|[Hh]ealth system|[Jj]ustice system|[Pp]ublic hospitals|[Ss]chools)\s+(?:din|în|in|of|across)\s+(${properPlace})`, 'gu');
const foldPlace = (value) => value.normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').toLowerCase().replace(/[’‘]/gu, "'").trim();
const nearest = (tiers) => tiers.includes('neighborhood') ? 'neighborhood' : tiers.includes('local') ? 'local' : tiers.includes('national') ? 'national' : 'international';
const qualifier = /^\s*(?:,\s*|\(\s*|(?:din|in|în)\s+)([\p{Lu}][\p{L}\p{M}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}'’-]*){0,2})/u;
// An explicit reporting clause or complete editorial marker is not a parent territory.
function placeQualifier(after) {
    if (/^\s*\((?:VIDEO|PHOTO|FOTO|IMAGINI)\)/iu.test(after))
        return undefined;
    if (/^\s*,\s*(?:mayor|officials?|police|reuters|afp|associated press|primarul|autoritățile|autoritatile|poliția|politia)\s+(?:confirms?|says?|reports?|announces?|states?|confirm[ăa]|anun[țt][ăa]|spune|declar[ăa])(?![\p{L}\p{M}])/iu.test(after))
        return undefined;
    const match = qualifier.exec(after);
    if (match && /^\s*,/u.test(after) && isNamedCountryQualifier(match[1]) && /^\s+(?:confirms?|says?|reports?|announces?|states?|sends?|offers?|pledges?|promises?|provides?|confirm[ăa]|anun[țt][ăa]|spune|declar[ăa]|trimite|ofer[ăa])(?![\p{L}\p{M}])/iu.test(after.slice(match[0].length)))
        return undefined;
    return match?.[1];
}
// Non-Latin originals need their own grammatical evidence. A complete,
// directly located incident is intentionally narrower than a place mention:
// forecasts, commentary, newspaper names, proximity and mixed developments
// must not inherit the nearest city. These rules read only the original.
const nativeIncidentPatterns = Object.freeze([
    /^(?<place>[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{2,40})で(?:火災|地震|洪水|停電|交通事故)(?:が)?(?:発生(?:した)?|起きた|起きる)?[。！？]?$/u,
    /^(?:在)?(?<place>[\p{Script=Han}]{2,40})(?:发生|發生)(?:一起|一宗)?(?:火灾|火災|地震|洪水|停电|停電|交通事故)[。！？]?$/u,
    /^(?<place>[\p{Script=Hangul}]{1,40})에서\s*(?:화재|지진|홍수|정전|교통사고)(?:가|이)?\s*(?:발생(?:했다|해)?|일어났다)?[.!?]?$/u,
    /^(?:اندلاع\s+حريق|وقوع\s+(?:زلزال|حادث(?:\s+مروري)?)|انقطاع\s+الكهرباء|حدوث\s+فيضانات|حريق)\s+في\s+(?<place>[\p{Script=Arabic}\p{M}][\p{Script=Arabic}\p{M} ]{1,79})[.!؟،]?$/u,
]);
// The direct-incident patterns deliberately cover a small grammar. An
// explicit question/denial of the same kinds of incidents may fall outside
// that grammar, but must never become affirmative evidence through a tagged
// excerpt. Inspect the incident-bearing clause; a separate question about
// the consequences of an asserted event is not itself a denial.
const nativeIncidentLexeme = /(?:火災|火灾|地震|洪水|停電|停电|交通事故|화재|지진|홍수|정전|교통사고|حريق|حرائق|زلزال|حادث|انقطاع\s+الكهرباء|فيضانات)/u;
const nativeIncidentNonAssertions = Object.freeze([
    /[?？؟]/u,
    /(?:(?:発生(?:した|しました)?|起き(?:た|ました|る))(?:の)?か(?:もしれない|(?=$|[\s、，,）)]))|発生(?:していない|しなかった|せず)|起き(?:ていない|なかった))/u,
    /(?:(?:没(?:有)?|沒有|并未|並未|尚未|未|是否|会不会|會不會)(?:发生|發生)|(?:没(?:有)?|沒有|并未|並未|尚未)(?:地震|火灾|火災|洪水|停电|停電|交通事故)|[吗嗎](?=$|[\s、，,）)]))/u,
    /(?:발생(?:했나(?:요)?|했습니까|하지\s+않)|일어나지\s+않|(?:화재|지진|홍수|정전|교통사고)(?:가|이)?\s*없었)/u,
    /(?<![\p{Script=Arabic}\p{M}])(?:هل\s+|لم\s+(?:يندلع|يحدث|يقع|تقع|تشهد)\s+|لا\s+(?:(?:يوجد|توجد)\s+)?(?:حريق|حرائق)(?![\p{Script=Arabic}\p{M}]))/u,
]);
function hasNativeIncidentNonAssertion(wording) {
    return wording.split(/[。.!！؛;]+/u).some(clause => nativeIncidentLexeme.test(clause) && nativeIncidentNonAssertions.some(pattern => pattern.test(clause)));
}
function nativeIncidentPlace(wording) {
    if (wording.length > 240)
        return null;
    // Recognize a question or unfinished punctuation as a located non-assertion
    // rather than falling through to an unrelated excerpt or publisher tag.
    const sentence = wording.replace(/[.。!！?？؟،、，,;；…]+$/u, '');
    for (const pattern of nativeIncidentPatterns) {
        const place = pattern.exec(sentence)?.groups?.place?.trim();
        if (place)
            return { place, asserted: pattern.test(wording) && !/[?？؟،、，,;；…]/u.test(wording) && !sentence.endsWith('起きる') };
    }
    return null;
}
// Match the complete location operand of a direct incident assertion before
// consulting the all-locale country labels. Unlike a free-text place mention,
// the whole operand must be the country name: a second place, a qualifier, a
// quoted incident, an audience or a publisher cannot supply a country here.
// This also permits uncased scripts that cannot match the properPlace grammar.
const completeCountryIncident = /^(?:(?:fire|fires|flood|floods|earthquake|earthquakes|quake|quakes|storm|storms)\s+(?:in|across)|(?:floods?|storms?|earthquakes?|fires?)\s+(?:hit|strike|struck)|(?:incendiu|incendii|inunda[țt]ii|cutremur|cutremure)\s+în|(?:incendios?|inundaci[oó]n(?:es)?|terremotos?)\s+en|(?:incendi(?:o)?|alluvion[ei]|terremot[oi])\s+(?:a|in)|(?:incendies?|inondations?|[sS][eé]ismes?)\s+(?:à|en|au|aux)|(?:Brand|Brände|Erdbeben|Überschwemmung(?:en)?)\s+in)\s+(?<place>[^\u0000-\u001f?？؟]{1,100})$/iu;
// Bind the entire assertion to its incident site. A victim's origin,
// proximity or a speculative verb cannot introduce the location. The
// Romanian form also permits an explicitly quoted method and a narrow
// non-locative account of the loss, never arbitrary trailing sentences.
const robberyReport = /^(?:(?:jaf|t[âa]lh[ăa]rie)\s+[îi]n|(?:armed\s+)?robbery\s+in|raub(?:überfall)?\s+in|vol\s+à\s+main\s+armée\s+à|robo\s+en|rapina\s+a|assalto\s+em)\s+([^?!;]{1,100}?)[.!]?$/iu;
// A unique catalog candidate does not disambiguate a calendar term, season
// or common noun in the original. Require a verified geographic qualifier
// (or an explicitly named city council), not reader location or publisher.
const ambiguousBareEventPlace = /^(?:january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|autumn|winter|fall|downtown|bank|metro|casa|piata)$/u;
const robberyVictimsEnglish = /^(?:(?:a|an|two|three|four|[1-9]\d?)\s+)?(?:tourists?|visitors?|travellers?|travelers?|women|woman|men|man)\s+(?:(?:was|were)\s+)?robbed\s+in\s+([^?!;]{1,100}?)[.!]?$/iu;
const robberyVictimsRomanian = String.raw `(?:un|o|doi|dou[ăa]|trei|patru|[1-9]\d?)\s+(?:turist(?:[ăa]|e)?|turi[șşs]ti|b[ăa]rba[țt]i?|femei(?:e)?|t[âa]n[ăa]r(?:[ăa])?|tiner[ie]|persoan[ăa]|persoane)`;
const robberyPairRomanian = String.raw `(?:un|o)\s+\p{L}{2,25}\s+[șşs]i\s+(?:un|o)\s+\p{L}{2,25}`;
const robberyMethodRomanian = String.raw `(?:\s+prin\s+[„“"]metoda\s+[\p{L}-]{2,30}(?:\s+[\p{L}-]{2,30})?[”"“])?`;
const robberyLossRomanian = String.raw `(?:\.\s+Cum\s+(?:a|au)\s+fost\s+l[ăa]sa[țt](?:[ăa]|i|e)?\s+f[ăa]r[ăa]\s+bani)?`;
const robberyPassiveRomanian = new RegExp(String.raw `^(?:${robberyVictimsRomanian}|${robberyPairRomanian}),?\s+(?:(?:a|au)\s+fost\s+)?jefui[țt](?:[ăa]|i|e)?${robberyMethodRomanian},?\s+[îi]n\s+([^.!?;]{1,100})${robberyLossRomanian}[.!]?$`, 'iu');
const locationPrefix = /^(?:in|near|outside|across|throughout|to|în|la|lângă|langa|près de|dans|à)\s+/iu;
const districtPrefix = /^(?:(?:cartierul|cartier|zona|district|neighborhood|neighbourhood|quartier)\s+)/u;
// A complete original operand may explicitly name one or two parent territories.
// A reader's edition, a publisher, and a translated field are never qualifiers.
function completePlace(value) {
    const raw = value.trim();
    if (!raw || raw.length > 100 || /[?？؟\u0000-\u001f]/u.test(raw))
        return null;
    const parentheses = /^([^(),]+)\s*\(([^()]+)\)$/u.exec(raw);
    const parts = (parentheses ? [parentheses[1], ...parentheses[2].split(',')] : raw.split(',')).map(part => part.trim());
    if (parts.length < 1 || parts.length > 3 || parts.some(part => !part || /[()]/u.test(part)))
        return null;
    return { place: parts[0], qualifiers: parts.slice(1) };
}
function strictLocationQualifiers(after) {
    const tail = after.trim();
    if (!tail || /^[.!:;|](?:\s|$)/u.test(tail))
        return [];
    if (/^(?:\((?:VIDEO|PHOTO|FOTO|IMAGINI)\)|,\s*(?:(?:damaging (?:homes|roads)|(?:thousands|hundreds) evacuated|(?:mayor|officials?) confirms? closure|Reuters reports)))[.!]?$/iu.test(tail))
        return [];
    const parent = /^(?:,\s*|\(\s*|(?:din|in|în)\s+)(.+)$/iu.exec(tail);
    if (!parent)
        return null;
    const literal = parent[1].replace(/^(.+?)\)\s*[.!]?$/u, '$1').replace(/[.!]$/u, '');
    // Keep whole Unicode country labels (including parentheses or commas).
    if (isEventCountryLabel(literal))
        return [literal];
    const values = literal.split(',').map(value => value.trim());
    return values.length >= 1 && values.length <= 2 && values.every(value => value.length > 0 && value.length <= 100 && !/[()?!:;|]/u.test(value)) ? values : null;
}
function identityPlaceTier(identity, place, qualifiers, city, country, explicitCityCouncil = false) {
    if (!qualifiers.length && (isGuardedEventCountryLabel(place) || !explicitCityCouncil && ambiguousBareEventPlace.test(foldEventPlace(place))))
        return { tier: 'international', known: true };
    const found = identity(place, qualifiers), resolved = found.resolved;
    // A complete country label takes precedence over a city's coincident alias.
    // Preserve exact canonical city-state labels only when the catalog itself
    // identifies the selected city uniquely, not when it merely shares an alias.
    if (!qualifiers.length && (eventCountryCode(place) === country || namedCountryJurisdiction(place, country))) {
        // Preserve the explicitly established Singapore city-state contract only.
        // A country and a coincident city spelling are not a general equivalence
        // (e.g. Mozambique, Djibouti or San Marino).
        const local = country === 'SG' && city?.id === '1880252' && resolved?.cityId === city.id && resolved.countryCode === country && foldEventPlace(place) === foldEventPlace(city.name);
        return { tier: local ? 'local' : 'national', known: true };
    }
    if (!qualifiers.length && isEventCountryLabel(place))
        return { tier: 'international', known: true };
    return { tier: resolved?.countryCode === country ? (resolved.cityId !== null && resolved.cityId === city?.id ? 'local' : 'national') : 'international', known: found.known };
}
// A civic operation may have a geographically certain jurisdiction even if
// its implementation is scheduled or a regulation is still a proposal.
// Match the complete territorial SUBJECT and its action, rather than a city
// token in an actor's name, a publisher section, or an arbitrary locative.
const civicNumber = String.raw `(?:one|two|three|four|five|six|seven|eight|nine|ten|\d{1,4})`;
const civicAmount = String.raw `\d{1,4}(?:[.,]\d{1,3}){0,3}(?:\s+(?:de\s+)?(?:milioane|miliarde))?\s+(?:de\s+)?(?:lei|euro|dolari)`;
const civilLocale = String.raw `(?:luni|mar[țţt]i|miercuri|joi|vineri|s[âa]mb[ăa]t[ăa]|duminic[ăa])`;
const civicTerritorialAssertions = Object.freeze([
    // The actor is a territorial police authority, not a tourist or visitor.
    new RegExp(String.raw `^(?<place>${properPlace}) police (?:arrest|detain|charge) ${civicNumber} (?:individuals|suspects|people|men|women)(?: (?:evading court sessions|wanted in criminal cases|absconding from court proceedings))?[.!]?$`, 'iu'),
    new RegExp(String.raw `^${civicNumber} police commissionerates mark (?:a )?(?:major )?(?:shift|change) in (?<place>${properPlace})[’']s policing(?: amid (?:rising|falling|increasing|declining) crime(?: in \d{4})?)?[.!]?$`, 'iu'),
    new RegExp(String.raw `^${civicNumber} (?:held|arrested|detained) in raids on (?:illegal )?[\p{L}\p{M} -]{0,40}(?:gambling|betting)(?:, [\p{L}\p{M} -]{1,35}(?:gambling|betting))? in (?<place>${properPlace})[.!]?$`, 'iu'),
    // A public-service route or supply interruption is expressly scoped to a
    // territory. Keep planned route changes distinct from completed outages.
    new RegExp(String.raw `^traseele a \d{1,3} linii de transport public din (?<place>${properPlace}) vor fi modificate ${civilLocale}(?: [șşs]i ${civilLocale})?(?:\. Str[ăa]zile pe care traficul va fi restric[țţt]ionat)?[.!]?$`, 'iu'),
    new RegExp(String.raw `^(?:peste\s+)?\d{1,4}(?:[.,]\d{3}){0,3}\s+(?:de\s+)?(?:blocuri|locuin[țţt]e|cl[ăa]diri) din (?<place>${properPlace}) (?:au r[ăa]mas|sunt) f[ăa]r[ăa] (?:c[ăa]ldur[ăa]|ap[ăa]|electricitate)(?:\. (?<actor1>${properPlace}) [șşs]i (?<actor2>${properPlace}) se acuz[ăa] reciproc)?[.!]?$`, 'iu'),
    new RegExp(String.raw `^(?:taximetri[șşs]tii|[șşs]oferii de taxi) din (?<place>${properPlace}),? obliga[țţt]i s[ăa] accepte plata cu cardul\s+[–—-]\s+proiect (?:oficial )?de regulament pentru (?:POS obligatoriu|plata cu cardul) [îi]n taxi[.!]?$`, 'iu'),
    new RegExp(String.raw `^(?:\d{1,4}(?:,\d{3})*|${civicNumber}) (?:homes|apartments|buildings) in (?<place>${properPlace}) (?:are|left) without (?:heat|water|electricity|power)[.!]?$`, 'iu'),
    new RegExp(String.raw `^(?:public transport|bus|tram) routes in (?<place>${properPlace}) will be (?:changed|modified|rerouted) on (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?: and (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))?[.!]?$`, 'iu'),
    new RegExp(String.raw `^\d{1,4}(?:[.,]\d{3})* (?:viviendas|edificios) (?:de|en) (?<place>${properPlace}) (?:se quedaron|están) sin (?:agua|electricidad|calefacción)[.!]?$`, 'iu'),
    new RegExp(String.raw `^\d{1,4}(?:[., ]\d{3})* (?:logements|immeubles) (?:à|dans) (?<place>${properPlace}) (?:sont privés d['’](?:eau|électricité)|sont sans chauffage)[.!]?$`, 'iu'),
]);
const civicSpending = new RegExp(String.raw `^(?<place>${properPlace}) (?:a pl[ăa]tit|a cheltuit|a alocat) ${civicAmount} (?:pe|pentru) [\p{Ll}\p{M} -]{2,60}(?:\. (?<opinion>(?:Mai bine (?:[îi]mi|mi)|Cred c[ăa]|[Îî]n opinia mea)\s+[^.!?;|]{1,180}))?[.!]?$`, 'u');
function civicTerritorialSubject(wording, identity, city, country) {
    const match = civicTerritorialAssertions.map(pattern => pattern.exec(wording)?.groups).find(Boolean) ?? civicSpending.exec(wording)?.groups;
    if (!match?.place)
        return undefined;
    const { place, actor1, actor2, opinion } = match;
    // A trailing accusation or opinion cannot add an independently located
    // development. Do not elide a named foreign city to fit the main clause.
    if ([actor1, actor2].some(actor => actor !== undefined && (isKnownGeographicName(actor) || identity(actor, []).known)))
        return 'international';
    if (opinion && ([...opinion.matchAll(localLocator)].length > 0 || development.test(opinion)))
        return 'international';
    const target = identityPlaceTier(identity, place, [], city, country);
    // Romanian definite articles are grammatical, not a fuzzy city match.
    if (!target.known && country === 'RO' && place.endsWith('ul') && civicSpending.test(wording))
        return identityPlaceTier(identity, place.slice(0, -2), [], city, country).tier;
    return target.tier;
}
// A proposal or funding decision has a territory even before it takes effect.
// Determine the jurisdiction from the full subject and the same public authority,
// never from a politician's name, the feed city, or the presence of a place token.
const civicAppNeed = String.raw `(?:spune|declar[ăa]|afirm[ăa]|anun[țţt][ăa]) c[ăa] este (?:imperios )?necesar ca (?:municipiul |ora[șşs]ul )?(?<place>${properPlace}) s[ăa] aib[ăa] (?:propria aplica[țţt]ie|o aplica[țţt]ie proprie)`;
const explicitMayorApp = new RegExp(String.raw `^(?:VIDEO\s*\|\s*)?Primarul din (?<issuer>${properPlace}) ${civicAppNeed}[.!]?$`, 'u');
// A named actor alone does not establish a jurisdiction. This form must name
// the same city's reviewed public authority in its second complete clause.
// The negative evaluation of that authority's digitisation is not a denial
// of the primary (explicitly future) civic proposal.
const namedMayorApp = new RegExp(String.raw `^(?:VIDEO\s*\|\s*)?(?<actor>${properPlace}) ${civicAppNeed}\. [ÎI]ngrijorat de faptul c[ăa] (?<authority>PMB) nu st[ăa] prea bine cu digitalizarea, primarul cere ajutorul (?:companiilor private|speciali[șşs]tilor IT|firmelor de tehnologie)[.!]?$`, 'u');
function municipalityIdentity(identity, place) {
    const literal = identity(place, []);
    // The Romanian definite suffix is grammatical only when the complete
    // municipality operand has no competing catalog identity.
    const confirmed = !literal.known && place.endsWith('ul') ? identity(place.slice(0, -2), []) : literal;
    return confirmed.resolved?.cityId ? confirmed.resolved : null;
}
function municipalDigitalTier(wording, identity, city, country, reviewedAuthority) {
    const match = explicitMayorApp.exec(wording)?.groups ?? namedMayorApp.exec(wording)?.groups;
    if (!match?.place)
        return undefined;
    const target = municipalityIdentity(identity, match.place);
    if (!target || target.countryCode !== country)
        return 'international';
    const authority = match.issuer ? municipalityIdentity(identity, match.issuer) : match.authority === 'PMB' ? reviewedAuthority : undefined;
    if (authority?.cityId !== target.cityId || authority.countryCode !== target.countryCode)
        return 'international';
    return target.cityId === city?.id ? 'local' : 'national';
}
// A complete seismic report may put magnitude and time between its event and
// geographic operand, or attach a time-only reporting continuation. Require
// the whole original, not a directional substring or publisher's edition.
const romanianDayPart = String.raw `${civilLocale}(?:\s+(?:diminea[țţt][ăa]|dup[ăa]-amiaz[ăa]|seara|noaptea))?`;
const englishDayPart = String.raw `(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:\s+(?:morning|afternoon|evening|night))?`;
const seismicAssertions = Object.freeze([
    new RegExp(String.raw `^Cutremur(?: de \d{1,2}(?:[.,]\d{1,2})? grade)? [îi]n (?<place>${properPlace})(?:, ${romanianDayPart})?(?:\. [ÎI]n ce jude[țţt] s-a produs seismul)?[.!]?$`, 'iu'),
    new RegExp(String.raw `^Cutremur, ${romanianDayPart}, [îi]ntr-o zon[ăa] (?:neobi[șşs]nuit[ăa]|seismic[ăa]|muntoas[ăa]|de coast[ăa]) din (?<place>${properPlace})[.!]?$`, 'iu'),
    new RegExp(String.raw `^(?:An? )?magnitude[- ]\d{1,2}(?:\.\d{1,2})? earthquake (?:in|hits|strikes) (?<place>${properPlace})(?:, ${englishDayPart})?[.!]?$`, 'iu'),
    new RegExp(String.raw `^(?:Un )?s[eé]isme de magnitude \d{1,2}(?:[.,]\d{1,2})? (?:à|en|au|aux|frappe) (?<place>${properPlace})[.!]?$`, 'iu'),
    new RegExp(String.raw `^(?:Un )?terremoto de magnitud \d{1,2}(?:[.,]\d{1,2})? (?:en|sacude) (?<place>${properPlace})[.!]?$`, 'iu'),
]);
// A named administrative county is not the city sharing its name. Prove the
// county-country association from the same immutable catalog's exact regional
// label and deliberately return country scope (even for its county capital).
const roadIncidentActor = String.raw `(?:Un|Doi|Dou[ăa]|Trei|Patru|Cinci|Mai mul[țţt]i|Mai multe|\d{1,3}) (?:[șşs]oferi?|persoane?|oameni|pasageri?|victime)`;
const countyRoadIncident = new RegExp(String.raw `^(?:(?:${roadIncidentActor}) (?:a murit|au murit|a fost r[ăa]nit[ăa]?|au fost r[ăa]ni[țţt]i|au fost r[ăa]nite) [îi]ntr-un accident produs|Accident (?:rutier )?produs) pe un drum din jude[țţt]ul (?<place>${properPlace})[.!]?$`, 'iu');
function countyIncidentTier(place, identity, country) {
    const region = identity(place, []).resolved;
    const label = foldPlace(place);
    const knownRegion = region?.region === undefined ? null : foldPlace(region.region);
    return region?.countryCode === country && (knownRegion === label + ' county' || knownRegion === 'county of ' + label) ? 'national' : 'international';
}
// Named national beneficiaries of a public healthcare investment establish
// its jurisdiction. An unspecified government, currency or language does not.
const nationalHealthInvestment = new RegExp(String.raw `^Guvernul a aprobat construirea (?:primului|unui|unor|celui de-al doilea) (?:centru|centre) de (?:protonoterapie|radioterapie|oncologie|dializ[ăa]) pentru pacien[țţt]ii (?:oncologici|renali) din (?<place>${properPlace})[.!]?$`, 'iu');
// Territorial waters, rather than a ship's flag or the adjacent sea, identify
// the maritime jurisdiction. An expressly named country or the reviewed exact
// Romanian territorial adjective may supply that operand.
const romanianMaritimeTerritory = /^Alert[ăa] [îi]n Marea Neagr[ăa]\. (?:[ÎI]nc[ăa] )?(?:o nav[ăa] maritim[ăa]|(?:dou[ăa]|trei|patru|cinci|\d{1,3}|mai multe) nave maritime),? [îi]n pericol,? [îi]n apele teritoriale (?:ale Rom[âa]niei|rom[âa]ne[șşs]ti)[.!]?$/iu;
function exactCountryTier(place, country) {
    return !isGuardedEventCountryLabel(place) && eventCountryCode(place) === country ? 'national' : 'international';
}
function completeTerritorialAssertion(wording, identity, city, country) {
    const municipal = municipalDigitalTier(wording, identity, city, country);
    if (municipal !== undefined)
        return municipal;
    for (const assertion of seismicAssertions) {
        const place = assertion.exec(wording)?.groups?.place;
        if (place)
            return identityPlaceTier(identity, place, [], city, country).tier;
    }
    const county = countyRoadIncident.exec(wording)?.groups?.place;
    if (county)
        return countyIncidentTier(county, identity, country);
    const national = nationalHealthInvestment.exec(wording)?.groups?.place;
    if (national)
        return exactCountryTier(national, country);
    // The complete sea must be compatible with the territorial claim. The
    // supported Romanian construction names the Black Sea; do not discard an
    // incompatible ocean or assume an unverified coast for other countries.
    if (romanianMaritimeTerritory.test(wording))
        return country === 'RO' ? 'national' : 'international';
    return undefined;
}
function wordingTier(raw, publisher, scope, city, country, neighborhood, localAnchor, domesticPlace, identity, anchorScope) {
    const wording = geographicWording(raw, publisher);
    // Keep the surrounding original for homonym guards such as “Paris, Texas”.
    const full = scope(wording);
    const locatedScope = (fragment, place, qualifiers = [], explicitCityCouncil = false) => {
        const operand = place ?? fragment;
        if (!qualifiers.length && !explicitCityCouncil && ambiguousBareEventPlace.test(foldEventPlace(operand)))
            return 'international';
        if (identity) {
            const verified = identityPlaceTier(identity, operand, qualifiers, city, country, explicitCityCouncil);
            // An omitted membership proof is not proof of absence. Never use an
            // unresolved operand to borrow a city's identity from the selected feed.
            return verified.tier;
        }
        const matched = scope(fragment);
        if (matched === 'international' || full === 'international')
            return place && domesticPlace?.(place) ? 'national' : 'international';
        return matched === 'local' && full === 'local' ? 'local' : 'national';
    };
    if (identity && (/[?？؟]/u.test(publisherlessWording(raw, publisher)) || /^(?:no|not|false report of|rumou?r of|simulation of|exercise simulating|niciun|nicio|nu a avut loc|fals|simulare|exercițiu de)\s+/iu.test(wording)))
        return { tier: 'international', located: true };
    if (commentary.test(wording))
        return { tier: 'international', located: true };
    if (hasNativeIncidentNonAssertion(publisherlessWording(raw, publisher)))
        return { tier: 'international', located: true };
    if (identity && publisherlessWording(raw, publisher) === wording) {
        const assertion = completeTerritorialAssertion(wording, identity, city, country);
        if (assertion !== undefined)
            return { tier: assertion, located: true };
        const civic = civicTerritorialSubject(wording, identity, city, country);
        if (civic !== undefined)
            return { tier: civic, located: true };
        const service = municipalPlace(wording);
        if (service) {
            let target = identityPlaceTier(identity, service.place, [], city, country);
            // Romanian definite suffix (-ul) is grammatical, not a second alias.
            // Never strip it from a known or ambiguous catalog name.
            if (!target.known && country === 'RO' && service.place.endsWith('ul') && / (?:lansează|va avea) o aplicație /u.test(wording))
                target = identityPlaceTier(identity, service.place.slice(0, -2), [], city, country);
            const district = service.district !== undefined && target.tier === 'local' && city !== null && neighborhood !== undefined
                && validNewsNeighborhood(neighborhood, city) && equivalentNeighborhood(service.district, neighborhood);
            return { tier: district ? 'neighborhood' : target.tier, located: true };
        }
    }
    const nativePlace = nativeIncidentPlace(wording);
    if (nativePlace !== null) {
        // The narrow native grammar means a complete original assertion, not a
        // partial sentence manufactured by removing an attribution or comparison.
        // An exact publisher byline may be removed; other qualifiers may not.
        if (!nativePlace.asserted || publisherlessWording(raw, publisher) !== wording)
            return { tier: 'international', located: true };
        if (identity)
            return { tier: locatedScope(nativePlace.place, nativePlace.place), located: true };
        const verified = exactNativeEventPlace(nativePlace.place, city, country);
        return { tier: verified === 'city' ? 'local' : verified === 'country' ? 'national' : 'international', located: true };
    }
    if (identity && publisherlessWording(raw, publisher) === wording) {
        const site = robberyReport.exec(wording)?.[1] ?? robberyVictimsEnglish.exec(wording)?.[1] ?? robberyPassiveRomanian.exec(wording)?.[1];
        if (site) {
            const operand = completePlace(site);
            if (!operand || /^\p{Ll}/u.test(operand.place))
                return { tier: 'international', located: true };
            return { tier: locatedScope(operand.place, operand.place, operand.qualifiers), located: true };
        }
    }
    const countryPlace = completeCountryIncident.exec(wording)?.groups?.place;
    if (countryPlace && identity) {
        // Reject qualifying/aside editing of the original; use the complete
        // operand with its literal punctuation first (e.g. EE. UU. or A.S.).
        if (publisherlessWording(raw, publisher) !== wording)
            return { tier: 'international', located: true };
        // Only a complete, explicitly marked district and its parent can identify
        // a sub-city place. An arbitrary unrecognized city is not a district.
        const districtLiteral = countryPlace.replace(/[.!。！]$/u, '');
        const district = /^(?:cartierul|cartier|zona|district|neighborhood|neighbourhood|quartier)\s+(.+?)\s+(?:din|in|în)\s+(.+?)$/iu.exec(districtLiteral)
            ?? /^(sector(?:ul|ului)?\s+[1-6])\s*,\s*(.+)$/iu.exec(districtLiteral);
        if (district && city) {
            const parent = identityPlaceTier(identity, district[2], [], city, country);
            if (parent.tier === 'local') {
                const same = neighborhood !== undefined && validNewsNeighborhood(neighborhood, city) && equivalentNeighborhood(district[1], neighborhood);
                return { tier: same ? 'neighborhood' : 'local', located: true };
            }
            return { tier: 'international', located: true };
        }
        // Preserve only previously reviewed, article-bound exact non-city anchors,
        // independent of certificate presence. A selected area alone is no proof.
        const anchorOperand = countryPlace.replace(/[.!。！]$/u, '');
        const anchored = anchorScope?.(anchorOperand) ?? 'international';
        if (anchored !== 'international') {
            const same = neighborhood !== undefined && city !== null && validNewsNeighborhood(neighborhood, city) && equivalentNeighborhood(anchorOperand, neighborhood);
            return { tier: same ? 'neighborhood' : anchored, located: true };
        }
        for (const literal of [...new Set([countryPlace, countryPlace.replace(/[.!。！]$/u, '')])]) {
            if (isEventCountryLabel(literal))
                return { tier: identityPlaceTier(identity, literal, [], city, country).tier, located: true };
        }
        for (const literal of [...new Set([countryPlace, countryPlace.replace(/[.!。！]$/u, '')])]) {
            if (!/[,()]/u.test(literal))
                continue;
            const verified = identityPlaceTier(identity, literal, [], city, country);
            if (verified.known)
                return { tier: verified.tier, located: true };
        }
        // Only a confirmed road closure with an optional count of unnamed
        // administrative divisions can follow the exact country operand here.
        const closure = /^(.+?)\s+(?:close[sd]?|block(?:s|ed)?)\s+roads(?:\s+(?:in|across)\s+(?:several|multiple|two|three|four|five|[1-9]\d{0,2})\s+(?:counties|districts|regions|provinces))?[.!]?$/iu.exec(countryPlace);
        if (closure && isEventCountryLabel(closure[1]))
            return { tier: identityPlaceTier(identity, closure[1], [], city, country).tier, located: true };
        // A narrow reporting suffix is not a second geographical operand. Do not
        // strip arbitrary prose, a phrase about an audience, or a further incident.
        const report = /^(.+?)(?:\s*\((?:VIDEO|PHOTO|FOTO|IMAGINI)\)|,\s*(?:(?:damaging (?:homes|roads)|(?:thousands|hundreds) evacuated|(?:mayor|officials?) confirms? closure|Reuters reports)))$/iu.exec(countryPlace.replace(/[.!。！]$/u, ''));
        if (report) {
            const operand = completePlace(report[1]);
            if (operand)
                return { tier: identityPlaceTier(identity, operand.place, operand.qualifiers, city, country).tier, located: true };
        }
        for (const literal of [...new Set([countryPlace, countryPlace.replace(/[.!。！]$/u, '')])]) {
            // Country labels can contain literal commas and parentheses (CLDR).
            const operand = completePlace(literal);
            if (!operand)
                continue;
            const verified = identityPlaceTier(identity, operand.place, operand.qualifiers, city, country);
            if (verified.known || verified.tier !== 'international')
                return { tier: verified.tier, located: true };
        }
        return { tier: 'international', located: true };
    }
    const legacyCountryPlace = countryPlace?.replace(/[.!]$/u, '');
    if (!identity && countryPlace && (namedCountryJurisdiction(countryPlace, country) || legacyCountryPlace !== undefined && namedCountryJurisdiction(legacyCountryPlace, country))) {
        // Preserve the established nearer tier in a city sharing the name of its
        // country. Exact country evidence is not otherwise evidence for that city.
        return { tier: full === 'local' && scope(legacyCountryPlace ?? countryPlace) === 'local' ? 'local' : 'national', located: true };
    }
    const court = courtJurisdiction(wording);
    if (court)
        return { tier: namedCountryJurisdiction(court, country) ? 'national' : 'international', located: true };
    const legislature = legislativeJurisdiction(wording);
    if (legislature && namedCountryJurisdiction(legislature, country))
        return { tier: 'national', located: true };
    if (legislature && isNamedCountryQualifier(legislature))
        return { tier: 'international', located: true };
    for (const pattern of earningsReports) {
        const place = pattern.exec(publisherlessWording(raw, publisher))?.groups?.place;
        if (!place)
            continue;
        const code = isGuardedEventCountryLabel(place) ? null : eventCountryCode(place);
        return { tier: code !== null && code === country ? 'national' : 'international', located: true };
    }
    const monetary = monetaryPolicyJurisdiction(raw, publisher);
    if (monetary) {
        // Use exact, guarded country identity, never a city or generic place match.
        const code = isGuardedEventCountryLabel(monetary) ? null : eventCountryCode(monetary);
        return { tier: code !== null && code === country ? 'national' : 'international', located: true };
    }
    const portugueseDecision = portugueseNationalJurisdiction(raw, publisher);
    if (portugueseDecision) {
        // A country-subject decision cannot establish city or neighborhood scope;
        // an unqualified city, guarded homonym or unknown alias fails closed.
        // EUA is the Portuguese CLDR short name for the United States; it is
        // ambiguous outside this complete Portuguese assertion. Do not admit it
        // as a generic geographic alias, and do not fold the acronym's case.
        const code = portugueseDecision === 'EUA' ? 'US' : isGuardedEventCountryLabel(portugueseDecision) ? null : eventCountryCode(portugueseDecision);
        return { tier: code !== null && code === country ? 'national' : 'international', located: true };
    }
    const meeting = directMeetingSite(wording);
    if (meeting) {
        const { place, parent } = meeting;
        if (identity)
            return { tier: locatedScope(place, place, parent === undefined ? [] : [parent]), located: true };
        if (parent !== undefined && !namedCountryJurisdiction(parent, country))
            return { tier: 'international', located: true };
        // A selected city must match the complete site, not another city named in
        // the topic of the meeting. Other cities use the existing unique-catalog
        // witness; no guess based on a politician or publisher is introduced.
        if (city && isEditionTerritoryName(place, city) && scope(place) === 'local' && full === 'local')
            return { tier: 'local', located: true };
        if (namedCountryJurisdiction(place, country) || parent !== undefined || domesticPlace?.(place))
            return { tier: 'national', located: true };
        return { tier: 'international', located: true };
    }
    const roadCondition = nationalRoadCondition.exec(wording);
    if (roadCondition) {
        const place = roadCondition[1] ?? roadCondition[2];
        if (place && namedCountryJurisdiction(place, country))
            return { tier: 'national', located: true };
    }
    const observation = observationSubject.exec(wording);
    if (observation) {
        const place = observation[1], details = wording.slice(observation[0].length), quantity = weatherQuantity.exec(details);
        if (quantity) {
            const remainder = details.slice(quantity[0].length).split(/[.!?;]/u, 1)[0];
            const competing = [...remainder.matchAll(otherObservationPlace)].some(match => foldPlace(match[1]) !== foldPlace(place));
            const predicted = /^\s+(?:forecasts?|estimates?|projections?|predictions?|projected|expected|in (?:a|the) (?:simulation|model))\b/iu.test(remainder);
            if (!competing && !predicted) {
                if (identity)
                    return { tier: locatedScope(place, place), located: true };
                if (city && isEditionTerritoryName(place, city) && scope(place) === 'local' && full === 'local')
                    return { tier: 'local', located: true };
                if (namedCountryJurisdiction(place, country) || domesticPlace?.(place))
                    return { tier: 'national', located: true };
            }
            return { tier: 'international', located: true };
        }
    }
    // The whole assertion must match a supported direct report, including any
    // continuation. A place mentioned in a second story, denial or ambiguous
    // inflection cannot be promoted. Reuse the exact territorial evidence owner.
    const hotelWording = raw.trim();
    if (!/[?？؟]/u.test(hotelWording) && !uncertainHotelFire.test(hotelWording)) {
        const first = hotelWording.split('.', 1)[0].trim();
        const remainder = hotelWording.slice(first.length);
        const direct = hotelFireReport.exec(first)?.groups?.place;
        const evacuation = hotelFireEvacuation.exec(first)?.groups?.place;
        const place = direct && hotelFireAftermath.test(remainder) ? direct :
            evacuation && hotelFireEvacuationAftermath.test(remainder) ? evacuation : undefined;
        if (place) {
            if (identity)
                return { tier: locatedScope(place, place), located: true };
            const tier = city && isEditionTerritoryName(place, city) && scope(place) === 'local' && full === 'local' ? 'local' :
                namedCountryJurisdiction(place, country) || domesticPlace?.(place) ? 'national' : 'international';
            return { tier, located: true };
        }
    }
    const exactSite = explicitFacilityIncident.exec(wording) ?? territorialWithdrawal.exec(wording);
    if (exactSite) {
        const place = exactSite[1], tail = wording.slice(exactSite[0].length), parent = placeQualifier(tail);
        // These patterns identify a site from the headline prefix. A directly
        // attached denial or simulation qualifier must not be discarded. Do not
        // globally ban negation in factual incident details (e.g. nobody injured).
        if (siteNonAssertionTail.test(tail))
            return { tier: 'international', located: true };
        if (identity) {
            const qualified = /^\s*[,(/]|^\s+(?:din|in|în)\s/iu.test(tail) ? strictLocationQualifiers(tail) : [];
            return { tier: qualified === null ? 'international' : locatedScope(place, place, qualified), located: true };
        }
        if (parent !== undefined && scope(parent) === 'international')
            return { tier: 'international', located: true };
        return { tier: locatedScope(place, place), located: true };
    }
    const phrases = [...wording.matchAll(locationPhrase)];
    const scopes = [];
    const attachedLocations = [];
    for (const phrase of phrases) {
        // Proximity is not administrative membership. An explicitly named parent
        // territory or a second location clause can still establish its own scope.
        if (/^(?:near|outside|l[âa]ng[ăa]|près de)\s/iu.test(phrase[0]) || identity && /^to\s/iu.test(phrase[0]))
            continue;
        const before = wording.slice(0, phrase.index).split(/[.!?;:|]/u).at(-1).trim();
        const preceding = before.split(/\s+/u).slice(-5).join(' ');
        const following = wording.slice(phrase.index + phrase[0].length).replace(/^[,\s]+/u, '');
        // Connect the place to the development in this clause, not an event
        // mentioned elsewhere in a headline about readers, onlookers or reactions.
        const explicitSite = /^(?:in|în)\s/iu.test(phrase[0]) && (transitLaunch.test(before) || excavationSite.test(before));
        const temperature = temperatureStatement.exec(before);
        if (temperature && !temperaturePrelude.test(before.slice(0, temperature.index))) {
            scopes.push('international');
            continue;
        }
        const direct = directReport.test(before) || temperature !== null;
        if (direct && (phrases.length !== 1 || before !== wording.slice(0, phrase.index).trim()
            || !/^(?:in|în|across)\s/iu.test(phrase[0]) || !/^(?:[.!](?:\s|$)|$)/u.test(wording.slice(phrase.index + phrase[0].length)))) {
            scopes.push('international');
            continue;
        }
        if (!explicitSite && !direct && !development.test(preceding) && !development.test(following.split(/\s+/u).slice(0, before ? 2 : 6).join(' ')))
            continue;
        const reference = phrase[0].replace(locationPrefix, '').replace(districtPrefix, '');
        if (!identity && direct && !(city && isEditionTerritoryName(reference, city)) && !namedCountryJurisdiction(reference, country) && !domesticPlace?.(reference)) {
            scopes.push('international');
            continue;
        }
        const after = wording.slice(phrase.index + phrase[0].length), parent = placeQualifier(after);
        const qualified = identity ? strictLocationQualifiers(after) : parent === undefined ? [] : [parent];
        if (qualified === null) {
            scopes.push('international');
            continue;
        }
        const cityPrefix = /^([^:|]{2,80}):\s*/u.exec(wording)?.[1];
        const parentScope = identity ? (qualified.length === 1 ? locatedScope(qualified[0], qualified[0]) : null) : parent === undefined ? null : scope(parent);
        const verifiedCity = parentScope === null ? cityPrefix !== undefined && (identity ? locatedScope(cityPrefix, cityPrefix) : scope(cityPrefix)) === 'local' : parentScope === 'local';
        const matched = locatedScope(phrase[0], reference, qualified);
        const sameDistrict = neighborhood !== undefined && city !== null && equivalentNeighborhood(reference, neighborhood) && validNewsNeighborhood(neighborhood, city);
        if (sameDistrict && (verifiedCity || !parent && localAnchor !== undefined && equivalentNeighborhood(localAnchor, reference)))
            scopes.push('neighborhood');
        else if (identity)
            scopes.push((districtPrefix.test(phrase[0].replace(locationPrefix, '')) || /^sector(?:ul|ului)?\s+[1-6]$/iu.test(reference)) && parentScope === 'local' ? 'local' : matched);
        else if (parentScope !== null)
            scopes.push(parentScope === 'international' ? 'international' : nearest([matched, parentScope]));
        else
            scopes.push(matched);
        if (scopes.at(-1) !== 'international' && /^(?:in|în|la|dans|à)\s/iu.test(phrase[0]))
            attachedLocations.push(phrase.index);
    }
    for (const incident of wording.matchAll(incidentLocation)) {
        const place = incident[1], after = wording.slice(incident.index + incident[0].length), parent = placeQualifier(after);
        const qualified = identity ? strictLocationQualifiers(after) : parent === undefined ? [] : [parent];
        scopes.push(qualified === null ? 'international' : identity ? locatedScope(place, place, qualified) : parent !== undefined && scope(parent) === 'international' ? 'international' : locatedScope(place, place));
    }
    const affected = [...wording.matchAll(affectedPlace)];
    const governing = [...wording.matchAll(governingPlace)];
    const civicJurisdictions = [...wording.matchAll(jurisdiction)];
    const subjects = [...affected, ...governing, ...civicJurisdictions];
    // An ordinary subject such as “Hospital reopens” is not a second place.
    // Preserve unresolved affected places and independently named geographic
    // governing subjects when a separate development supplies nearer scope.
    // Reuse existing place aliases; unmatched ordinary subjects are not places.
    let unresolvedAffected = false;
    for (const part of subjects) {
        const role = governing.includes(part) ? part[2] : undefined;
        const place = role !== undefined ? part[1].replace(/['’]s$/iu, '') : part[1];
        const after = wording.slice(part.index + part[0].length);
        if (role !== undefined && part.index === 0 && governingSimulationTail.test(after))
            return { tier: 'international', located: true };
        const parent = part[0].endsWith(part[1]) && /^\s*[,(]/u.test(after) ? placeQualifier(after) : undefined;
        const qualified = identity && part[0].endsWith(part[1]) && /^\s*[,(]/u.test(after) ? strictLocationQualifiers(after) : parent === undefined ? [] : [parent];
        const explicitCityCouncil = part.index === 0 && role?.toLowerCase() === 'city council';
        let subject = qualified === null ? 'international' : locatedScope(place, place, qualified, explicitCityCouncil);
        if (identity) {
            const terminal = /^[.!]?$/u.test(after.trim()) || parent !== undefined && /^[\s,(]/u.test(after);
            const incident = terminal && affected.includes(part)
                && /^(?:(?:the|un|o)\s+)?(?:floods?|storms?|earthquakes?|quakes?|wildfires?|fires?|tornadoes?|inunda[țt]ii|furtuni|cutremur(?:ul|e)?|incendii|incendiul)$/iu.test(wording.slice(0, part.index).trim());
            const civic = terminal && civicJurisdictions.includes(part) && part.index === 0;
            const council = role !== undefined && part.index === 0;
            const sovereign = governing.includes(part) && part.index === 0 && namedCountryJurisdiction(place, country);
            const explicit = incident || civic || council || sovereign;
            if (!explicit)
                subject = 'international';
            if (explicit && subject === 'international') {
                scopes.push('international');
                continue;
            }
            // An unverified proper governing subject cannot disappear just because
            // the browser was not sent its proof. Ordinary generic service subjects
            // are grammatical non-place roles, not a catalog absence assertion.
            if (governing.includes(part) && !explicit && !/^(?:the\s+)?(?:hospitals?|clinics?|schools?|universit(?:y|ies)|theatres?|theaters?|museums?|buildings?|centres?|centers?|stations?|offices?|facilit(?:y|ies)|campuses?|markets?|warehouses?|factor(?:y|ies)|church(?:es)?|stadiums?|librar(?:y|ies)|stores?|hotels?|spitalul|școala|clădirea|muzeul)$/iu.test(place)) {
                unresolvedAffected = true;
                continue;
            }
        }
        // Direct named geographic subjects previously bypassed the canonical city
        // resolver. Permit only a complete incident site, explicit civic service,
        // or a single unqualified municipal decision. A name of a person, company,
        // facility, audience, another clause or conflicting qualifier is not enough.
        if (!identity && subject === 'international' && domesticPlace && subjects.length === 1) {
            const terminal = /^[.!?]?$/u.test(after.trim());
            const incident = terminal && affected.includes(part)
                && /^(?:(?:the|un|o)\s+)?(?:floods?|storms?|earthquakes?|quakes?|wildfires?|fires?|tornadoes?|inunda[țt]ii|furtuni|cutremur(?:ul|e)?|incendii|incendiul)$/iu.test(wording.slice(0, part.index).trim());
            const civic = terminal && civicJurisdictions.includes(part) && part.index === 0;
            const council = explicitCityCouncil && phrases.length === 0;
            if ((incident || civic || council) && domesticPlace(place))
                subject = 'national';
        }
        const domesticParent = parent !== undefined && namedCountryJurisdiction(parent, country);
        const foreignParent = parent !== undefined && !domesticParent && isNamedCountryQualifier(parent);
        if (subject !== 'international')
            scopes.push(foreignParent ? 'international' : subject);
        else if (!identity && (domesticParent || foreignParent))
            scopes.push(domesticParent ? 'national' : 'international');
        // A named affected object with its own attached, admitted locative is not
        // independent geographic evidence. Known places and separate clauses remain conservative.
        else if (affected.includes(part)) {
            const end = part.index + part[0].length;
            const attached = attachedLocations.some(start => start >= end && /^\s+(?:(?:hospital|clinic|school|university|theatre|theater|museum|building|centre|center|station|office|facility|campus|market|warehouse|factory|church|stadium|library|store|hotel|spital|școală|clădire|muzeu)\s+){0,2}$/iu.test(wording.slice(end, start)));
            if (identity ? !attached || !/^(?:the\s+)?(?:national theatre|red cross|hospital|clinic|school|university|theatre|theater|museum)$/iu.test(place) : isKnownGeographicName(place) || !attached)
                unresolvedAffected = true;
        }
        else if (!identity && governing.includes(part) && isKnownGeographicName(place))
            unresolvedAffected = true;
    }
    if (unresolvedAffected && scopes.some(tier => tier !== 'international'))
        scopes.push('international');
    // Multiple independently located developments of different geographic scope
    // cannot establish a single local event from this original.
    return { tier: scopes.includes('international') ? 'international' : nearest(scopes), located: phrases.length > 0 || scopes.length > 0 };
}
function publishedTier(card, city, country, neighborhood, domesticPlace, identity) {
    const scope = (value) => {
        const place = eventPlaceMention(value, city, country);
        return place === 'city' ? 'local' : place === 'country' ? 'national' : 'international';
    };
    const evidence = (raw) => wordingTier(raw, card.publisher, scope, city, country, neighborhood, undefined, undefined, identity);
    const headline = wordingTier(card.title, card.publisher, scope, city, country, neighborhood, undefined, domesticPlace, identity);
    if (headline.located || !card.summary)
        return headline.tier;
    const excerpt = evidence(card.summary);
    if (excerpt.tier === 'international')
        return excerpt.tier;
    const context = contextForCard(card);
    const countryTag = context.basis === 'publisher-category' && context.countries.length === 1 && context.countries[0]?.code === country;
    if (excerpt.tier === 'neighborhood')
        return 'international';
    const tagged = validArticleSubject(card.articleSubject, card.sourceUrl) ? card.articleSubject.keywords.map(value => identity ? identityPlaceTier(identity, value, [], city, country).tier : scope(value)) : [];
    if (tagged.includes(excerpt.tier))
        return excerpt.tier;
    return countryTag ? 'national' : 'international';
}
// Reviewed feeds already bind each article to a set of literal territorial
// references. Require a factual service action in the SAME headline clause.
// These signal families are read in the original, independent of UI locale.
// A section, source country, excerpt or publication name cannot supply a site.
const civicAction = /\b(?:publica|anunta|modifica|suspenda|inchide|redeschide|deschide|deschiderea|inaugurarea|suplimenteaza|restrictioneaza|intrerupe|reia|ajunge|incepe|incep|modernizarea|supraimpozitat[ae]|impozitat[ae]|saboteze|sabotat|renoveaza|repara|rehabiliteaza|introduce|aproba|instaleaza|announc(?:es|ed)|suspend(?:s|ed)?|begins?|opens?|reopens?|closes?|opening|repairs?|launches|approves|restores|annonce|ferme|ouvre|rouvre|inaugure|anuncia|abre|cierra|suspende|inaugura|sospende|annuncia|apre|chiude|sperrt|offnet|schliesst|eroffnet)\b/u;
const civicSubject = /\b(?:cladiri\w*|imobil\w*|terenuri\w*|birou\w*|primari\w*|scoli\w*|scoala|spital\w*|podul|parc\w*|magazin\w*|hipermarket\w*|supermarket\w*|infrastructur\w*|consili\w*|transport\w*|trafic\w*|strada|linie|statie|sediu\w*|servici\w*|office|council|schools?|clinics?|hospitals?|museums?|shops?|stations?|bridges?|roads?|streets?|transport|services?|mairie|ecoles?|hopital|ayuntamiento|municipio|prefeitura|obras|lavori|stadtverwaltung|brucke)\b/u;
const serviceBulletin = /\b(?:avarii|lucrari|outages?|closures?|travaux|baustelle)\b/u;
const uncertainService = /[?？؟]|\b(?:nu|niciun\w*|fals\w*|infirm\w*|zvon\w*|simular\w*|exercitiu|ar putea|ar urma|ar fi|retras\w*|anulat\w*|posibil\w*|daca|ipote\w*|propun\w*|neaga|no|not|never|might|could|would|may|hypothetical|simulation|rumou?rs?|denies|fake|if|possibly|pas|pourrait|peut-etre|rumeur|podria|posible|nao|poderia|non|potrebbe|nicht|kein\w*|konnte|vielleicht)\b/u;
const indirectService = /\b(?:turist\w*|vizitator\w*|sportiv\w*|proprietari\w*|delegati\w*|rezident\w*|pacient\w*|compani\w* din|originar\w*|plecat\w*|tourists?|visitors?|players?|officials?|from|touristes?|visiteurs?|turistas?|touristen|turisti|compar\w*|spre deosebire|fata de|versus|unlike|contrairement|a diferencia|im vergleich|langa|aproape de|in apropierea|in strainatate|peste hotare|abroad|overseas|near|outside|pres de|cerca de|vicino a|nahe)\b/u;
const localLocator = /(?<![\p{L}\p{N}])(?:[Ii]n|[Îî]n|[Dd]in|[Ll]a|[Ss]pre|[Aa]t|[Tt]o|[Aa]cross|[Dd]ans|[Àà]|[Ee]n|[Ee]m|[Bb]ei|[Aa]us)\s+(?:(?:ora[șşs]ul|municipiul|satul|localitatea|jude[țţt]ul|city of|town of|ville de)\s+)?([\p{Lu}][\p{L}\p{M}'’-]*(?:\s+(?:[\p{Lu}][\p{L}\p{M}'’-]*|\d+)){0,3})/gu;
const serviceTerritory = /(?<![\p{L}\p{N}])([\p{Lu}][\p{L}\p{M}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}'’-]*){0,2})\s+(?:offices?|hospitals?|schools?|clinics?|museums?|shops?|stations?|bridges?|council)\b/gu;
// Civic plans can concern a geographically definite public asset or
// beneficiary group without becoming a confirmed outcome. Bind the same
// territorial subject to a municipal actor or budget in the retained excerpt.
const civicLocalTerritory = String.raw `(?:Sector(?:ul|ului)?\s+[1-6]|${properPlace})`;
const civicAffectedSubject = new RegExp(String.raw `\b(?<subject>(?:(?:clubul|centrul|biblioteca|muzeul|teatrul|[șşs]coala)\s+[\p{L}\p{M}'’-]{2,45}(?:\s+[\p{L}\p{M}'’-]{2,30}){0,3}|(?:dou[ăa]|trei|patru|cinci|\d{1,3})\s+(?:biserici|[șşs]coli|biblioteci|centre|cl[ăa]diri publice)|(?:sportivii|elevii) de performan[țţt][ăa]|elevii olimpici))\s+din\s+(?<place>${civicLocalTerritory})(?=$|[,.;]|\s+(?:ar|va|vor|a|au|este|sunt|se|pot|urmeaz[ăa]))`, 'iu');
const civicMunicipalActor = new RegExp(String.raw `\bprim[ăa]ria din (?<place>${civicLocalTerritory})(?=\s+(?:ar|va|a|se|urmeaz[ăa])|[,.;]|$)`, 'iu');
const civicPublicDecision = /\b(?:primaria|consiliul local|bugetul local|consilierilor locali)\b/u;
const civicFundingOrWorks = /\b(?:finant\w*|buget\w*|supliment\w*|consolid\w*|restaur\w*|renov\w*|reabilit\w*|recompens\w*|aloc\w*|bani mai multi)\b/u;
const infrastructureSubject = /\bsistemul de (?:taxare|acces) din \d{1,3} sta[țţt]ii de metrou\b/iu;
const signedInfrastructureContract = new RegExp(String.raw `(?<operator>${properPlace}) a semnat (?:un |contractul|contracte)`, 'u');
const transportInsolvency = /^Insolven[țţt]a (?<operator>[A-Z]{2,12})\b/u;
const transportOperator = new RegExp(String.raw `Societ[ăa][țţt]ii de Transport (?<place>${properPlace}) \((?<operator>[A-Z]{2,12})(?: SA)?\)`, 'u');
const localCourt = new RegExp(String.raw `\bpe rolul Tribunalului (?<place>${properPlace})(?=[,.;]|$)`, 'u');
function localCivicTerritory(title, summary) {
    if (!summary)
        return undefined;
    const words = title + ' ' + summary, text = foldPlace(words);
    if (/[?？؟]|\b(?:nu|niciun\w*|infirm\w*|neag\w*|retras\w*|anulat\w*|fals\w*|simular\w*|incendi\w*|cutremur\w*|accident\w*|exploz\w*|jaf\w*)\b/u.test(text))
        return undefined;
    const exclusive = (territory) => [...words.matchAll(localLocator)].every(match => equivalentNeighborhood(territory, match[1]));
    const first = civicAffectedSubject.exec(title)?.groups, second = civicAffectedSubject.exec(summary)?.groups, actor = civicMunicipalActor.exec(summary)?.groups;
    if (first?.place && first.subject && civicPublicDecision.test(foldPlace(summary)) && civicFundingOrWorks.test(foldPlace(title)) && civicFundingOrWorks.test(foldPlace(summary)) && exclusive(first.place)) {
        const same = second?.place && second.subject && equivalentNeighborhood(first.place, second.place) && foldPlace(first.subject) === foldPlace(second.subject);
        const actorConfirms = actor?.place && equivalentNeighborhood(first.place, actor.place) && foldPlace(summary).includes(foldPlace(first.subject));
        if (same || actorConfirms)
            return first.place;
    }
    const service = infrastructureSubject.exec(title)?.[0], confirmation = infrastructureSubject.exec(summary)?.[0];
    const operator = signedInfrastructureContract.exec(title)?.groups?.operator, confirmed = signedInfrastructureContract.exec(summary)?.groups?.operator;
    if (service && confirmation && foldPlace(service) === foldPlace(confirmation) && operator && confirmed === operator && exclusive(operator))
        return operator;
    const legal = transportInsolvency.exec(title)?.groups, expanded = transportOperator.exec(summary)?.groups, court = localCourt.exec(summary)?.groups;
    if (legal?.operator && expanded?.operator === legal.operator && expanded.place && court?.place && foldPlace(expanded.place) === foldPlace(court.place) && /\bcontesta[țţt]ii\b/iu.test(title) && /\bcontesta[țţt]ii\b/iu.test(summary) && exclusive(expanded.place))
        return expanded.place;
    return undefined;
}
// For a local public-expenditure report, a named facility is not itself a
// city. Bind it instead to the same event, organizer and budget territory in
// the publisher's retained original. Do not infer the site from the feed.
const civicEventName = String.raw `(?:festivalul|concertul|concursul|turneul|spectacolul|târgul|targul|expoziția|expozitia)\s+[\p{L}\p{M}\p{N} '’\-]{2,70}?`;
const civicVenue = String.raw `(?:hala|sala|arena|centrul|pavilionul|stadionul|teatrul|muzeul|parcul)\s+(?<venueName>[\p{L}\p{M}\p{N}'’-]+(?:\s+[\p{L}\p{M}\p{N}'’-]+){0,2})`;
const fundedEventHeadline = new RegExp(String.raw `^(?:(?:aproape|peste|circa)\s+)?\d{1,3}(?:[.,]\d{1,3}){0,3}\s+(?:de\s+)?(?:euro|lei|dolari)\s+pentru\s+(?<event>${civicEventName})\s+(?:de\s+la|la)\s+(?<venue>${civicVenue})\.\s+(?:banii|fondurile)\s+(?:ajung\s+la\s+(?:o firm[ăa]|o companie|un prestator)\s+abonat[ăa]?\s+la\s+bugetul|provin\s+din\s+bugetul|sunt\s+alocate\s+din\s+bugetul)\s+(?:(?:local\s+al|din)\s+)?(?<territory>[^,.!?;|]{2,80})(?:,\s*(?<recipient>care\s+[^.!?;|]{1,100}))?[.!]?$`, 'iu');
const civicOrganizer = /^prim[ăa]ria(?:\s+condus[ăa]\s+de\s+[^,.!?;|]{2,60})?\s+organizeaz[ăa]\s+(?:un\s+(?:nou\s+)?eveniment|un\s+festival|un\s+concert|o\s+(?:nou[ăa]\s+)?competi[țt]ie)\s+(?:dedicat[ăa]?|pentru)\s+[^,.!?;|]{2,60}\s+din\s+([^,.!?;|]{2,80})$/iu;
const eventAtVenue = new RegExp(String.raw `^(?<event>${civicEventName})\s+(?:are loc|se desf[ăa][șs]oar[ăa]|se [țt]ine)\s+(?:(?:ast[ăa]zi|m[âa]ine|[îi]n aceast[ăa] (?:sear[ăa]|diminea[țt][ăa]))(?:,\s*\d{1,2}\s+\p{L}{3,12},)?\s+)?la\s+(?<venue>${civicVenue})$`, 'iu');
function municipalEventBudget(title, summary, names, identity) {
    const match = fundedEventHeadline.exec(title)?.groups;
    if (!match)
        return 'unknown';
    const { event, venue, venueName, territory, recipient } = match;
    if (!event || !venue || !venueName || !territory || !summary)
        return 'reject';
    const site = foldPlace(venue), budget = foldPlace(territory);
    const sameTerritory = (name) => equivalentNeighborhood(name, budget);
    if (!names.some(sameTerritory) || isKnownGeographicName(venue) || isKnownGeographicName(venueName) || identity(venue, []).known || identity(venueName, []).known)
        return 'reject';
    const wording = title + ' ' + summary, folded = foldPlace(wording);
    if (uncertainService.test(folded) || indirectService.test(folded) || commentary.test(wording) || aside.test(wording))
        return 'reject';
    if (recipient && (development.test(recipient) || civicAction.test(foldPlace(recipient))))
        return 'reject';
    const clauses = summary.split(/[.!;|]+/u).map(clause => clause.trim()).filter(Boolean);
    const organizer = clauses[0] ? civicOrganizer.exec(clauses[0])?.[1] : undefined;
    const located = clauses[1] ? eventAtVenue.exec(clauses[1])?.groups : undefined;
    if (!organizer || !sameTerritory(organizer) || !located?.event || !located.venue || foldPlace(located.event) !== foldPlace(event) || foldPlace(located.venue) !== site)
        return 'reject';
    // A programme description concerns the same event; a second development or
    // an unrelated extra sentence is not part of this proof.
    if (clauses.length > 3 || clauses[2] && !/^programul include\s+/iu.test(clauses[2]))
        return 'reject';
    for (const locator of wording.matchAll(localLocator)) {
        const place = foldPlace(locator[1]);
        if (place !== site && !sameTerritory(place))
            return 'reject';
    }
    for (const extra of wording.matchAll(/(?:\s+(?:și|si|and|et|und|y|e)\s+|,\s*|\s*\()([\p{Lu}][\p{L}\p{M}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}'’-]*){0,2})/gu)) {
        if (!sameTerritory(extra[1]) && (isKnownGeographicName(extra[1]) || identity(extra[1], []).known))
            return 'reject';
    }
    return 'supported';
}
// Japanese municipal titles are often uninterrupted text. Require the exact
// catalog-verified municipality as the grammatical owner of a facility,
// ward office, staff negotiation or ceremony, and a complete announcement.
// The registered literal does not by itself prove a territorial development.
const nativeMunicipalFacility = /^立(?<name>[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー・]{0,30}(?:ミュージアム|博物館|美術館|図書館|体育館|公園|学校|文化会館))(?:(?:「(?<label>[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー・]{1,40})」))?が(?:\d{1,2}月\d{1,2}日(?:から|に))?(?:再オープン|開館|再開館|閉館|休館|再開)します$/u;
// Negotiation or receipt of a request from a municipal staff body concerns
// its administrative jurisdiction. The complete topic must be staffing,
// departmental operations, working conditions or occupational safety, not a
// union's location as an observer of an unrelated event.
const municipalStaffTopic = String.raw `(?:令和\d{1,2}年度(?:の)?)?(?:適正な)?(?:要員配置|要員確保|業務執行体制)(?:に関する申入れ)?(?:にかかる|にかかわる|に関わる)(?:職員の)?勤務労働条件(?:の確保)?(?:及び労働安全衛生・職場環境改善)?(?:等)?(?:に関する申入れ)?`;
const nativeMunicipalLabor = new RegExp(String.raw `^職員労働組合(?<name>[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー・]{1,30})支部(?:と${municipalStaffTopic}について交渉を行います|から${municipalStaffTopic}について申入れを受けます)$`, 'u');
const nativeMunicipalTeachers = /^(?<name>教職員組合(?:協議会)?)と(?:教育職員|教職員)の(?:人事給与制度|給与制度|人事制度|勤務労働条件)について交渉を行います$/u;
// The municipality's own advisory/decision-making board can report an
// answer or convene an official meeting. No physical meeting venue is
// inferred; the local tier is the verified administrative jurisdiction.
const nativeMunicipalBoard = /^(?<name>[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{1,30})(?:審議会|委員会|協議会)(?<action>の答申について|を開催します)$/u;
const nativeMunicipalTelephone = /^(?<name>[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー・]{1,15})区役所における電話不通(?:の一時的な復旧)?について(?:（第\d{1,2}報）)?$/u;
const nativeMunicipalCeremony = /^「(?:令和\d{1,2}年)?(?<place>[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{2,20}市)消防出初式」の詳細が決定しました$/u;
function nativeMunicipalAnnouncement(title, anchor, cityId, country, identity) {
    const ordinal = /^第[1-9]\d{0,3}回/u.exec(title)?.[0];
    const owned = ordinal === undefined ? title : title.slice(ordinal.length);
    const subject = owned.startsWith(anchor) ? owned.slice(anchor.length) : undefined;
    const board = subject === undefined ? undefined : nativeMunicipalBoard.exec(subject)?.groups;
    const found = ordinal !== undefined ? (board?.action === 'を開催します' ? board : undefined)
        : subject === undefined ? undefined : nativeMunicipalFacility.exec(subject)?.groups ?? nativeMunicipalLabor.exec(subject)?.groups
            ?? nativeMunicipalTeachers.exec(subject)?.groups ?? nativeMunicipalTelephone.exec(subject)?.groups ?? board;
    if (!found && nativeMunicipalCeremony.exec(title)?.groups?.place !== anchor)
        return false;
    const municipality = identity(anchor, []).resolved;
    if (municipality?.cityId !== cityId || municipality.countryCode !== country)
        return false;
    // A facility or personnel label with a competing named geographic prefix
    // cannot turn municipal ownership into an assumed physical location.
    for (const name of [found?.name, found?.label])
        if (name) {
            if (/(?:海外|国外|市外|府外|県外|他都市|他市)/u.test(name))
                return false;
            const characters = [...name];
            for (let n = 2; n <= Math.min(10, characters.length); n++) {
                const prefix = characters.slice(0, n).join(''), national = eventCountryCode(prefix);
                if (national !== null && national !== country)
                    return false;
                const place = identity(prefix, []);
                if (place.known && (place.resolved?.cityId !== cityId || place.resolved.countryCode !== country))
                    return false;
            }
        }
    return true;
}
function localDevelopment(title, names, identity, country, summary) {
    const budget = municipalEventBudget(title, summary, names, identity);
    if (budget !== 'unknown')
        return budget;
    const text = foldPlace(title);
    if (uncertainService.test(text) || indirectService.test(text) || commentary.test(title) || aside.test(title))
        return 'reject';
    const contains = (s, name) => (' ' + s.replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ').includes(' ' + name + ' ');
    const districtNames = names.filter(name => /^sector(?:ul|ului)?\s*[1-6]$/u.test(name));
    if (districtNames.some(name => !equivalentNeighborhood(name, districtNames[0])))
        return 'reject';
    // Explicit alternative sites outrank the publisher area. A named facility
    // is not a second municipality. Do not truncate a qualified city to a prefix.
    for (const match of title.matchAll(localLocator)) {
        const operand = foldPlace(match[1]);
        if (!names.includes(operand) && !/(?:^| )(?:mall|center|centre|park|plaza|arena)$/u.test(operand))
            return 'reject';
    }
    for (const match of title.matchAll(/(?:\s+(?:și|si|and|et|und|y|e)\s+|,\s*|\s*\()([\p{Lu}][\p{L}\p{M}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}'’-]*){0,2})/gu)) {
        const extra = match[1];
        if (!names.includes(foldPlace(extra)) && (isKnownGeographicName(extra) || identity(extra, []).known))
            return 'reject';
    }
    // A foreign office can be named before the facility rather than after a
    // preposition. An explicitly marked area may also be a neighborhood sharing
    // an alias with a distant city. Resolve its domestic parent independently.
    for (const match of title.matchAll(serviceTerritory)) {
        const place = match[1];
        if (!names.includes(foldPlace(place)) && (isKnownGeographicName(place) || identity(place, []).known))
            return 'reject';
    }
    for (const match of title.matchAll(/\b(?:zona|district|quartier)\s+([\p{Lu}][\p{L}\p{M}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}'’-]*){0,2})/gu)) {
        const area = match[1];
        if (!names.includes(foldPlace(area)) && (!districtNames.length || isKnownGeographicName(area) || identity(area, []).resolved?.countryCode === country))
            return 'reject';
    }
    let supported = false;
    for (const clause of text.split(/[.!;|]/u)) {
        const attached = names.filter(name => contains(clause, name));
        const operator = attached.some(name => /^(?:metrorex|termoenergetica|pmb)$/u.test(name));
        const service = serviceBulletin.test(clause) || operator && /\bprogram(?:ul)?\b/u.test(clause)
            || civicAction.test(clause) && (civicSubject.test(clause) || operator);
        if (!attached.length && (service || development.test(clause)))
            return 'reject';
        if (service && attached.length)
            supported = true;
    }
    return supported ? 'supported' : 'unknown';
}
/** Event scope relative to this edition. The international package also retains
 * originals with no positive evidence for either nearer scope. The reader's IP
 * supplies only the comparison area, never street or neighborhood evidence. */
export function newsSourceEventTier(source, city, countryCode, neighborhood, domesticPlace, identity) {
    if (city && countryCode !== null && city.countryCode !== countryCode)
        return 'international';
    const country = city?.countryCode ?? countryCode;
    if (!country)
        return 'international';
    if (source.kind === 'local') {
        const article = source.card.news, feed = article && newsFeed(article.sourceId);
        if (!article || article.geographyBasis !== 'article-place-reference' || !article.geoAnchors.length
            || feed?.cityId !== article.cityId || feed.countryCode !== country)
            return 'international';
        const cityTier = article.cityId === city?.id ? 'local' : 'national';
        const anchorSet = new Set(article.geoAnchors.map(foldPlace));
        // These are the reviewed local feed's own explicitly named infrastructure
        // and urban-area references, not city aliases or the reader's edition.
        const reviewedLocalAnchor = (value) => article.cityId === '683506' && /^(?:sector(?:ul|ului)?\s*[1-6]|metrorex|termoenergetica|pmb|drumul taberei|vatra noua|colosseum mall|pajura|parcul pantelimon|aleea privighetorilor|calea victoriei|piata universitatii)$/u.test(value);
        const anchorScope = (wording) => {
            const name = foldPlace(wording);
            return anchorSet.has(name) && reviewedLocalAnchor(name) ? cityTier : 'international';
        };
        const scope = (wording) => {
            const place = eventPlaceMention(wording, city, country);
            if (place === 'city')
                return 'local';
            if (place === 'country')
                return 'national';
            const text = ' ' + foldPlace(wording).replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
            return [...anchorSet].some(name => text.includes(' ' + name + ' ')) ? cityTier : 'international';
        };
        const anchor = neighborhood && article.geoAnchors.find(name => equivalentNeighborhood(name, neighborhood));
        const original = publisherlessWording(article.title, article.publisher);
        if (identity) {
            const authority = article.cityId === '683506' && anchorSet.has('pmb') ? { cityId: article.cityId, countryCode: feed.countryCode } : undefined;
            const municipal = municipalDigitalTier(original, identity, city, country, authority);
            if (municipal !== undefined)
                return municipal;
        }
        if (identity && feed.language === 'ja' && feed.geography.kind === 'literal-title-anchor' && article.geoAnchors.length === 1
            && article.geoAnchors[0] === feed.geography.anchor && nativeMunicipalAnnouncement(original, feed.geography.anchor, article.cityId, country, identity))
            return cityTier;
        if (identity) {
            const territory = localCivicTerritory(original, article.summary);
            if (territory !== undefined) {
                const name = foldPlace(territory), bound = [...anchorSet].find(value => equivalentNeighborhood(value, name));
                if (bound === undefined)
                    return 'international';
                if (!reviewedLocalAnchor(bound)) {
                    const place = identity(territory, []).resolved;
                    if (place?.cityId !== article.cityId || place.countryCode !== country)
                        return 'international';
                }
                return cityTier === 'local' && city && neighborhood && validNewsNeighborhood(neighborhood, city) && reviewedLocalAnchor(bound) && equivalentNeighborhood(bound, neighborhood) ? 'neighborhood' : cityTier;
            }
        }
        const titleWords = ' ' + foldPlace(original).replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
        const matching = [...anchorSet].filter(name => titleWords.includes(' ' + name + ' '));
        if (identity && matching.length) {
            const evidence = localDevelopment(original, matching, identity, country, article.summary);
            if (evidence === 'reject')
                return 'international';
            if (evidence === 'supported') {
                for (const name of matching) {
                    if (reviewedLocalAnchor(name))
                        continue;
                    // Bind each city operand to the actual catalog entry, never to the feed
                    // alone. The browser has to revalidate the very same membership proof.
                    const place = identity(name, []).resolved;
                    if (place?.cityId !== article.cityId || place.countryCode !== country)
                        return 'international';
                }
                const selected = cityTier === 'local' && city && neighborhood && validNewsNeighborhood(neighborhood, city)
                    && matching.some(name => reviewedLocalAnchor(name) && equivalentNeighborhood(name, neighborhood));
                return selected ? 'neighborhood' : cityTier;
            }
        }
        const headline = wordingTier(article.title, article.publisher, scope, city, country, neighborhood, anchor, domesticPlace, identity, anchorScope);
        if (headline.located)
            return headline.tier;
        if (identity)
            return 'international';
        const wording = ' ' + foldPlace(geographicWording(article.title, article.publisher)).replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
        return matching.some(name => wording.includes(' ' + name + ' ')) ? cityTier : 'international';
    }
    return publishedTier(source.card, city, country, neighborhood, domesticPlace, identity);
}
/** One event takes the nearest tier supported by any of its admitted originals. */
export function newsEventTier(sources, city, countryCode, neighborhood) {
    return nearest(sources.map(source => newsSourceEventTier(source, city, countryCode, neighborhood)));
}
const revisionOf = (source) => source.kind === 'global' ? source.card.contentHash : source.card.news?.documentHash;
const MAX_EVENT_CITY_PROOFS = 8;
export function validCatalogCity(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
        return false;
    const row = value;
    if (Object.keys(row).length !== 4 || row.version !== 'event-city-identity-1' || typeof row.sourceId !== 'string' || row.sourceId.length < 1 || row.sourceId.length > 300
        || typeof row.revision !== 'string' || !/^[a-f0-9]{64}$/u.test(row.revision) || !Array.isArray(row.places) || row.places.length < 1 || row.places.length > MAX_EVENT_CITY_PROOFS)
        return false;
    const labels = new Set();
    for (const proof of row.places) {
        if (!validEventCityProof(proof) || labels.has(proof.label))
            return false;
        labels.add(proof.label);
    }
    return true;
}
export function resolveSourceGeography(source, city, country, neighborhood, lookup) {
    if (country === null)
        return { tier: 'international', witness: null };
    const proofs = new Map();
    let overflow = false;
    const identity = (name, qualifiers) => {
        const label = foldEventPlace(name);
        if (!proofs.has(label)) {
            const proof = lookup(name);
            proofs.set(label, proof);
            if ([...proofs.values()].filter(Boolean).length > MAX_EVENT_CITY_PROOFS)
                overflow = true;
        }
        const proof = proofs.get(label) ?? null;
        return { known: proof !== null, resolved: proof ? resolveEventCityProof(proof, name, qualifiers) : null };
    };
    const tier = newsSourceEventTier(source, city, country, neighborhood, undefined, identity), revision = revisionOf(source);
    if (tier === 'international' || overflow)
        return { tier: 'international', witness: null };
    const places = [...proofs.values()].filter((proof) => proof !== null);
    if (!places.length)
        return { tier, witness: null };
    if (!revision || !/^[a-f0-9]{64}$/u.test(revision))
        return { tier: 'international', witness: null };
    const witness = { version: 'event-city-identity-1', sourceId: source.card.id, revision, places };
    return { tier, witness };
}
/** Compatibility name for callers needing a source-bound catalog witness;
 * active edition code calls resolveSourceGeography for every original. */
export function resolveCatalogCity(source, city, country, neighborhood, lookup) {
    return resolveSourceGeography(source, city, country, neighborhood, lookup).witness;
}
export function pageItemEventTier(item, city, country, neighborhood) {
    const sources = [item, ...(item.story?.related ?? [])], witness = item.catalogCity;
    if (witness !== undefined && (!country || !validCatalogCity(witness)))
        return null;
    const bound = witness === undefined ? undefined : sources.find(source => source.card.id === witness.sourceId && revisionOf(source) === witness.revision);
    if (witness !== undefined && !bound)
        return null;
    const proofs = new Map(witness?.places.map(proof => [proof.label, proof]) ?? []), used = new Set();
    let boundTier;
    const tiers = sources.map(source => {
        const result = resolveSourceGeography(source, city, country, neighborhood, name => {
            if (source !== bound)
                return null;
            const label = foldEventPlace(name), proof = proofs.get(label) ?? null;
            if (proof)
                used.add(label);
            return proof;
        });
        if (source === bound)
            boundTier = result.tier;
        return result.tier;
    });
    const tier = nearest(tiers);
    if (witness !== undefined && (used.size !== proofs.size || boundTier === 'international' || boundTier !== tier))
        return null;
    return tier;
}
