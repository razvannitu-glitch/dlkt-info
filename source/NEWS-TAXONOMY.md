# News taxonomy

## Vocabulary and attribution

DLKT uses the 17 top-level concepts of IPTC Media Topics, checked on 2026-11-22 against the official English (en-US) tree dated 2026-10-16:

https://www.iptc.org/std/NewsCodes/treeview/mediatopic/mediatopic-en-US.html

Scheme and canonical concept identifiers: http://cv.iptc.org/newscodes/mediatopic/

Standard overview: https://iptc.org/standards/media-topics/

The concept names and identifiers are © IPTC and licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/

The exact IPTC English names are kept in iptcLabel. Short reader labels and Romanian translations are DLKT editorial labels, not official Romanian IPTC translations. The canonical HTTP identifier is not a content-fetch endpoint. No network lookup is needed at runtime.

## Classification policy

This module supplies a DLKT classifier over the standard vocabulary; IPTC does not provide or endorse these classification decisions.

An explicit publisher subject section is an exact URL path segment, excluding the final article slug. Geographic sections such as world, international, cities and country names are not treated as subjects. URL query strings never provide a subject. For DW /slug/a-ID and The Hindu /slug/articleID.ece URLs, including their already admitted bare-host and www aliases, the segment before the terminal article identifier is also excluded because it is the article slug. The legacy semantic fallback receives only the publisher origin and the existing edition-language prefix, so it cannot reinterpret an excluded slug or a generic world/city desk as a subject. A specifically identified care-delivery headline, Retail Medicine, remains Health even on a broad business desk.

Where a publisher does not provide a subject section, the classifier uses the original headline. Specific legal actions, emergencies and armed conflicts take precedence over incidental institutional words. Financial results remain Economy; machine learning remains Science & technology; teachers' strikes concern Labour. School activity can be Education. A generic city reference does not establish housing or planning. Planning decisions, commercial housing and social housing are different subjects and must be supported by the reported headline.

The existing reviewed English, French, German, Spanish, Portuguese, Arabic and Japanese headline semantics remain available. The new rules add explicit Romanian headline evidence. These are bounded deterministic rules, not a claim of complete multilingual understanding. Unknown subjects remain null and must remain accessible in the reader.

EvidenceCard may contain bounded articleSubject metadata extracted from the original publisher JSON-LD and tied to the exact article URL. Unbound or invalid metadata is ignored. Precise publisher sections take precedence over broad keywords. Known section-only labels are reviewed exact labels, not publisher-wide defaults or arbitrary keyword matches. Multiple different precise section categories are a conflict: classification abstains before headline, URL, legacy-hint or care-delivery fallback. An absent or unknown section is a different state. The existing independently stated Retail Medicine care-delivery exception remains available, including on broad business desks, and cannot resolve a verified section conflict.

A single, unambiguous existing category-discovery source ID can provide a compatibility hint for a terse global headline. An explicit news-unclassified marker disables that fallback. Broad world/housing hints and a default business Topic cannot classify an otherwise unknown record. Once quotation exclusion removes the only subject evidence, stale discovery hints, stored topic defaults and specialist-publisher defaults cannot restore it.

Local news is classified from news.title and news.url only. Its legacy news.topic may have been inferred from a summary; that value and the summary are intentionally excluded. Summaries never drive this classifier. Forecast/event record kinds have their existing narrow Weather/Culture context; generic city records receive no automatic housing category.

## General evidence and context rule

Category selection must be supported by the article's checked context. Words found only inside a quotation are not independent headline evidence for any of the 17 categories. Precise bound publisher metadata and actual subject sections remain usable, including for a completely quoted title. Real narrative outside a quote remains eligible for the existing reviewed semantic rules. This preserves medical, economic, political, sporting and other independent subjects while preventing incidental quoted vocabulary from determining the category.

headlineSubjectText supplies one bounded, linear inference projection for the direct taxonomy and legacy discovery/editorial paths. It preserves the original title and material hashes. Straight, typographic English, Romanian/German, French and Japanese quotations are handled with explicit ambiguity boundaries; names, contractions, possessives and numeric inch measurements have separate guards. Unmatched openings, supported nested ambiguity and orphan typographic endings abstain rather than exposing quoted words. Removed quotations introduce a sentence boundary so unrelated fragments cannot form a new matching phrase. These are bounded deterministic rules, not a universal natural-language parser.

Editorial reading and saved-interest recovery use the same remaining narrative, with only a reviewed edition-language marker retained from the optional source URL. They do not turn an article slug, a URL desk or a publisher default into narrative evidence. An unsupported or ambiguous subject stays unclassified and visible to the reader; original source records and user preferences are not rewritten.

Temporal expressions are inference context, not meteorological evidence. The shared case-preserving temporal projection excludes reviewed Romanian era phrases such as 'din vremea' and 'de pe vremea lui', including possessive and demonstrative variants. Independent forecast text remains eligible; a strict forecast or literal-conditions predicate can preserve a weather discovery hint when a temporal phrase is also present. The original source is unchanged. This bounded extension is covered by tests/news-taxonomy-temporal-context.test.mjs and its untouched observed HotNews fixture.

Every category defect must carry an unchanged observed record when available, a regression for the real failure, meaningful positive and negative controls, and agreement across the affected reader/filter/count/continuation projections. A release needs the exact generated modules, normal integrity checks and independent review. Passing tests alone do not prove the original card is correctly categorized in production; that observation is recorded separately. The complete 30 November context and conflict cases are in tests/news-taxonomy-football-context.test.mjs and tests/news-taxonomy-evidence-priority.test.mjs.

## Compatibility and boundary

NEWS_CATEGORIES, isNewsCategoryId and newsCategoryLabel provide the reader contract. classifyEvidenceCard and classifyLocalCard expose the category and its basis; newsCategory returns the ID or null. classifyNewsSubject is the shared headline/URL entry point.

legacyCategoryToNewsCategory is a DLKT compatibility projection, not an official IPTC mapping. It never rewrites stored preferences, old topic IDs, source IDs, titles, summaries, identity, content hashes or provenance. Ambiguous work-education and other values remain unmapped. The classifier never defaults an unknown story to Economy.

The module does not select or hide articles, change acquisition, translate headlines, alter locale selection, reorder cards, modify photos or change styles. Reader ordering and filtering are separate consumers.

## Regression coverage

The dedicated tests cover the exact 17 codes, canonical URIs, reader labels, Retail Medicine, financial/medical distinctions, school references appearing only in summaries, geographic-only headlines, publisher sections versus slugs, multilingual fallback, identity preservation and invalid inputs. Classification remains an editorial inference; ambiguous headlines should remain unclassified rather than acquiring a confident but unsupported topic.
