import { exploreGeography } from './explore-geography.js';
import { newsFeed } from './local-news-policy.js';
import { contextForCard } from './context.js';
import { validArticleSubject } from './article-subject.js';
// A name in a byline, comparison or description of a visitor is not the
// reported place. Preserve editorial prefixes such as “VIDEO | …”.
const agencies = new Set(['reuters', 'afp', 'ap', 'associated press', 'agence france-presse']);
const originOfActor = /(?:^|[^\p{L}])(?:tourists?|visitors?|players?|athletes?|runners?|officials?|turi[sș]t(?:ul|a|i|ii|ele)?|sportiv(?:ul|a|i|ii|ele)?)\s+(?:from|din)\s+[\p{Lu}][\p{L}\p{M}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}'’-]*)*/gu;
const aside = /\s*(?:[,;–—]\s*)?(?:according to|compared (?:with|to)|spre deosebire de|potrivit unui raport din)\s+/iu;
function geographicWording(value, publisher) {
    const ending = /\s+[|｜–—-]\s+([^|｜–—]+)$/u.exec(value);
    if (ending) {
        const tail = ending[1].trim().toLowerCase();
        if (agencies.has(tail) || tail === publisher.trim().toLowerCase())
            value = value.slice(0, ending.index);
    }
    return value.split(aside, 1)[0].replace(originOfActor, ' ');
}
const locationPhrase = /(?<![\p{L}\p{N}])(?:[Ii]n|[Nn]ear|[Oo]utside|[Aa]cross|[Tt]hroughout|[Tt]o|[Îî]n|[Ll]a|[Ll][âa]ng[ăa]|[Pp]rès de|[Dd]ans|[Àà])\s+[\p{Lu}][\p{L}\p{M}'’-]*(?:\s+(?:[Oo]f\s+)?[\p{Lu}][\p{L}\p{M}'’-]*){0,3}/gu;
// A location phrase must describe the development. A minister giving a reaction
// in one city does not move the subject of that reaction into that city's feed.
const commentary = /\b(?:comments? on|commented on|reacts? to|reacted to|speaks? about|spoke about|discuss(?:es|ed)?|refers? to|offers? condolences|(?:watch(?:es|ed)?|view(?:s|ed)?) (?:a |the )?(?:live ?stream|footage|video)|messages? of (?:support|solidarity)|comenteaz[aă]|comentarii despre|reac[tț]ioneaz[aă]|vorbe[sș]te despre|a vorbit despre|discut[aă] despre)\b/iu;
const development = /(?:^|[^\p{L}])(?:flood\w*|quakes?|earthquakes?|fires?|accidents?|crash\w*|attacks?|bomb\w*|protest\w*|strikes?|elections?|votes?|concerts?|festival\w*|forecasts?|storm\w*|rains?|evacuat\w*|open(?:s|ed|ing)?|reopen(?:s|ed|ing)?|clos(?:e[sd]?|ing|ure)|restrict\w*|launch\w*|approve\w*|adopt\w*|ban(?:s|ned)?|arrest\w*|outbreak\w*|outage\w*|hospitali[sz]ed|incendiu\w*|incendii\w*|inunda[\p{L}]*|seism\w*|cutremur\w*|accident\w*|prognoz[\p{L}]*|grev[\p{L}]*|alegeri\w*|redeschi[ds][\p{L}]*|deschi[ds][\p{L}]*|[iî]nchi[ds][\p{L}]*|aprob[\p{L}]*|adopt[\p{L}]*|restric[țt][\p{L}]*|avari[\p{L}]*|exploz[\p{L}]*|lovit\w*|inaugur[\p{L}]*)(?=$|[^\p{L}])/iu;
const properPlace = String.raw `[\p{Lu}][\p{L}\p{M}'’-]*(?:\s+(?:[Oo]f\s+)?[\p{Lu}][\p{L}\p{M}'’-]*){0,3}`;
// A directly affected place (“floods hit Bucharest”) or a governing subject
// (“Romania adopts …”, “Bucharest City Council approves …”) is also eligible.
const affectedPlace = new RegExp(String.raw `(?:^|[^\p{L}])(?:hit|hits|strikes|struck|damages|affects|inundates|floods|evacuates|a lovit|a afectat|a inundat)\s+(${properPlace})`, 'gu');
const governingPlace = new RegExp(String.raw `(?:^|[^\p{L}])(${properPlace})(?:['’]s)?(?:\s+(?:city council|government|parliament|council|voters))?\s+(?:approves?|adopts?|opens?|reopens?|closes?|launches|bans|votes|introduces|restricts|aprob[ăa]|adopt[ăa]|deschide|inaugureaz[ăa]|restric[țt]ioneaz[ăa])(?=$|[^\p{L}])`, 'gu');
// A located civic service also identifies the territory the story covers, even
// in a headline describing a report rather than a new decision.
const jurisdiction = new RegExp(String.raw `(?:^|[^\p{L}])(?:[Jj]usti[țt]ia|[Ii]nstitu[țt]ii(?:le)? medicale|[Ss]pitale(?:le)?|[ȘșSs]coli(?:le)?|[Ii]nstan[țt]ele|[Ss]istemul (?:medical|judiciar)|[Tt]ransportul public|[Hh]ealth system|[Jj]ustice system|[Pp]ublic hospitals|[Ss]chools)\s+(?:din|în|in|of|across)\s+(${properPlace})`, 'gu');
const nearest = (tiers) => tiers.includes('local') ? 'local' : tiers.includes('national') ? 'national' : 'international';
function publishedTier(card, city, country) {
    const { context: _context, summary, ...original } = card;
    const scope = (value) => {
        const place = exploreGeography({ ...original, title: value }, city, country);
        return place?.scope === 'city' ? 'local' : place?.scope === 'country' ? 'national' : 'international';
    };
    const evidence = (raw) => {
        const wording = geographicWording(raw, card.publisher);
        // Keep the surrounding original for homonym guards such as “Paris, Texas”.
        const full = scope(wording);
        const locatedScope = (fragment) => {
            const matched = scope(fragment);
            if (matched === 'international' || full === 'international')
                return 'international';
            return matched === 'local' && full === 'local' ? 'local' : 'national';
        };
        if (commentary.test(wording))
            return { tier: 'international', located: true };
        const phrases = [...wording.matchAll(locationPhrase)];
        const scopes = [];
        for (const phrase of phrases) {
            const before = wording.slice(0, phrase.index).split(/[.!?;:|]/u).at(-1).trim();
            const preceding = before.split(/\s+/u).slice(-5).join(' ');
            const following = wording.slice(phrase.index + phrase[0].length).replace(/^[,\s]+/u, '');
            // Connect the place to the development in this clause, not an event
            // mentioned elsewhere in a headline about readers, onlookers or reactions.
            if (development.test(preceding) || development.test(following.split(/\s+/u).slice(0, before ? 2 : 6).join(' ')))
                scopes.push(locatedScope(phrase[0]));
        }
        const subjects = [...wording.matchAll(affectedPlace), ...wording.matchAll(governingPlace), ...wording.matchAll(jurisdiction)];
        // An ordinary subject such as “Hospital reopens” is not a second place.
        for (const part of subjects) {
            const subject = locatedScope(part[1]);
            if (subject !== 'international')
                scopes.push(subject);
        }
        // Multiple independently located developments of different geographic scope
        // cannot establish a single local event from this original.
        return { tier: scopes.includes('international') ? 'international' : nearest(scopes), located: phrases.length > 0 || scopes.length > 0 };
    };
    const headline = evidence(card.title);
    if (headline.located || !summary)
        return headline.tier;
    // An excerpt can put another event in context. Require the direct relation
    // above and corroboration bound to this article, never a publisher's scope.
    const excerpt = evidence(summary);
    if (excerpt.tier === 'international')
        return excerpt.tier;
    const context = contextForCard(card);
    const countryTag = context.basis === 'publisher-category' && context.countries.length === 1 && context.countries[0]?.code === country;
    const tagged = validArticleSubject(card.articleSubject, card.sourceUrl) ? card.articleSubject.keywords.map(scope) : [];
    if (tagged.includes(excerpt.tier))
        return excerpt.tier;
    return countryTag ? 'national' : 'international';
}
/** Event scope relative to this edition. The international package also retains
 * originals with no positive evidence for either nearer scope. The reader's IP
 * supplies only the comparison area, never street or neighborhood evidence. */
export function newsSourceEventTier(source, city, countryCode) {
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
        return article.cityId === city?.id ? 'local' : 'national';
    }
    return publishedTier(source.card, city, country);
}
/** One event takes the nearest tier supported by any of its admitted originals. */
export function newsEventTier(sources, city, countryCode) {
    let nearest = 'international';
    for (const source of sources) {
        const tier = newsSourceEventTier(source, city, countryCode);
        if (tier === 'local')
            return tier;
        if (tier === 'national')
            nearest = tier;
    }
    return nearest;
}
