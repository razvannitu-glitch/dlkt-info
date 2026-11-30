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

The classifier first checks whether the original headline expresses a supported primary development. A publication desk is context, not a declaration of primary-subject relevance. A recognized, unambiguous development can supersede an inconsistent desk; matching publisher metadata retains its provenance basis. Without such a development, checked source sections remain usable. Specific legal actions, emergencies and armed conflicts are distinguished from incidental institutional words. Financial results remain Economy; machine learning remains Science & technology; teachers' strikes concern Labour. School activity can be Education. A generic city reference does not establish housing or planning. Planning decisions, commercial housing and social housing are different subjects and must be supported by the reported headline.

The existing reviewed English, French, German, Spanish, Portuguese, Arabic and Japanese headline semantics remain available. The new rules add explicit Romanian headline evidence. These are bounded deterministic rules, not a claim of complete multilingual understanding. Unknown subjects remain null and must remain accessible in the reader.

EvidenceCard may contain bounded articleSubject metadata extracted from the original publisher JSON-LD and tied to the exact article URL. Unbound or invalid metadata is ignored. Publisher sections take precedence over unsupported broad keywords. A headline subject corroborated by the same literal bound article keyword can establish the primary category over a different broad desk. Known section-only labels are reviewed exact labels, not publisher-wide defaults or arbitrary keyword matches. Multiple different precise section categories are a conflict: classification abstains before headline, URL, legacy-hint or care-delivery fallback. An absent or unknown section is a different state. The existing independently stated Retail Medicine care-delivery exception remains available, including on broad business desks, and cannot resolve a verified section conflict.

A single, unambiguous existing category-discovery source ID can provide a compatibility hint for a terse global headline. An explicit news-unclassified marker disables that fallback. Broad world/housing hints and a default business Topic cannot classify an otherwise unknown record. Once quotation exclusion removes the only subject evidence, stale discovery hints, stored topic defaults and specialist-publisher defaults cannot restore it.

Local news is classified from news.title and news.url only. Its legacy news.topic may have been inferred from a summary; that value and the summary are intentionally excluded. Summaries never drive this classifier. Forecast/event record kinds have their existing narrow Weather/Culture context; generic city records receive no automatic housing category.

## General evidence and context rule

Category selection must be supported by the article's checked context. Words found only inside a quotation are not independent headline evidence for any of the 17 categories. Precise bound publisher metadata and actual subject sections remain usable, including for a completely quoted title. Real narrative outside a quote remains eligible for the existing reviewed semantic rules. This preserves medical, economic, political, sporting and other independent subjects while preventing incidental quoted vocabulary from determining the category.

headlineSubjectText supplies one bounded, linear inference projection for the direct taxonomy and legacy discovery/editorial paths. It preserves the original title and material hashes. Straight, typographic English, Romanian/German, French and Japanese quotations are handled with explicit ambiguity boundaries; names, contractions, possessives and numeric inch measurements have separate guards. Unmatched openings, supported nested ambiguity and orphan typographic endings abstain rather than exposing quoted words. Removed quotations introduce a sentence boundary so unrelated fragments cannot form a new matching phrase. These are bounded deterministic rules, not a universal natural-language parser.

Editorial reading and saved-interest recovery use the same remaining narrative, with only a reviewed edition-language marker retained from the optional source URL. They do not turn an article slug, a URL desk or a publisher default into narrative evidence. An unsupported or ambiguous subject stays unclassified and visible to the reader; original source records and user preferences are not rewritten.

Temporal expressions are inference context, not meteorological evidence. The shared case-preserving temporal projection excludes reviewed Romanian era phrases such as 'din vremea' and 'de pe vremea lui', including possessive and demonstrative variants. Independent forecast text remains eligible; a strict forecast or literal-conditions predicate can preserve a weather discovery hint when a temporal phrase is also present. The original source is unchanged. This bounded extension is covered by tests/news-taxonomy-temporal-context.test.mjs and its untouched observed HotNews fixture.

Every category defect must carry an unchanged observed record when available, a regression for the real failure, meaningful positive and negative controls, and agreement across the affected reader/filter/count/continuation projections. A release needs the exact generated modules, normal integrity checks and independent review. Passing tests alone do not prove the original card is correctly categorized in production; that observation is recorded separately. The complete 30 November context and conflict cases are in tests/news-taxonomy-football-context.test.mjs and tests/news-taxonomy-evidence-priority.test.mjs.


## Primary-subject decision, revision 7

The common news-subject-context module records category candidates with a development or context role, an explicit rule and a clause index. It returns resolved, ambiguous or insufficient. Evidence order and duplicate matching rules cannot decide a tie. explainNewsSubject and explainEvidenceSubject expose the decision reason; the established classification APIs remain compatible wrappers. These states are qualitative evidence decisions, not calibrated probabilities.

The supported EN/RO context rules distinguish a reported action from a participant, setting, consequence, history or represented event. A school bus crashing is an accident; the students are participants. A concert fall is an accident; the concert is the setting and admission to hospital a consequence. A newly introduced treatment after a crash concerns Health. A criminal charge after a crash concerns Justice. An explicitly adopted government policy is classified as Politics; a conservation action is Environment. This editorial primary-category choice is separate from recognizing the policy's environmental secondary topic. Software preventing collisions concerns Science & technology, and a film recreating a crash concerns Culture. Actor/action witnesses are non-overlapping: two nearby topical nouns, such as students plus exams or medical plus treatment, do not by themselves establish a development. Causal/history and explicit object complements become secondary only when the independent foreground contains a recognized development. Coordination reuses the same predicate evidence instead of a separate verb list. Negation, prevention and fiction are scoped to the matched predicate, so an asserted collision can survive an earlier negated crash. Directly attached passive or reduced-relative simulation/representation operators retain the same category as the corresponding active construction, without searching arbitrary later text. Generic treatment after an accident remains a consequence; a newly introduced treatment protocol is an independent Health development. Separate competing developments remain ambiguous. Fiction, prevention, simulation and reviewed negation predicates cannot by themselves establish that a physical incident occurred.

The relationships are bounded deterministic patterns (maximum headline 4000 characters and bounded term distances), not a dependency parser or general semantic model. The seven previously reviewed language paths remain compatibility fallbacks. Unsupported wording can remain unclassified or reach those reviewed fallbacks. No article body, summary, URL query, slug, name lookup or new model service is introduced.

Single bound sections remain usable when context is insufficient, including fully quoted headlines. Multiple different recognized bound sections still stop all fallback. A narrative containing the same bound subject keyword can correct a broader desk, such as a cinema subject published under Science. Unbound keywords cannot provide that corroboration. Existing quote, temporal and source-binding protections remain intact. Incidental clothing compounds such as sports shoes do not supply a sport subject or restore a stale discovery/interest hint. Editorial priority signals also consume the quotation-safe narrative.

The public 17-category reader and its filter/count/API projections continue to use newsCategory. Legacy discovery and interest recovery consume the same new context decision before their compatibility rules. The 20 legacy discovery categories are coarser and not invertible: for example, an accident projects to the existing weather discovery bucket and a judicial event to public-affairs, while the public reader keeps the precise IPTC category. This projection does not rewrite an original source ID, topic or saved preference. Unknown news-unclassified discovery cards retain their previous legacy boundary.

Taxonomy revision 8 and country-order revision r13 distinguish this projection from previous cursor offsets. Old signed cursors expire through the existing edition-restart mechanism. Candidate validation still recalculates the discovery category; stale candidates may be rejected and replaced by normal collection, without editing their provenance or weakening validation.

The source of the design distinction is AP Classification Metadata (https://api.ap.org/media/v/docs/AP_Classification_Metadata.htm), AP Content Metadata Fields (https://api.ap.org/media/v/docs/Content_Metadata_Fields.htm) and IPTC NewsML-G2 Guidelines sections 23.5.3 and 23.6 (https://www.iptc.org/std/NewsML-G2/guidelines/), checked 2026-11-30. These documents distinguish contextual subject identification, primary editorial relevance and confidence; they are references, not integrated services.

tests/news-primary-subject.test.mjs preserves eight selected public originals, checks their material hashes and exercises primary/secondary context, competing developments, publisher metadata, counterfactual URLs/hints, 17 category anchors, compiled/public parity, stream totals and real two-page API/reader continuation. The targeted originals and explicitly synthetic controls are not a representative accuracy measurement. Actual production category observation and exact release evidence belong in the canonical X-01 record.

## Compatibility and boundary

NEWS_CATEGORIES, isNewsCategoryId and newsCategoryLabel provide the reader contract. classifyEvidenceCard and classifyLocalCard expose the category and its basis; newsCategory returns the ID or null. classifyNewsSubject is the shared headline/URL entry point.

legacyCategoryToNewsCategory is a DLKT compatibility projection, not an official IPTC mapping. It never rewrites stored preferences, old topic IDs, source IDs, titles, summaries, identity, content hashes or provenance. Ambiguous work-education and other values remain unmapped. The classifier never defaults an unknown story to Economy.

The module does not select or hide articles, change acquisition, translate headlines, alter locale selection, reorder cards, modify photos or change styles. Reader ordering and filtering are separate consumers.

## Regression coverage

The dedicated tests cover the exact 17 codes, canonical URIs, reader labels, Retail Medicine, financial/medical distinctions, school references appearing only in summaries, geographic-only headlines, publisher sections versus slugs, multilingual fallback, identity preservation and invalid inputs. Classification remains an editorial inference; ambiguous headlines should remain unclassified rather than acquiring a confident but unsupported topic.

## Post-promotion relation acceptance (2026-11-30)

The shared context layer also recognizes predicate-to-object developments: becoming a saint or an explicit canonization/beatification procedure is a religious subject, while proposing or introducing an insurance plan/product is an economic subject. The latter requires a bounded predicate-object relationship; an insurance word or commissioner title alone does not override legislation or an actual incident. The insured hazard and biographical illness do not themselves establish a competing reported event.

The conditional possibility of sainthood remains conditional source text. Rejected recognition is still a religious procedure. A hospital named after a saint is not religious evidence. Representation in a creative work stays context; independent clinical or physical-hazard developments remain primary and competing developments stay ambiguous in either order. The new rules have no article, person, publisher, location, source-ID or hash exceptions.

Two unchanged public originals observed on release afce4c8db93fca29b8c15b8f1b871c6f9dd753f8 are preserved separately in tests/evidence/primary-subject-relations-observation-20261130.json. Their medical-history and insured-risk misclassifications were observed in the complete public Health and Accident filters. Their separate controlled epoch checks badge/filter/count agreement, exclusion from their former categories and immutable source digests. Both r11 and r12 signed cursors expire under r13. This targeted acceptance is not a population accuracy estimate.
