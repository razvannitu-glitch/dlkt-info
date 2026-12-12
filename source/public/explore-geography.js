import { contextForCard } from './context.js';
import { LOCALES } from './i18n-locale.js';
// Accent-insensitive Latin names must not erase Japanese voicing or decompose Korean syllables.
const normalize = (value) => value.normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').replace(/[’‘]/gu, "'").replace(/\s+/gu, ' ').trim();
const lower = (value) => normalize(value).toLocaleLowerCase('en');
const escaped = (value) => value.replace(/[.*+?^$(){}|[\]\\]/gu, '\\$&');
const LETTER = /[\p{L}\p{M}\p{N}]/u;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const KATAKANA = /\p{Script=Katakana}/u;
/** Small reviewed spelling/ambiguity exceptions supplement any catalog city, not a city allowlist. */
const CITY_NAMES = Object.freeze({
    '1850147:JP': ['Tokyo', 'Tōkyō', '東京', '东京都', '東京都', 'Токио'],
    '2988507:FR': ['Paris', '巴黎', 'パリ', 'Париж'],
    '993800:ZA': ['Johannesburg', 'Johannesbourg', 'Jozi', 'ヨハネスブルグ', '约翰内斯堡'],
    '5128581:US': ['New York', 'New York City', 'NYC', '纽约', '紐約', 'ニューヨーク'],
    // GeoNames cities15000 record 683506 in the pinned CITY-SOURCES.json snapshot.
    '683506:RO': ['Bucharest', 'București', 'Bucureşti', 'Bucarest', 'Bukarest'],
    '2643743:GB': ['London', 'Londres', 'ロンドン', '伦敦', '倫敦'],
});
/** Exact native event-place spellings verified against the pinned GeoNames
 * city catalogue. Each spelling below occurs for exactly one city record.
 * This is a conservative evidence supplement, not a local-feed capability
 * registry. Do not reuse it for unconstrained substring matches. */
const NATIVE_EVENT_CITY_NAMES = Object.freeze({
    '1850147:JP': ['東京', '東京都', '东京', '도쿄'],
    '1853909:JP': ['大阪', '大阪市'],
    '1835848:KR': ['서울', '서울시', '서울특별시', 'ソウル', '首尔', '首爾'],
    '1816670:CN': ['北京', '北京市', '베이징', '북경'],
    '1796236:CN': ['上海', '上海市', '상하이'],
    '360630:EG': ['القاهرة', '开罗', '開羅', 'カイロ'],
    '184745:KE': ['نايروبي', 'ナイロビ', '内罗毕', '內羅比'],
});
const COUNTRY_ALIASES = Object.freeze({
    US: ['United States of America', 'US', 'USA', 'U.S.', 'U.S.A.', 'États-Unis', '米国', 'アメリカ'],
    GB: ['United Kingdom', 'UK', 'U.K.', 'Britain', 'Great Britain', 'Royaume-Uni', '英国'],
    JP: ['Japan', '日本', '日本国'], FR: ['France', 'フランス'], ZA: ['South Africa', 'Afrique du Sud', '南アフリカ'],
    KR: ['South Korea', 'Republic of Korea'], CZ: ['Czech Republic'], TR: ['Türkiye', 'Turkey'],
});
const AMBIGUOUS_COUNTRIES = new Set(['GE', 'JO', 'TD', 'CG', 'CD', 'NE', 'OM']);
const COMMON_CITY_WORDS = new Set(['reading', 'nice', 'orange', 'mobile', 'bath', 'sale', 'gap', 'split', 'victoria', 'hamilton']);
const countryNames = new Map();
function namesForCountry(code) {
    const known = countryNames.get(code);
    if (known)
        return known;
    const values = new Set(COUNTRY_ALIASES[code] ?? []);
    // Match the original wording of the verified acquisition editions. Interface
    // language and publisher headquarters never become geographical evidence.
    for (const language of ['en', 'fr', 'ja', 'es', 'it', 'ar', 'de', 'pt']) {
        try {
            const value = new Intl.DisplayNames([language], { type: 'region', fallback: 'none' }).of(code);
            if (value && value !== code)
                values.add(value);
        }
        catch { /* Unknown code has no name evidence. */ }
    }
    const result = Object.freeze([...values]);
    countryNames.set(code, result);
    return result;
}
// A translated country label is evidence in a named geographical field. In free
// text, a short foreign spelling can also be an abbreviation or an unrelated word.
const explicitNames = new Map();
let regionLabels;
function exactLocalizedCountry(value, code) {
    if (AMBIGUOUS_COUNTRIES.has(code) || !/^[A-Z]{2}$/u.test(code))
        return false;
    let names = explicitNames.get(code);
    if (!names) {
        regionLabels ??= LOCALES.map(({ code: locale }) => new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' }));
        const labels = regionLabels.map(display => display.of(code)).filter((label) => Boolean(label && label !== code));
        names = new Set(labels.map(label => label.normalize('NFC')));
        explicitNames.set(code, names);
    }
    return names.has(value.trim().normalize('NFC'));
}
function occurrences(text, term) {
    if (term.length < 2)
        return [];
    const values = [], script = CJK.test(term);
    let offset = 0;
    while (offset < text.length) {
        const position = text.indexOf(term, offset);
        if (position < 0)
            break;
        const before = position === 0 ? '' : text[position - 1] ?? '', after = text[position + term.length] ?? '';
        const beforeBoundary = !LETTER.test(before) || script && CJK.test(before) && !(KATAKANA.test(term[0] ?? '') && KATAKANA.test(before));
        const afterBoundary = !LETTER.test(after) || script && CJK.test(after) && !(KATAKANA.test(term.at(-1) ?? '') && KATAKANA.test(after));
        if (beforeBoundary && afterBoundary)
            values.push(position);
        offset = position + term.length;
    }
    return values;
}
function countryMention(text, code) {
    const normalized = normalize(text), value = normalized.toLocaleLowerCase('en');
    return namesForCountry(code).some(name => {
        // Uppercase abbreviations do not match the pronoun "us" or a lowercase fragment.
        if (/^[A-Z.]{2,6}$/u.test(name))
            return occurrences(normalized, name).length > 0;
        const term = lower(name);
        return occurrences(value, term).some(position => {
            if (code === 'TR' && term === 'turkey' && /\b(?:recipes?|roast(?:ed|ing)?|stuffing|gravy|thanksgiving|cook(?:ing|ed)?|breasts?|leftovers?|sandwich(?:es)?)\b/u.test(value)) {
                const before = value.slice(Math.max(0, position - 35), position), after = value.slice(position + term.length, position + term.length + 45);
                const countryWording = /(?:country of|republic of|nation of)\s+$/u.test(before)
                    || /^(?:'s)?\s+(?:government|parliament|president|prime minister|ministry|national election|country)\b/u.test(after);
                const placeWording = /(?:in|across|from|to|throughout)\s+$/u.test(before) && /\p{Lu}/u.test(normalized[position] ?? '');
                if (!countryWording && !placeWording)
                    return false;
            }
            if (!AMBIGUOUS_COUNTRIES.has(code))
                return true;
            const before = value.slice(Math.max(0, position - 30), position), after = value.slice(position + term.length, position + term.length + 35);
            return /(?:country of|republic of|nation of|in the country of)\s+$/u.test(before)
                || /^\s+(?:government|parliament|president|prime minister|national election|country)\b/u.test(after);
        });
    });
}
function countryCategory(card, code) {
    const context = contextForCard(card);
    return context.basis === 'publisher-category' && context.countries.some(country => country.code === code);
}
function cityNames(city, aliases) {
    return [...new Set([city.name, ...(CITY_NAMES[city.id + ':' + city.countryCode] ?? []), ...aliases].map(normalize).filter(value => value.length >= 2 && value.length <= 200))];
}
/** Exact parent labels cannot name a smaller area. Names containing the city
 * (such as "West London") remain eligible as distinct neighborhood choices. */
export function isEditionTerritoryName(value, city) {
    const name = lower(value);
    return exactLocalizedCountry(value, city.countryCode)
        || [...cityNames(city, []), city.country, city.countryCode, ...namesForCountry(city.countryCode)].some(parent => lower(parent) === name);
}
function rejectedOccurrence(value, position, name, city) {
    const after = value.slice(position + name.length, position + name.length + 70);
    if (/^[\s,.'’-]*(?:times|herald|tribune|gazette|shimbun)(?:$|[^\p{L}\p{N}])/u.test(after) || /^(?:新聞|日报|日報|晚报|晚報|时报|時報|신문)/u.test(after))
        return true;
    if ((name === '巴黎' || name === 'パリ') && /^(?:希尔顿|希爾頓|斯|ス|協定|协定|協議|协议)/u.test(after))
        return true;
    if ((name === '纽约' || name === '紐約') && /^(?:时报|時報|邮报|郵報|州)/u.test(after))
        return true;
    if (name === 'paris') {
        if (/^[\s,.'’-]*(?:hilton|agreement|accord)(?:$|[^\p{L}\p{N}])/u.test(after))
            return true;
        if (city.countryCode === 'FR' && /^[\s,.'’()-]*(?:texas|tx|tennessee|kentucky|ontario|las vegas|united states|usa|canada)(?:$|[^\p{L}\p{N}])/u.test(after))
            return true;
    }
    if ((name === 'new york' || name === 'nyc') && city.id === '5128581'
        && /^[\s,.'’-]*(?:post|state)(?:$|[^\p{L}\p{N}])/u.test(after))
        return true;
    if (name === 'london' && city.countryCode === 'GB'
        && /^[\s,.'’()-]*(?:ontario|canada|kentucky|ohio)(?:$|[^\p{L}\p{N}])/u.test(after))
        return true;
    return false;
}
function cityMention(text, city, aliases, hasCountry) {
    const casePreserved = normalize(text), value = casePreserved.toLocaleLowerCase('en');
    return cityNames(city, aliases).some(spelling => {
        const name = lower(spelling);
        return occurrences(value, name).some(position => {
            if (rejectedOccurrence(value, position, name, city))
                return false;
            if (/^[A-Z.]{2,5}$/u.test(spelling) && casePreserved.slice(position, position + spelling.length) !== spelling)
                return false;
            // Common verbs/adjectives must retain a proper-name spelling and civic/location wording.
            if (COMMON_CITY_WORDS.has(name)) {
                if (!/\p{Lu}/u.test(casePreserved[position] ?? ''))
                    return false;
                const before = value.slice(Math.max(0, position - 25), position), after = value.slice(position + name.length, position + name.length + 40);
                return /(?:in|near|across|around|outside|dans|pres de|a)\s+$/u.test(before)
                    || /^\s+(?:city|council|mayor|residents|airport|metro|rail|transport|schools?|hospital|housing|streets?|district|police|mairie|municipalite)\b/u.test(after);
            }
            // Other catalog cities sharing these famous names need their own country/region qualifier.
            if ((name === 'paris' && city.countryCode !== 'FR' || name === 'london' && city.countryCode !== 'GB')) {
                const after = value.slice(position + name.length, position + name.length + 90), region = lower(city.region);
                return hasCountry && region.length > 1 && new RegExp('^[\\s,()–—-]*(?:in\\s+)?' + escaped(region) + '(?=$|[^\\p{L}\\p{N}])', 'u').test(after);
            }
            return true;
        });
    });
}
// An institutional jurisdiction must name the entire country. A treaty title
// can contain two countries, and a subnational namesake may refer to a state.
export function namedCountryJurisdiction(value, code) {
    return exactLocalizedCountry(value, code) || namesForCountry(code).some(name => lower(name) === lower(value)) && countryMention('in ' + value, code);
}
// A capitalized headline suffix is not itself a country. Reuse the existing
// CLDR labels and ambiguity rules; build the bounded label set only on demand.
let countryQualifierNames;
export function isNamedCountryQualifier(value) {
    if (!countryQualifierNames) {
        const names = new Set(), regions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
        for (const first of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')
            for (const second of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
                const code = first + second;
                if (code === 'ZZ' || AMBIGUOUS_COUNTRIES.has(code) || !regions.of(code))
                    continue;
                for (const name of namesForCountry(code))
                    if (namedCountryJurisdiction(name, code))
                        names.add(lower(name));
                for (const name of explicitNames.get(code) ?? [])
                    names.add(lower(name));
            }
        countryQualifierNames = names;
    }
    return countryQualifierNames.has(lower(value));
}
/** A complete native-language locative supplies an exact place label, not a
 * free-text mention. Country labels use the existing all-locale CLDR registry;
 * the unambiguous catalogue aliases also support country-only editions and
 * other cities in that country. Never infer a country from publisher or script. */
export function exactNativeEventPlace(value, city, code) {
    const name = value.trim().normalize('NFC');
    if (name.length < 2 || name.length > 100 || !/^[A-Z]{2}$/u.test(code) || city !== null && city.countryCode !== code)
        return null;
    for (const [identity, names] of Object.entries(NATIVE_EVENT_CITY_NAMES)) {
        if (!names.includes(name))
            continue;
        const [id, country] = identity.split(':');
        if (country !== code)
            return null;
        return id === city?.id ? 'city' : 'country';
    }
    return namedCountryJurisdiction(name, code) ? 'country' : null;
}
/** Interpret only words in an original when a caller already established their role as event place. */
export function isKnownGeographicName(value) {
    return isNamedCountryQualifier(value) || Object.values(CITY_NAMES).some(names => names.some(name => lower(name) === lower(value)));
}
export function eventPlaceMention(value, city, code) {
    const domestic = exactLocalizedCountry(value, code) || countryMention(value, code);
    if (city && cityMention(value, city, [], domestic))
        return 'city';
    return domestic ? 'country' : null;
}
/** No publisher-scope label, source URL, publisher name or attribution can supply place evidence. */
export function exploreGeography(card, city, countryCode, aliases = []) {
    const code = city?.countryCode ?? countryCode;
    if (code === null)
        return Object.freeze({ scope: 'world', basis: 'unfiltered', label: 'All connected countries; no geographic match is inferred.' });
    const titleCountry = countryMention(card.title, code), summaryCountry = card.summary !== undefined && countryMention(card.summary, code), category = countryCategory(card, code);
    const countryEvidence = titleCountry || summaryCountry || category;
    if (city !== null) {
        if (cityMention(card.title, city, aliases, countryEvidence))
            return Object.freeze({ scope: 'city', basis: 'title', label: city.name + ' mentioned in the headline; event location is not independently verified.' });
        if (card.summary !== undefined && cityMention(card.summary, city, aliases, countryEvidence))
            return Object.freeze({ scope: 'city', basis: 'summary', label: 'Publisher excerpt mentions ' + city.name + '; event location is not independently verified.' });
    }
    const name = namesForCountry(code)[0] ?? code;
    if (titleCountry)
        return Object.freeze({ scope: 'country', basis: 'title', label: name + ' mentioned in the headline; national context, not proof of a local event.' });
    if (summaryCountry)
        return Object.freeze({ scope: 'country', basis: 'summary', label: 'Publisher excerpt mentions ' + name + '; national context, not proof of a local event.' });
    if (category)
        return Object.freeze({ scope: 'country', basis: 'publisher-category', label: name + ' in publisher country categories; coverage, not verified event location.' });
    return null;
}
