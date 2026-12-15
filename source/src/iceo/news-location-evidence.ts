/** ICEO geographic evidence refinement. This module has no reader language,
 * ranking, network or catalog side effects. An acquisition anchor proves a
 * place reference, not the event location; the lead must connect the named
 * subject of the headline to the same physical site.
 *
 * The current reviewed local feeds publish Romanian. Keep this grammar
 * explicit; do not infer geographical membership from publisher identity. */
const fold=(value:string):string=>value.normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu,'$1').normalize('NFC').toLowerCase().replace(/[’‘]/gu,"'").replace(/\s+/gu,' ').trim();
const escape=(value:string):string=>value.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&');
const placeBoundary=String.raw`(?![\p{L}\p{M}\p{N}])`;
const subjectName=String.raw`[\p{Lu}][\p{L}\p{M}\p{N}'’-]*(?:\s+[\p{Lu}][\p{L}\p{M}\p{N}'’-]*){1,5}`;
// Only physical institutions, sites and their ongoing works. A person living
// nearby, a publisher, a comparator or an office issuing a comment is not a site.
const facility=String.raw`(?:[Cc]entrul|[Ss]pitalul|[Cc]linica|[ȘŞSs]coala|[Ll]iceul|[Tt]eatrul|[Mm]uzeul|[Pp]arcul|[Bb]iblioteca|[Pp]iața|[Pp]iata|[Ss]tația|[Ss]tatia|[Gg]ara|[Cc]ampusul|[Aa]rena|[Ss]tadionul|[Pp]odul|[Pp]asajul|[Mm]agistrala|[Cc]inematograful)`;
const workPrefix=String.raw`(?:(?:[Ll]ucrările|[Ll]ucrarile|[Cc]onstrucția|[Cc]onstructia|[Rr]enovarea|[Rr]eabilitarea|[Mm]odernizarea|[Ee]xtinderea)\s+(?:la|de la)\s+(?:(?:clădirea|cladirea|șantierul|santierul)(?:\s+[\p{Ll}\p{M}-]+){0,3}\s+de la\s+)?)?`;
const leadSite=new RegExp(String.raw`^${workPrefix}(?<site>${facility}\s+${subjectName})\s+din\s+`, 'u');
// A complete present/past development, not a quoted observation, comparison,
// proposed move, destination, past background or a statement by a visitor.
const presentDevelopment=/^\s*,?\s*(?:sunt în impas|sunt in impas|au fost (?:oprite|suspendate|reluate|finalizate)|au început|au inceput|se (?:reiau|deschide|redeschide|închide|inchide)|este (?:închis|inchis|deschis|afectat|inaugurat|în renovare|in renovare)|a fost (?:reabilitat|modernizat|închis|inchis|redeschis|inaugurat|afectat)|rămâne (?:închis|afectat)|ramane (?:inchis|afectat))\s*[.!?]$/u;
const disqualifier=/(?<![\p{L}\p{M}])(?:spre deosebire de|comparativ cu|la fel ca|în trecut|in trecut|în urmă cu|in urma cu|potrivit|conform|ar fi|ar putea|nu sunt|nu este|nu a fost|nu se|mutat[ăa]?|relocat[ăa]?|simulare|ipotetic|istoric)(?![\p{L}\p{M}])/iu;
const quote=/["“”„«»]/u;
const nonTerritorialAnchor=new Set(['metrorex','termoenergetica','pmb']);

/** Caller must already establish same-city membership and a trusted,
 * article-specific neighborhood anchor. Returning false never rejects the
 * article or changes its wider scope. No place name is hardcoded. */
export function hasVerifiedNeighborhoodLead(title:string,summary:string|undefined,anchor:string):boolean {
 if(!summary||!anchor||anchor.length>64||title.length>300||summary.length>500||quote.test(title)||nonTerritorialAnchor.has(fold(anchor)))return false;
 const sentence=new Intl.Segmenter('ro',{granularity:'sentence'}).segment(summary)[Symbol.iterator]().next().value?.segment.trim();
 if(!sentence||!/[.!?]$/u.test(sentence)||quote.test(sentence)||disqualifier.test(sentence))return false;
 const site=leadSite.exec(sentence);
 if(!site?.groups?.site)return false;
 // The exact same named facility must be present in the headline. Do not join
 // unrelated paragraphs merely because they share a neighborhood.
 const titleName=new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}])${escape(fold(site.groups.site))}${placeBoundary}`,'u');
 const headline=fold(title),name=titleName.exec(headline);
 if(!name)return false;
 // A separately located namesake in the headline is not the lead's facility.
 // Only refine headlines without a competing attached locator; directly
 // located headlines already have their own event-scope proof path.
 if(/^\s+(?:din|in|de la)\s+/u.test(headline.slice(name.index+name[0].length)))return false;
 const afterSite=sentence.slice(site[0].length);
 const place=new RegExp(String.raw`^${escape(fold(anchor))}${placeBoundary}`,'u').exec(fold(afterSite));
 if(!place)return false;
 // Work on the folded string so diacritics and case do not change offsets.
 const statement=fold(afterSite).slice(place[0].length);
 return presentDevelopment.test(statement);
}
