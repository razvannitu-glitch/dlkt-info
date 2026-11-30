# ProSport handball classification correction

## User-visible failure and exact cause

On 2026-11-30 the owner reported the SCM Poli Timisoara / Lovcen EHF European Cup article under Other topics, immediately above Craiova-Dinamo under Sport. Public /api/iceo generated at 2026-11-30T16:42:50.614Z contains both exact originals and valid URL-bound publisher metadata. The handball original carries Alte Sporturi and Handbal; the football original carries Fotbal Intern and Superliga. Both retain news-unclassified acquisition provenance.

At main db3a13a99797c48971426d9da34c0f81bf149b46 only Fotbal Intern, Liga 1 and Superliga are mapped as reviewed publisher section labels. The handball sections are dropped by the classification projection; this exact headline does not contain a recognized sport term, so it reaches null. The prior ProSport tests explicitly covered only those three football labels. Source verification and passing software tests did not establish complete editorial classification coverage.

## Outcome and boundaries

Classify both observed originals as Sport using their existing bound publisher sections. Repair the shared category projection used by the public modules, server pages, filters, counts and exact-revision corpus lookup. Keep the original titles, dates, URLs, identities, material hashes, acquisition source IDs and stored corpus digest unchanged. No publisher/domain default, team-name exception, generic qualification keyword, translation, source activation, database rewrite, schema, style, schedule or dependency change.

The mapping adds only Alte Sporturi and Handbal to the existing section-only table. Keywords and URL paths do not inherit the new mapping. Existing conflicting and unbound metadata rules remain intact. The page/source cursor ordering version advances from r8 to r9 because a category change moves article offsets; the persisted corpus order version stays unchanged.

## Acceptance contract

C1: Both untouched production records are valid and classify as Sport with publisher-metadata basis in compiled and public reader modules. No evidence field changes.

C2: Each reviewed new section works independently and in a hierarchy. Missing or unbound metadata, section-only labels appearing only in keywords, and conflicting sport/economy or sport/culture sections cannot manufacture Sport for this headline.

C3: A constructed test epoch containing the unchanged records yields coherent all/Sport/Other pages and counts, preserving the exact corpus digest and article identity. This is controlled integration evidence, not a production database migration.

C4: The real corpus adapter and revision lookup apply the same projection using only existing read operations. The real reader continuation consumes the resulting pages and changes filters consistently.

C5: Correctly signed r8 page and source cursors fail with NEWS_EDITION_EXPIRED before the corpus is read; no mixed-order continuation.

C6: Canonical strict compilation, release integrity/tests, generation and exact final browser QA pass. Independent review examines the actual authored and generated diff.

C7: Hosted identity and actual public readback are verified separately from fixture tests. If the reported original expires from its valid news window, absence cannot be presented as a successful classification.

## Execution scope

One minimal main-based branch; existing canonical generation and release workflows. Independent review is separate from implementation. The raw two-record receipt is source/tests/evidence/prosport-handball-category-20261130.json. Tests use its fixed observation time without changing original publication dates.

Implementation and test results must be reported independently from deployment and observed user behavior. No claim that this bounded correction proves universal semantic understanding or removes every classification anomaly.
