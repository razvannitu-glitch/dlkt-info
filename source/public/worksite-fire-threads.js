const SITE_FIELDS = ['sector', 'neighborhood', 'street'];
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' });
const MAX_SPAN = 2 * 60 * 60 * 1000;
const BUILDING = '(?:un (bloc|imobil)|o (cladire|hala|scoala|casa)) (?:aflat[a]? )?in constructie';
const INCIDENT_FIRST = new RegExp('^incendiu(?: (?:violent|puternic|major|devastator))? la ' + BUILDING + ',? (?:din|in) (.+)$', 'u');
const BUILDING_FIRST = new RegExp('^' + BUILDING + ' (?:a luat foc|arde),? (?:din|in) (.+)$', 'u');
const PLACE_FIRST = new RegExp('^' + BUILDING + ' (?:din|in) (.+?) (?:a luat foc|arde)$', 'u');
const NOT_CURRENT = /\b(?:nu|fals[a]?|zvon|simulare|exercitiu|anchet\w*|investig\w*|redeschid\w*|retrospectiv\w*|ar fi|daca|altul|alta|alt|nou[a]?|a doua|al doilea|din nou|incendii|in urma cu|ieri|alaltaieri|anul trecut|luna trecuta|luni|marti|miercuri|joi|vineri|sambata|duminica|(?:19|20)\d{2})\b/u;
const ROAD = '(?:strada|str\\.?|bulevardul|bd\\.?|soseaua|sos\\.?|calea|aleea|drumul)';
const NAME = "[\\p{Lu}\\d][\\p{L}\\p{M}\\d’'-]*";
const ROAD_NAME = NAME + "(?: (?:cel |cea |de |lui )?" + NAME + "){0,5}";
const PLACE_NAME = new RegExp('^(' + ROAD_NAME + ')(?=\\s|[,;.!?]|$)', 'u');
const plain = (value) => value.normalize('NFKD').replace(/[\u0300-\u036f]/gu, '').replace(/\s+/gu, ' ').trim();
const fold = (value) => plain(value).toLowerCase();
const withoutPrefix = (title) => title.replace(/^(?:(?:video|foto)(?:\s*\/\s*(?:foto|video))?\s*[|:-]\s*)/u, '');
export function isWorksiteFireHeadline(title) {
    const first = withoutPrefix(title);
    return /\bin constructie\b/u.test(first) && (/^incendiu\b/u.test(first) ||
        /^(?:un (?:bloc|imobil)|o (?:cladire|hala|scoala|casa))\b/u.test(first) && /\b(?:a luat foc|arde)\b/u.test(first));
}
function addresses(original) {
    // Retain an explicitly printed house number. An unparsed road reference is not comparable.
    const value = plain(original);
    const marker = new RegExp('\\b' + ROAD + '\\s+', 'giu'), markers = [...value.matchAll(marker)];
    const streets = new Set();
    let cleaned = value;
    for (const reference of markers) {
        const offset = reference.index + reference[0].length;
        const match = new RegExp('^(' + ROAD_NAME + ")(?:(?:,?\\s+(?:nr\\.?|numarul)|,?\\s*(?=\\d))\\s*(\\d+[a-zA-Z]?(?:[-/]\\d+[a-zA-Z]?)?))?(?=\\s|[,;.!?]|$)", 'u').exec(value.slice(offset));
        if (!match)
            return { text: value, streets: [], ambiguous: true };
        const rest = value.slice(offset + match[0].length);
        if (/^\s*(,?\s*(?:nr\b|numarul\b)|\d)/iu.test(rest))
            return { text: value, streets: [], ambiguous: true };
        const road = fold(reference[0]).replace(/^str\.?$/u, 'strada').replace(/^bd\.?$/u, 'bulevardul').replace(/^sos\.?$/u, 'soseaua'), name = fold(match[1] ?? '');
        streets.add(road + ' ' + name + (match[2] ? ' ' + match[2].toLowerCase() : ''));
        cleaned = cleaned.replace(reference[0] + match[0], '@street');
    }
    return { text: cleaned, streets: [...streets], ambiguous: streets.size > 1 };
}
/** Keep explicit administrative names from the lead alongside the street and sector.
 * A location reference without a comparable proper name cannot identify the site. */
function reportedPlaces(summary, city, headlineNeighborhood) {
    const names = new Set(headlineNeighborhood ? [headlineNeighborhood] : []);
    const value = plain(summary);
    for (const marker of value.matchAll(/\b(cartierul|municipiul)\s+/giu)) {
        const tail = value.slice(marker.index + marker[0].length);
        const name = PLACE_NAME.exec(tail);
        if (!name)
            return null;
        const label = fold(name[0]);
        if (fold(marker[1]) === 'municipiul') {
            if (label !== city)
                return null;
        }
        else {
            names.add(label);
            const within = /^ din (?:municipiul )?/iu.exec(tail.slice(name[0].length));
            if (within) {
                const parent = PLACE_NAME.exec(tail.slice(name[0].length + within[0].length));
                if (!parent || fold(parent[0]) !== city)
                    return null;
            }
        }
    }
    return names.size > 1 ? null : names;
}
function report(record) {
    const headline = fold(record.title);
    if (NOT_CURRENT.test(headline) || (record.countries !== '' && record.countries !== 'RO'))
        return null;
    const time = Date.parse(record.date);
    if (!Number.isFinite(time))
        return null;
    const title = addresses(record.title), summary = addresses(record.summary ?? '');
    const streets = new Set([...title.streets, ...summary.streets]);
    if (title.ambiguous || summary.ambiguous || streets.size > 1)
        return null;
    const cleaned = withoutPrefix(fold(title.text)).replace(/,? (?:de pe |pe |la |de la )?@street/gu, '');
    const first = cleaned.split(/[.!?]/u, 1)[0] ?? '';
    const match = INCIDENT_FIRST.exec(first) ?? BUILDING_FIRST.exec(first) ?? PLACE_FIRST.exec(first);
    if (!match)
        return null;
    const rest = cleaned.slice(first.length).replace(/^[.!?\s]+/u, '');
    // Only a secondary account of the incident's effects may follow the printed place.
    if (rest && (!/^(?:degajari|flacarile|focul|fumul|pompierii|intervin|interventia|locatarii|cladirea|acoperisul|oamenii)\b/u.test(rest)
        || /\b(?:incendiu|incendiul|explozie|cartierul|sector(?:ul)?|zona)\b/u.test(rest)))
        return null;
    const place = match[3] ?? '', sector = /^sector(?:ul)? ([1-6])(?: (?:din|al municipiului) bucuresti)?$/u.exec(place);
    const district = /^cartierul ([\p{L}-]+(?: [\p{L}-]+){0,2}) din ([\p{L}-]+(?: [\p{L}-]+){0,2})$/u.exec(place);
    const city = sector ? 'bucuresti' : district?.[2] ?? place;
    if (!/^[\p{L}-]+(?: [\p{L}-]+){0,2}$/u.test(city) || /\b(?:sector(?:ul)?|cartierul|zona|langa)\b/u.test(city))
        return null;
    const details = fold(record.summary ?? '');
    if (/\b(?:alarma falsa|simulare|exercitiu|al doilea incendiu|un alt incendiu|incendiu(?:l)? nu (?:a avut loc|a existat|s-a produs)|nu (?:a fost|s-a produs|s-a confirmat) (?:un )?incendiu)\b/u.test(details))
        return null;
    const sectors = new Set([...details.matchAll(/\bsector(?:ul|ului)? ([1-6])\b/gu)].map(m => m[1]));
    if (sector)
        sectors.add(sector[1]);
    if (sectors.size > 1 || sectors.size > 0 && city !== 'bucuresti')
        return null;
    const neighborhoods = reportedPlaces(record.summary ?? '', city, district?.[1]);
    if (!neighborhoods)
        return null;
    return { recordKey: record.recordKey, time, base: JSON.stringify([match[1] ?? match[2], city, DAY.format(time), record.countries]),
        sector: [...sectors][0] ?? null, neighborhood: [...neighborhoods][0] ?? null, street: [...streets][0] ?? null };
}
const covers = (site, report) => SITE_FIELDS.every(field => report[field] === null || report[field] === site[field]);
const siteKey = (site) => JSON.stringify(SITE_FIELDS.map(field => site[field]));
function resolveCohort(cohort, resolved) {
    // Never let a chain of successively later reports stretch one incident across the day.
    if (cohort.length < 2 || cohort.length > 128 || cohort.at(-1).time - cohort[0].time > MAX_SPAN)
        return;
    const sites = new Map();
    for (const item of cohort)
        if (SITE_FIELDS.some(field => item[field] !== null))
            sites.set(siteKey(item), item);
    const values = [...sites.values()];
    const targets = values.filter(site => !values.some(other => other !== site && covers(other, site)));
    const groups = new Map();
    for (const item of cohort) {
        const choices = targets.filter(site => covers(site, item));
        if (choices.length === 1) {
            const target = choices[0];
            const members = groups.get(target) ?? [];
            members.push(item);
            groups.set(target, members);
        }
    }
    for (const [site, members] of groups) {
        if (members.length < 2)
            continue;
        const strongest = members.filter(item => covers(item, site));
        const witness = strongest.map(item => item.recordKey).sort()[0];
        const thread = 'worksite:' + JSON.stringify([members[0].base, siteKey(site), witness]);
        for (const item of members)
            resolved.set(item.recordKey, thread);
    }
}
/** Compare only positive reports with a specific location witness. Never infer facts for an individual article. */
export function worksiteFireThreads(records) {
    const byPlace = new Map(), resolved = new Map();
    for (const record of records) {
        if (record.title.length > 4000 || !isWorksiteFireHeadline(fold(record.title)))
            continue;
        // An ambiguous singleton must not be joined later by an identical headline with missing location evidence.
        resolved.set(record.recordKey, 'worksite-record:' + record.recordKey);
        if ((record.summary?.length ?? 0) > 4000)
            continue;
        const item = report(record);
        if (!item)
            continue;
        const items = byPlace.get(item.base) ?? [];
        items.push(item);
        byPlace.set(item.base, items);
    }
    for (const items of byPlace.values()) {
        items.sort((a, b) => a.time - b.time);
        let start = 0;
        for (let end = 1; end <= items.length; end++) {
            if (end < items.length && items[end].time - items[end - 1].time <= MAX_SPAN)
                continue;
            resolveCohort(items.slice(start, end), resolved);
            start = end;
        }
    }
    return resolved;
}
