# DLKT INFO — source-preserving duplicate reduction, 2026-11-30

Canonical baseline: razvannitu-glitch/dlkt-info main 93bf6c1de77a9a0a7ab1e384b51286faef03a96d.

Observed public defect: the morning reader showed separate CNA and The Straits Times cards for "Death toll from Myanmar weekend airstrikes rises to 50" / "Death toll from Myanmar weekend air strikes rises to 50". These are source headlines, not independently verified event facts. The exact fallback excludes their short wording and compound spelling. Code inspection also found inconsistent Latin-diacritic normalization between local and global grouping.

Acceptance fixed before remote implementation:
1. Observed originals and bounded reported-total paraphrases yield one attributed card. Required key: printed place, explicit reporting period, incident noun, absolute count, geographic metadata, excerpt and existing fixed 48-hour window. No news-specific name, amount or URL in the rule.
2. Changed count/place/period/incident, negation, uncertainty, relative increase, retrospective or additional event, missing discriminator, incompatible excerpt and time window remain separate. An intermediate headline cannot bridge different totals.
3. Local/global and local/local orthographic variants use common Latin folding. Different towns, numbers, negation and excerpts remain separate. Original titles, dates, URLs, IDs, publisher labels and attribution stay intact.
4. Whole-edition grouping precedes pagination. All sources remain accessible through existing continuation. Reordering/representative replacement preserves identity. Previous page/source offsets expire through an ordering-version bump.
5. Strict TypeScript, existing release/browser gates, independent raw-change review and exact deployment read-back. Confirm actual public grouped behavior after deployment.

Bound: root sole remote writer; existing GitHub workflows only; no terminal, paid/model calls, DB mutation or provider configuration. Two implementation correction cycles unless a concrete failed gate justifies a documented repair. Public sampling: 84 originals, not a whole-feed recall estimate.

Knowledge: publisher metadata and source links. Trust: no inferred facts inserted or false consensus. Action: existing reader/source links; account/payment actions inapplicable.

Limit: a reusable reported-total family plus orthographic correction, not universal semantic/multilingual deduplication. The observed rugby pair lacks a reviewed match/competition identity and is outside this patch. No zero-duplicate guarantee.

Review refinement: relative 'overnight' labels can mean consecutive nights within one 48-hour window. The candidate now excludes that label and adds the two-day negative regression, without inventing the incident date from publication time. Initial generation passed all new behavior tests but exposed two old ordering-version assertions; both now assert the exact r8 contract, while old signed r7 offsets are explicitly rejected. No gate was removed or weakened.
