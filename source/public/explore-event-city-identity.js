import { LOCALES } from './i18n-locale.js';
// Generated deterministically from the pinned GeoNames city-data.ts catalog.
// The server independently reconstructs this root before issuing any proof.
export const EVENT_CITY_CATALOG_ROOT = 'fa497e6f535e76da2caae76819a8da4bb82d8c14b7583defd5379f1381c2d292';
export const EVENT_CITY_CATALOG_LEAVES = 322767;
const MAX_CANDIDATES = 64;
const MAX_LABEL_LENGTH = 100;
const MAX_QUALIFIERS = 2;
const PROOF_DEPTH = Math.ceil(Math.log2(EVENT_CITY_CATALOG_LEAVES));
const LEAF_DOMAIN = 'DLKT_EVENT_CITY_V1_LEAF\0';
const NODE_DOMAIN = 'DLKT_EVENT_CITY_V1_NODE\0';
const hex256 = /^[0-9a-f]{64}$/u;
const controls = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
const commonCityWords = new Set(['reading', 'nice', 'orange', 'mobile', 'bath', 'sale', 'gap', 'split', 'victoria', 'hamilton']);
const nativeShort = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+$/u;
/** Case and Latin accents can vary in a geographic name. Do not remove
 * non-Latin marks, punctuation, or parent-qualification boundaries. */
export function foldEventPlace(value) {
    return value.normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').replace(/[’‘]/gu, "'").replace(/\s+/gu, ' ').trim().toLocaleLowerCase('en');
}
// FIPS 180-4 SHA-256. A synchronous implementation keeps the existing reader
// page validators synchronous; this is only for integrity of the immutable
// public catalog, never credentials, private data, or secret-dependent crypto.
const SHA256_INITIAL = Object.freeze([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
const SHA256_ROUND = Object.freeze([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const rotateRight = (word, amount) => (word >>> amount) | (word << (32 - amount));
export function hashEventCityCatalogText(text) {
    if (text.length > 100_000)
        throw Error('EVENT_CITY_HASH_INPUT_LIMIT');
    const bytes = new TextEncoder().encode(text), size = Math.ceil((bytes.length + 9) / 64) * 64;
    const input = new Uint8Array(size);
    input.set(bytes);
    input[bytes.length] = 0x80;
    const data = new DataView(input.buffer);
    data.setUint32(size - 8, Math.floor(bytes.length / 0x20000000));
    data.setUint32(size - 4, (bytes.length * 8) >>> 0);
    const state = Uint32Array.from(SHA256_INITIAL), schedule = new Uint32Array(64);
    for (let offset = 0; offset < size; offset += 64) {
        for (let i = 0; i < 16; i++)
            schedule[i] = data.getUint32(offset + i * 4);
        for (let i = 16; i < 64; i++) {
            const x = schedule[i - 15], y = schedule[i - 2];
            const small0 = rotateRight(x, 7) ^ rotateRight(x, 18) ^ (x >>> 3), small1 = rotateRight(y, 17) ^ rotateRight(y, 19) ^ (y >>> 10);
            schedule[i] = (schedule[i - 16] + small0 + schedule[i - 7] + small1) >>> 0;
        }
        let a = state[0], b = state[1], c = state[2], d = state[3], e = state[4], f = state[5], g = state[6], h = state[7];
        for (let i = 0; i < 64; i++) {
            const big1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25), choose = (e & f) ^ (~e & g);
            const t1 = (h + big1 + choose + SHA256_ROUND[i] + schedule[i]) >>> 0;
            const big0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22), majority = (a & b) ^ (a & c) ^ (b & c), t2 = (big0 + majority) >>> 0;
            h = g;
            g = f;
            f = e;
            e = (d + t1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (t1 + t2) >>> 0;
        }
        state[0] = (state[0] + a) >>> 0;
        state[1] = (state[1] + b) >>> 0;
        state[2] = (state[2] + c) >>> 0;
        state[3] = (state[3] + d) >>> 0;
        state[4] = (state[4] + e) >>> 0;
        state[5] = (state[5] + f) >>> 0;
        state[6] = (state[6] + g) >>> 0;
        state[7] = (state[7] + h) >>> 0;
    }
    return Array.from(state, word => word.toString(16).padStart(8, '0')).join('');
}
function boundedText(value, minimum = 1) {
    return typeof value === 'string' && value.length >= minimum && value.length <= MAX_LABEL_LENGTH && !controls.test(value);
}
function validOperand(value) {
    return boundedText(value) && /\p{L}/u.test(value);
}
/** The locative grammar must establish an event place independently. Common
 * ordinary words must also retain the proper-name capitalization used in
 * the reviewed geographic evidence rules. Do not infer identity merely from
 * a catalog hit, and do not enforce Latin casing on other scripts. */
export function isEligibleEventCitySpelling(value) {
    if (!validOperand(value))
        return false;
    const folded = foldEventPlace(value);
    return [...folded].length >= 2 && (!commonCityWords.has(folded) || /^\p{Lu}/u.test(value.trim().normalize('NFC')));
}
function validCandidate(value) {
    if (!Array.isArray(value) || value.length !== 5)
        return false;
    const [id, name, countryCode, country, region] = value;
    return typeof id === 'string' && /^\d{1,12}$/u.test(id) && boundedText(name) && typeof countryCode === 'string' && /^[A-Z]{2}$/u.test(countryCode) && boundedText(country) && boundedText(region, 0);
}
/** Check exact committed membership, not whether the label is appropriate in
 * the source grammar. The latter is deliberately independent of proof validity. */
export function validEventCityProof(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
        return false;
    const proof = value;
    if (Object.keys(proof).length !== 4 || !['label', 'candidates', 'index', 'siblings'].every(key => Object.hasOwn(proof, key)))
        return false;
    const { label, candidates, index, siblings } = proof;
    if (typeof label !== 'string' || label.length < 1 || label.length > MAX_LABEL_LENGTH || foldEventPlace(label) !== label
        || !Array.isArray(candidates) || candidates.length < 1 || candidates.length > MAX_CANDIDATES
        || typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= EVENT_CITY_CATALOG_LEAVES
        || !Array.isArray(siblings) || siblings.length !== PROOF_DEPTH)
        return false;
    const tuples = [];
    for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        if (!validCandidate(candidate))
            return false;
        const [id, name, code, country, region] = candidate;
        if (i > 0 && tuples[i - 1][0] >= id)
            return false;
        tuples.push([id, name, code, country, region]);
    }
    let hash = hashEventCityCatalogText(LEAF_DOMAIN + JSON.stringify([label, tuples])), position = index, width = EVENT_CITY_CATALOG_LEAVES;
    for (let level = 0; level < siblings.length; level++) {
        const sibling = siblings[level];
        if (typeof sibling !== 'string' || !hex256.test(sibling))
            return false;
        if (position % 2 === 0) {
            if (position + 1 === width && sibling !== hash)
                return false;
            hash = hashEventCityCatalogText(NODE_DOMAIN + hash + sibling);
        }
        else
            hash = hashEventCityCatalogText(NODE_DOMAIN + sibling + hash);
        position = Math.floor(position / 2);
        width = Math.ceil(width / 2);
    }
    return position === 0 && width === 1 && hash === EVENT_CITY_CATALOG_ROOT;
}
// Canonical country labels from all 244 codes in the pinned city catalog.
// This small map keeps the browser independent of the server-only city data.
// The dedicated proof suite verifies every catalog country against it.
const catalogCountries = Object.freeze({
    AD: "Andorra", AE: "United Arab Emirates", AF: "Afghanistan", AG: "Antigua and Barbuda", AI: "Anguilla",
    AL: "Albania", AM: "Armenia", AO: "Angola", AR: "Argentina", AS: "American Samoa",
    AT: "Austria", AU: "Australia", AW: "Aruba", AX: "Aland Islands", AZ: "Azerbaijan",
    BA: "Bosnia and Herzegovina", BB: "Barbados", BD: "Bangladesh", BE: "Belgium", BF: "Burkina Faso",
    BG: "Bulgaria", BH: "Bahrain", BI: "Burundi", BJ: "Benin", BL: "Saint Barthelemy",
    BM: "Bermuda", BN: "Brunei", BO: "Bolivia", BQ: "Bonaire, Saint Eustatius and Saba", BR: "Brazil",
    BS: "Bahamas", BT: "Bhutan", BW: "Botswana", BY: "Belarus", BZ: "Belize",
    CA: "Canada", CC: "Cocos Islands", CD: "Democratic Republic of the Congo", CF: "Central African Republic", CG: "Republic of the Congo",
    CH: "Switzerland", CI: "Ivory Coast", CK: "Cook Islands", CL: "Chile", CM: "Cameroon",
    CN: "China", CO: "Colombia", CR: "Costa Rica", CU: "Cuba", CV: "Cabo Verde",
    CW: "Curacao", CX: "Christmas Island", CY: "Cyprus", CZ: "Czechia", DE: "Germany",
    DJ: "Djibouti", DK: "Denmark", DM: "Dominica", DO: "Dominican Republic", DZ: "Algeria",
    EC: "Ecuador", EE: "Estonia", EG: "Egypt", EH: "Western Sahara", ER: "Eritrea",
    ES: "Spain", ET: "Ethiopia", FI: "Finland", FJ: "Fiji", FK: "Falkland Islands",
    FM: "Micronesia", FO: "Faroe Islands", FR: "France", GA: "Gabon", GB: "United Kingdom",
    GD: "Grenada", GE: "Georgia", GF: "French Guiana", GG: "Guernsey", GH: "Ghana",
    GI: "Gibraltar", GL: "Greenland", GM: "Gambia", GN: "Guinea", GP: "Guadeloupe",
    GQ: "Equatorial Guinea", GR: "Greece", GS: "South Georgia and the South Sandwich Islands", GT: "Guatemala", GU: "Guam",
    GW: "Guinea-Bissau", GY: "Guyana", HK: "Hong Kong", HN: "Honduras", HR: "Croatia",
    HT: "Haiti", HU: "Hungary", ID: "Indonesia", IE: "Ireland", IL: "Israel",
    IM: "Isle of Man", IN: "India", IQ: "Iraq", IR: "Iran", IS: "Iceland",
    IT: "Italy", JE: "Jersey", JM: "Jamaica", JO: "Jordan", JP: "Japan",
    KE: "Kenya", KG: "Kyrgyzstan", KH: "Cambodia", KI: "Kiribati", KM: "Comoros",
    KN: "Saint Kitts and Nevis", KP: "North Korea", KR: "South Korea", KW: "Kuwait", KY: "Cayman Islands",
    KZ: "Kazakhstan", LA: "Laos", LB: "Lebanon", LC: "Saint Lucia", LI: "Liechtenstein",
    LK: "Sri Lanka", LR: "Liberia", LS: "Lesotho", LT: "Lithuania", LU: "Luxembourg",
    LV: "Latvia", LY: "Libya", MA: "Morocco", MC: "Monaco", MD: "Moldova",
    ME: "Montenegro", MF: "Saint Martin", MG: "Madagascar", MH: "Marshall Islands", MK: "North Macedonia",
    ML: "Mali", MM: "Myanmar", MN: "Mongolia", MO: "Macao", MP: "Northern Mariana Islands",
    MQ: "Martinique", MR: "Mauritania", MS: "Montserrat", MT: "Malta", MU: "Mauritius",
    MV: "Maldives", MW: "Malawi", MX: "Mexico", MY: "Malaysia", MZ: "Mozambique",
    NA: "Namibia", NC: "New Caledonia", NE: "Niger", NF: "Norfolk Island", NG: "Nigeria",
    NI: "Nicaragua", NL: "The Netherlands", NO: "Norway", NP: "Nepal", NR: "Nauru",
    NU: "Niue", NZ: "New Zealand", OM: "Oman", PA: "Panama", PE: "Peru",
    PF: "French Polynesia", PG: "Papua New Guinea", PH: "Philippines", PK: "Pakistan", PL: "Poland",
    PM: "Saint Pierre and Miquelon", PN: "Pitcairn", PR: "Puerto Rico", PS: "Palestinian Territory", PT: "Portugal",
    PW: "Palau", PY: "Paraguay", QA: "Qatar", RE: "Reunion", RO: "Romania",
    RS: "Serbia", RU: "Russia", RW: "Rwanda", SA: "Saudi Arabia", SB: "Solomon Islands",
    SC: "Seychelles", SD: "Sudan", SE: "Sweden", SG: "Singapore", SH: "Saint Helena",
    SI: "Slovenia", SJ: "Svalbard and Jan Mayen", SK: "Slovakia", SL: "Sierra Leone", SM: "San Marino",
    SN: "Senegal", SO: "Somalia", SR: "Suriname", SS: "South Sudan", ST: "Sao Tome and Principe",
    SV: "El Salvador", SX: "Sint Maarten", SY: "Syria", SZ: "Eswatini", TC: "Turks and Caicos Islands",
    TD: "Chad", TF: "French Southern Territories", TG: "Togo", TH: "Thailand", TJ: "Tajikistan",
    TL: "Timor Leste", TM: "Turkmenistan", TN: "Tunisia", TO: "Tonga", TR: "Turkey",
    TT: "Trinidad and Tobago", TV: "Tuvalu", TW: "Taiwan", TZ: "Tanzania", UA: "Ukraine",
    UG: "Uganda", US: "United States", UY: "Uruguay", UZ: "Uzbekistan", VA: "Vatican",
    VC: "Saint Vincent and the Grenadines", VE: "Venezuela", VG: "British Virgin Islands", VI: "U.S. Virgin Islands", VN: "Vietnam",
    VU: "Vanuatu", WF: "Wallis and Futuna", WS: "Samoa", XK: "Kosovo", YE: "Yemen",
    YT: "Mayotte", ZA: "South Africa", ZM: "Zambia", ZW: "Zimbabwe",
});
// Reviewed aliases also admitted by the existing geographic evidence rules.
const countryAliases = Object.freeze({
    US: ['United States of America', 'US', 'USA', 'U.S.', 'U.S.A.', 'États-Unis', '米国', 'アメリカ'],
    GB: ['United Kingdom', 'UK', 'U.K.', 'Britain', 'Great Britain', 'Royaume-Uni', '英国'],
    JP: ['Japan', '日本', '日本国'], FR: ['France', 'フランス'], ZA: ['South Africa', 'Afrique du Sud', '南アフリカ'],
    KR: ['South Korea', 'Republic of Korea'], CZ: ['Czech Republic'], TR: ['Türkiye', 'Turkey'],
});
const guardedCountryCodes = new Set(['GE', 'JO', 'TD', 'CG', 'CD', 'NE', 'OM']);
const aliasesForCountry = (code) => Object.hasOwn(countryAliases, code) ? countryAliases[code] : [];
let displays;
const localizedCountries = new Map(), countryAsciiLabels = new Map();
function countryLabels(code) {
    let labels = localizedCountries.get(code);
    if (labels)
        return labels;
    displays ??= LOCALES.flatMap(({ code: locale }) => {
        try {
            return [new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' })];
        }
        catch {
            return [];
        }
    });
    const values = new Set(), asciiNames = new Set();
    const add = (name) => {
        values.add(foldEventPlace(name));
        if (/^[A-Za-z.]{2,6}$/u.test(name.trim()))
            asciiNames.add(name.trim().toLocaleLowerCase('en'));
    };
    if (Object.hasOwn(catalogCountries, code))
        add(catalogCountries[code]);
    for (const display of displays) {
        try {
            const value = display.of(code);
            if (value && value !== code)
                add(value);
        }
        catch { /* No such region. */ }
    }
    labels = values;
    localizedCountries.set(code, labels);
    countryAsciiLabels.set(code, asciiNames);
    return labels;
}
let guardedCountryLabels;
/** A word identical to a guarded country name cannot be reinterpreted as an
 * unqualified city. Positive country evidence still needs the source grammar. */
export function isGuardedEventCountryLabel(value) {
    if (!validOperand(value))
        return false;
    if (guardedCountryCodes.has(value.trim()))
        return true;
    guardedCountryLabels ??= new Set([...guardedCountryCodes].flatMap(code => [...countryLabels(code), ...aliasesForCountry(code).map(foldEventPlace)]));
    return guardedCountryLabels.has(foldEventPlace(value));
}
let allCountryCodes, allCountryLabels;
let countryByLabel, countryByUppercaseAlias, countryByAsciiLabel;
function recordCountryIdentity(map, name, code) {
    const prior = map.get(name);
    map.set(name, prior === undefined || prior === code ? code : null);
}
function initializeCountryLabels() {
    if (allCountryLabels)
        return;
    const codes = new Set(Object.keys(catalogCountries)), labels = new Set(), reverse = new Map(), upper = new Map(), ascii = new Map();
    // CLDR can know a territory outside the populated-city snapshot. Do not
    // reinterpret it as a city, even when there is no corresponding catalog row.
    const english = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
    for (const first of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')
        for (const second of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
            const code = first + second, display = english.of(code);
            if (code !== 'ZZ' && display && display !== code)
                codes.add(code);
        }
    for (const code of codes) {
        const inCatalog = Object.hasOwn(catalogCountries, code);
        for (const name of countryLabels(code)) {
            labels.add(name);
            if (inCatalog)
                recordCountryIdentity(reverse, name, code);
        }
        if (inCatalog) {
            recordCountryIdentity(upper, code, code);
            for (const name of countryAsciiLabels.get(code) ?? [])
                recordCountryIdentity(ascii, name, code);
        }
        for (const name of aliasesForCountry(code)) {
            const folded = foldEventPlace(name);
            labels.add(folded);
            if (inCatalog) {
                if (/^[A-Z.]{2,6}$/u.test(name))
                    recordCountryIdentity(upper, name, code);
                else {
                    recordCountryIdentity(reverse, folded, code);
                    if (/^[A-Za-z.]{2,6}$/u.test(name))
                        recordCountryIdentity(ascii, name.toLocaleLowerCase('en'), code);
                }
            }
        }
    }
    allCountryCodes = codes;
    allCountryLabels = labels;
    countryByLabel = reverse;
    countryByUppercaseAlias = upper;
    countryByAsciiLabel = ascii;
}
/** All canonical catalog, reviewed alias and supported-locale CLDR names.
 * This is a label collision check, not an assertion of precise country identity. */
export function isEventCountryLabel(value) {
    if (!validOperand(value))
        return false;
    initializeCountryLabels();
    return allCountryCodes?.has(value.trim()) === true || allCountryLabels?.has(foldEventPlace(value)) === true;
}
/** An exact, globally unique country identity among the catalog's countries.
 * Ambiguous names have no identity; uppercase codes/abbreviations remain
 * case-sensitive. Guarded country names still need contextual event evidence. */
export function eventCountryCode(value) {
    if (!validOperand(value))
        return null;
    initializeCountryLabels();
    const abbreviation = countryByUppercaseAlias?.get(value.trim());
    if (abbreviation !== undefined) {
        // The explicitly uppercase ASCII code AO/BI is not the accented CLDR
        // name Áo/Bỉ. Do not let Latin accent folding reinterpret a region code.
        const exact = countryByAsciiLabel?.get(value.trim().toLocaleLowerCase('en'));
        return abbreviation === null || exact !== undefined && exact !== abbreviation ? null : abbreviation;
    }
    return countryByLabel?.get(foldEventPlace(value)) ?? null;
}
function matchesQualifier(candidate, qualifier) {
    const [, , code, country, region] = candidate, folded = foldEventPlace(qualifier);
    if (/^[A-Z.]{2,6}$/u.test(qualifier.trim())) {
        initializeCountryLabels();
        if (countryByUppercaseAlias?.has(qualifier.trim()))
            return eventCountryCode(qualifier) === code;
    }
    return qualifier.trim() === code || foldEventPlace(country) === folded || countryLabels(code).has(folded)
        || aliasesForCountry(code).some(alias => /^[A-Z.]{2,6}$/u.test(alias) ? qualifier.trim() === alias : foldEventPlace(alias) === folded)
        || region !== '' && foldEventPlace(region) === folded;
}
/** Canonical names with a distinguishing Latin accent in the pinned catalog.
 * Every alternate spelling of every competing city is checked by the catalog
 * regression test. The complete proof is still required. Never use a reader's
 * location, preferred language or publisher to break a geographic tie. */
const distinctAccentedCities = new Set(('10152760 10469921 114593 1148205 114930 11628556 119264 1253610 1255211 1257461 1263949 1268651 1273181 1273892 ' +
    '1276652 1276663 1278365 1279023 1279396 134636 134721 136399 137929 142000 1445156 1511368 163806 164898 ' +
    '1847826 1859079 1861290 1862302 1876373 2111677 2216645 2282006 2282827 2362669 2394814 2429296 2490183 2503468 ' +
    '2521410 256429 256575 264516 2720501 2946478 3053281 3057769 3115739 3121519 3173162 319104 319357 327694 ' +
    '330652 3386551 339319 3398255 342641 3437954 3438735 3439389 3454031 3455923 3457595 3460005 347422 350422 ' +
    '3512067 3601403 361546 3624468 3626302 3628267 3632072 3644918 3672761 3682018 3692667 3832694 3945985 418446 ' +
    '569273 6325494 6415294 6822184 685948 71273 733905 749795 787657 9188982').split(' '));
function exactCityText(value) {
    return value.trim().normalize('NFC').toLowerCase().replaceAll('ş', 'ș').replaceAll('ţ', 'ț');
}
/** Intersect the complete globally committed candidate set with qualifiers
 * from that source's original locative. Never filter by selected edition or
 * interface language; no population-based tie-breaker or guessed geography. */
export function resolveEventCityProof(proof, label, qualifiers = []) {
    if (!isEligibleEventCitySpelling(label) || !Array.isArray(qualifiers) || qualifiers.length > MAX_QUALIFIERS)
        return null;
    const names = [];
    for (let i = 0; i < qualifiers.length; i++) {
        const qualifier = qualifiers[i];
        if (!validOperand(qualifier))
            return null;
        names.push(qualifier);
    }
    const folded = foldEventPlace(label), length = [...folded].length;
    const shortLatin = length === 2 && !nativeShort.test(folded);
    if (length < 2 || shortLatin && !names.length || !validEventCityProof(proof) || proof.label !== folded)
        return null;
    const matches = proof.candidates.filter(candidate => names.every(qualifier => matchesQualifier(candidate, qualifier)));
    // A short abbreviation may be an unrelated word. Explicit qualification of
    // the canonical two-character city name, not merely an alias, is required.
    if (!matches.length || shortLatin && matches.some(candidate => foldEventPlace(candidate[1]) !== folded))
        return null;
    const first = matches[0];
    if (matches.length === 1)
        return Object.freeze({ countryCode: first[2], cityId: first[0], name: first[1], region: first[4] });
    if (!names.length && matches.some(candidate => candidate[2] !== first[2])) {
        const spelling = exactCityText(label);
        const canonical = matches.filter(([, name]) => foldEventPlace(name) === folded);
        const city = canonical.length === 1 ? canonical[0] : undefined;
        if (city && distinctAccentedCities.has(city[0]) && exactCityText(city[1]) === spelling)
            return Object.freeze({ countryCode: city[2], cityId: city[0], name: city[1], region: city[4] });
    }
    return matches.every(candidate => candidate[2] === first[2]) ? Object.freeze({ countryCode: first[2], cityId: null }) : null;
}
