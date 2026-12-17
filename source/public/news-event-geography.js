import { eventPlaceMention, exactNativeEventPlace, isEditionTerritoryName, namedCountryJurisdiction, isNamedCountryQualifier, isKnownGeographicName } from './explore-geography.js';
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
    const ending = /\s+[|｜–—-]\s+([^|｜–—]+)$/u.exec(value);
    if (ending) {
        const tail = ending[1].trim().toLowerCase();
        if (agencies.has(tail) || tail === publisher.trim().toLowerCase())
            value = value.slice(0, ending.index);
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
const properPlace = String.raw `[\p{Lu}][\p{L}\p{M}'’-]*(?:\s+(?:[Oo]f\s+)?[\p{Lu}][\p{L}\p{M}'’-]*){0,3}`;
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
// A directly affected place (“floods hit Bucharest”) or a governing subject
// (“Romania adopts …”, “Bucharest City Council approves …”) is also eligible.
const affectedPlace = new RegExp(String.raw `(?:^|[^\p{L}])(?:hit|hits|strikes|struck|damages|affects|inundates|floods|evacuates|a lovit|a afectat|a inundat)\s+(${properPlace})`, 'gu');
const governingPlace = new RegExp(String.raw `(?:^|[^\p{L}])(${properPlace})(?:['’]s)?(?:\s+(?:city council|government|parliament|council|voters))?\s+(?:approves?|adopts?|opens?|reopens?|closes?|launches|bans|votes|introduces|restricts|aprob[ăa]|adopt[ăa]|deschide|inaugureaz[ăa]|restric[țt]ioneaz[ăa])(?=$|[^\p{L}])`, 'gu');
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
    /^(?<place>[\p{Script=Hangul}]{2,40})에서\s*(?:화재|지진|홍수|정전|교통사고)(?:가|이)?\s*(?:발생(?:했다|해)?|일어났다)?[.!?]?$/u,
    /^(?:اندلاع\s+حريق|وقوع\s+(?:زلزال|حادث(?:\s+مروري)?)|انقطاع\s+الكهرباء|حدوث\s+فيضانات|حريق)\s+في\s+(?<place>[\p{Script=Arabic}\p{M}][\p{Script=Arabic}\p{M} ]{1,79})[.!؟،]?$/u,
]);
// The direct-incident patterns deliberately cover a small grammar. An
// explicit question/denial of the same kinds of incidents may fall outside
// that grammar, but must never become affirmative evidence through a tagged
// excerpt. Inspect the incident-bearing clause; a separate question about
// the consequences of an asserted event is not itself a denial.
const nativeIncidentLexeme = /(?:火災|火灾|地震|洪水|停電|停电|交通事故|화재|지진|홍수|정전|교통사고|حريق|زلزال|حادث|انقطاع\s+الكهرباء|فيضانات)/u;
const nativeIncidentNonAssertions = Object.freeze([
    /[?？؟]/u,
    /(?:(?:発生(?:した|しました)?|起き(?:た|ました|る))か(?:もしれない|(?=$|[\s、，,）)]))|発生(?:していない|しなかった|せず)|起き(?:ていない|なかった))/u,
    /(?:(?:没(?:有)?|沒有|并未|並未|尚未|未|是否|会不会|會不會)(?:发生|發生)|[吗嗎](?=$|[\s、，,）)]))/u,
    /(?:발생(?:했나(?:요)?|했습니까|하지\s+않)|일어나지\s+않)/u,
    /(?<![\p{Script=Arabic}\p{M}])(?:هل\s+|لم\s+(?:يندلع|يحدث|يقع|تقع)\s+|لا\s+(?:يوجد\s+)?حريق(?![\p{Script=Arabic}\p{M}]))/u,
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
const completeCountryIncident = /^(?:(?:fire|fires|flood|floods|earthquake|earthquakes|quake|quakes|storm|storms)\s+(?:in|across)|(?:floods?|storms?|earthquakes?|fires?)\s+(?:hit|strike|struck)|(?:incendiu|incendii|inunda[țt]ii|cutremur|cutremure)\s+în|(?:incendios?|inundaci[oó]n(?:es)?|terremotos?)\s+en|(?:incendi(?:o)?|alluvion[ei]|terremot[oi])\s+(?:a|in)|(?:incendies?|inondations?|[sS][eé]ismes?)\s+(?:à|en|au|aux)|(?:Brand|Brände|Erdbeben|Überschwemmung(?:en)?)\s+in)\s+(?<place>[^\u0000-\u001f?？؟]{2,100}?)[.!]?$/iu;
const locationPrefix = /^(?:in|near|outside|across|throughout|to|în|la|lângă|langa|près de|dans|à)\s+/iu;
const districtPrefix = /^(?:(?:cartierul|cartier|zona|district|neighborhood|neighbourhood|quartier)\s+)/u;
function wordingTier(raw, publisher, scope, city, country, neighborhood, localAnchor, domesticPlace) {
    const wording = geographicWording(raw, publisher);
    // Keep the surrounding original for homonym guards such as “Paris, Texas”.
    const full = scope(wording);
    const locatedScope = (fragment, place) => {
        const matched = scope(fragment);
        if (matched === 'international' || full === 'international')
            return place && domesticPlace?.(place) ? 'national' : 'international';
        return matched === 'local' && full === 'local' ? 'local' : 'national';
    };
    if (commentary.test(wording))
        return { tier: 'international', located: true };
    if (hasNativeIncidentNonAssertion(publisherlessWording(raw, publisher)))
        return { tier: 'international', located: true };
    const nativePlace = nativeIncidentPlace(wording);
    if (nativePlace !== null) {
        // The narrow native grammar means a complete original assertion, not a
        // partial sentence manufactured by removing an attribution or comparison.
        // An exact publisher byline may be removed; other qualifiers may not.
        if (!nativePlace.asserted || publisherlessWording(raw, publisher) !== wording)
            return { tier: 'international', located: true };
        const verified = exactNativeEventPlace(nativePlace.place, city, country);
        return { tier: verified === 'city' ? 'local' : verified === 'country' ? 'national' : 'international', located: true };
    }
    const countryPlace = completeCountryIncident.exec(wording)?.groups?.place;
    if (countryPlace && namedCountryJurisdiction(countryPlace, country)) {
        // Preserve the established nearer tier in a city sharing the name of its
        // country. Exact country evidence is not otherwise evidence for that city.
        return { tier: full === 'local' && scope(countryPlace) === 'local' ? 'local' : 'national', located: true };
    }
    const court = courtJurisdiction(wording);
    if (court)
        return { tier: namedCountryJurisdiction(court, country) ? 'national' : 'international', located: true };
    const legislature = legislativeJurisdiction(wording);
    if (legislature && namedCountryJurisdiction(legislature, country))
        return { tier: 'national', located: true };
    if (legislature && isNamedCountryQualifier(legislature))
        return { tier: 'international', located: true };
    const meeting = directMeetingSite(wording);
    if (meeting) {
        const { place, parent } = meeting;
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
            const tier = city && isEditionTerritoryName(place, city) && scope(place) === 'local' && full === 'local' ? 'local' :
                namedCountryJurisdiction(place, country) || domesticPlace?.(place) ? 'national' : 'international';
            return { tier, located: true };
        }
    }
    const exactSite = explicitFacilityIncident.exec(wording) ?? territorialWithdrawal.exec(wording);
    if (exactSite) {
        const place = exactSite[1], parent = placeQualifier(wording.slice(exactSite[0].length));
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
        if (/^(?:near|outside|l[âa]ng[ăa]|près de)\s/iu.test(phrase[0]))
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
        if (direct && !(city && isEditionTerritoryName(reference, city)) && !namedCountryJurisdiction(reference, country) && !domesticPlace?.(reference)) {
            scopes.push('international');
            continue;
        }
        const after = wording.slice(phrase.index + phrase[0].length), parent = placeQualifier(after);
        const cityPrefix = /^([^:|]{2,80}):\s*/u.exec(wording)?.[1];
        const parentScope = parent === undefined ? null : scope(parent);
        const verifiedCity = parentScope === null ? cityPrefix !== undefined && scope(cityPrefix) === 'local' : parentScope === 'local';
        const matched = locatedScope(phrase[0], reference);
        const sameDistrict = neighborhood !== undefined && city !== null && equivalentNeighborhood(reference, neighborhood) && validNewsNeighborhood(neighborhood, city);
        if (sameDistrict && (verifiedCity || !parent && localAnchor !== undefined && equivalentNeighborhood(localAnchor, reference)))
            scopes.push('neighborhood');
        else if (parentScope !== null)
            scopes.push(parentScope === 'international' ? 'international' : nearest([matched, parentScope]));
        else
            scopes.push(matched);
        if (scopes.at(-1) !== 'international' && /^(?:in|în|la|dans|à)\s/iu.test(phrase[0]))
            attachedLocations.push(phrase.index);
    }
    for (const incident of wording.matchAll(incidentLocation)) {
        const place = incident[1], after = wording.slice(incident.index + incident[0].length), parent = placeQualifier(after);
        scopes.push(parent !== undefined && scope(parent) === 'international' ? 'international' : locatedScope(place, place));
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
        const place = part[1];
        let subject = locatedScope(place);
        const after = wording.slice(part.index + part[0].length);
        // Direct named geographic subjects previously bypassed the canonical city
        // resolver. Permit only a complete incident site, explicit civic service,
        // or a single unqualified municipal decision. A name of a person, company,
        // facility, audience, another clause or conflicting qualifier is not enough.
        if (subject === 'international' && domesticPlace && subjects.length === 1) {
            const terminal = /^[.!?]?$/u.test(after.trim());
            const incident = terminal && affected.includes(part)
                && /^(?:(?:the|un|o)\s+)?(?:floods?|storms?|earthquakes?|quakes?|wildfires?|fires?|tornadoes?|inunda[țt]ii|furtuni|cutremur(?:ul|e)?|incendii|incendiul)$/iu.test(wording.slice(0, part.index).trim());
            const civic = terminal && civicJurisdictions.includes(part) && part.index === 0;
            const council = governing.includes(part) && part.index === 0 && phrases.length === 0
                && /^\s+city council\s+/iu.test(part[0].slice(place.length));
            if ((incident || civic || council) && domesticPlace(place))
                subject = 'national';
        }
        const parent = part[0].endsWith(part[1]) && /^\s*[,(]/u.test(after) ? placeQualifier(after) : undefined;
        const domesticParent = parent !== undefined && namedCountryJurisdiction(parent, country);
        const foreignParent = parent !== undefined && !domesticParent && isNamedCountryQualifier(parent);
        if (subject !== 'international')
            scopes.push(foreignParent ? 'international' : subject);
        else if (domesticParent || foreignParent)
            scopes.push(domesticParent ? 'national' : 'international');
        // A named affected object with its own attached, admitted locative is not
        // independent geographic evidence. Known places and separate clauses remain conservative.
        else if (affected.includes(part)) {
            const end = part.index + part[0].length;
            const attached = attachedLocations.some(start => start >= end && /^\s+(?:(?:hospital|clinic|school|university|theatre|theater|museum|building|centre|center|station|office|facility|campus|market|warehouse|factory|church|stadium|library|store|hotel|spital|școală|clădire|muzeu)\s+){0,2}$/iu.test(wording.slice(end, start)));
            if (isKnownGeographicName(part[1]) || !attached)
                unresolvedAffected = true;
        }
        else if (governing.includes(part) && isKnownGeographicName(part[1]))
            unresolvedAffected = true;
    }
    if (unresolvedAffected && scopes.some(tier => tier !== 'international'))
        scopes.push('international');
    // Multiple independently located developments of different geographic scope
    // cannot establish a single local event from this original.
    return { tier: scopes.includes('international') ? 'international' : nearest(scopes), located: phrases.length > 0 || scopes.length > 0 };
}
function publishedTier(card, city, country, neighborhood, domesticPlace) {
    const scope = (value) => {
        const place = eventPlaceMention(value, city, country);
        return place === 'city' ? 'local' : place === 'country' ? 'national' : 'international';
    };
    const evidence = (raw) => wordingTier(raw, card.publisher, scope, city, country, neighborhood);
    const headline = wordingTier(card.title, card.publisher, scope, city, country, neighborhood, undefined, domesticPlace);
    if (headline.located || !card.summary)
        return headline.tier;
    const excerpt = evidence(card.summary);
    if (excerpt.tier === 'international')
        return excerpt.tier;
    const context = contextForCard(card);
    const countryTag = context.basis === 'publisher-category' && context.countries.length === 1 && context.countries[0]?.code === country;
    if (excerpt.tier === 'neighborhood')
        return 'international';
    const tagged = validArticleSubject(card.articleSubject, card.sourceUrl) ? card.articleSubject.keywords.map(scope) : [];
    if (tagged.includes(excerpt.tier))
        return excerpt.tier;
    return countryTag ? 'national' : 'international';
}
/** Event scope relative to this edition. The international package also retains
 * originals with no positive evidence for either nearer scope. The reader's IP
 * supplies only the comparison area, never street or neighborhood evidence. */
export function newsSourceEventTier(source, city, countryCode, neighborhood, domesticPlace) {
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
        const headline = wordingTier(article.title, article.publisher, scope, city, country, neighborhood, anchor, domesticPlace);
        if (headline.located)
            return headline.tier;
        // For short local service notices the headline itself may identify the city or
        // its infrastructure. References solely in a background excerpt do not qualify.
        const wording = foldPlace(geographicWording(article.title, article.publisher));
        return [...anchorSet].some(name => (' ' + wording.replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ').includes(' ' + name + ' ')) ? cityTier : 'international';
    }
    return publishedTier(source.card, city, country, neighborhood, domesticPlace);
}
/** One event takes the nearest tier supported by any of its admitted originals. */
export function newsEventTier(sources, city, countryCode, neighborhood) {
    return nearest(sources.map(source => newsSourceEventTier(source, city, countryCode, neighborhood)));
}
const revisionOf = (s) => s.kind === 'global' ? s.card.contentHash : s.card.news?.documentHash;
export function validCatalogCity(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
        return false;
    const row = value;
    return Object.keys(row).length === 5 && typeof row.id === 'string' && /^\d{1,12}$/u.test(row.id)
        && typeof row.name === 'string' && row.name.length >= 2 && row.name.length <= 100 && !/[\u0000-\u001f]/u.test(row.name)
        && typeof row.countryCode === 'string' && /^[A-Z]{2}$/u.test(row.countryCode) && typeof row.sourceId === 'string' && row.sourceId.length <= 300
        && typeof row.revision === 'string' && /^[a-f0-9]{64}$/u.test(row.revision);
}
function supportsCatalogCity(source, witness, city, country, neighborhood) {
    if (witness.countryCode !== country || witness.id === city?.id || source.card.id !== witness.sourceId || revisionOf(source) !== witness.revision)
        return false;
    let used = false;
    const tier = newsSourceEventTier(source, city, country, neighborhood, name => {
        if (foldPlace(name) !== foldPlace(witness.name))
            return false;
        used = true;
        return true;
    });
    return used && tier === 'national';
}
/** Called only for a group whose originals had no closer explicit city or country evidence. */
export function resolveCatalogCity(source, city, country, neighborhood, lookup) {
    const candidates = new Map();
    const tier = newsSourceEventTier(source, city, country, neighborhood, name => {
        const match = lookup(name);
        if (!match || match.id === city?.id || match.countryCode !== country || foldPlace(name) !== foldPlace(match.name))
            return false;
        candidates.set(match.id, match);
        return true;
    });
    const revision = revisionOf(source);
    if (tier !== 'national' || !revision)
        return null;
    for (const { id, name, countryCode } of candidates.values()) {
        const witness = { id, name, countryCode, sourceId: source.card.id, revision };
        if (supportsCatalogCity(source, witness, city, country, neighborhood))
            return witness;
    }
    return null;
}
export function pageItemEventTier(item, city, country, neighborhood) {
    const sources = [item, ...(item.story?.related ?? [])], basic = newsEventTier(sources, city, country, neighborhood);
    if (item.catalogCity === undefined)
        return basic;
    const witness = item.catalogCity;
    if (basic !== 'international' || !country || !validCatalogCity(witness))
        return null;
    return sources.some(source => supportsCatalogCity(source, witness, city, country, neighborhood)) ? 'national' : null;
}
