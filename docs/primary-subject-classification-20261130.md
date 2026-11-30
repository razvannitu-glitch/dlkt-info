# DLKT primary-subject classification contract

Base source: razvannitu-glitch/dlkt-info main 00ace3c86361c1ca5ae573f71eea95294558847a, tree eb7a1d285e20930784c31c6d20b3e0d87efda17d. User authorizes correction and normal controlled release. Root is the sole writer and publisher. No shell is used.

Objective: select the reported primary subject using explicit context and traceable evidence, instead of allowing an incidental term or an unrelated publishing desk to silently determine the category.

Research basis (checked 2026-11-30): AP Classification Metadata https://api.ap.org/media/v/docs/AP_Classification_Metadata.htm documents knowledge-graph plus context-aware semantic rules. AP Content Metadata Fields https://api.ap.org/media/v/docs/Content_Metadata_Fields.htm separates editorial primary-subject relevance from machine tags. IPTC NewsML-G2 Guidelines sections23.5.3 and23.6 https://www.iptc.org/std/NewsML-G2/guidelines/ distinguish confidence, relevance and derivation. TextRazor https://www.textrazor.com/classification describes multiple category candidates. These are design references, not integrations or claims about Google News/BBC current internals.

Acceptance fixed before implementation verification:
A1. The unchanged observed STB accident, concert fall and school-bus crash classify as Disasters & accidents. The first two were actually seen under Health in production at23:36 Bucharest on30November. For the third, current UI misclassification is not yet asserted.
A2. Medical follow-up, collision-prevention software, fictional crash production, sporting injury context, judicial action after a crash, school curriculum, employment action, financial reporting and weather risk retain their primary subject. Counterexamples are explicitly synthetic.
A3. Context evidence is collected before a decision. Competing primary developments produce an explicit ambiguous state. A tie cannot be resolved by rule order, a legacy hint, a person name or default publisher.
A4. Bound articleSection is publishing context, not a declaration of primary-subject relevance. A recognized, supported primary development or corroborated headline+bound keyword can supersede an inconsistent desk. Bound conflicting sections without an unambiguous declared primary subject remain ambiguous under the existing conservative contract.
A5. Existing17IPTC identifiers, quote/temporal guards, URL/source binding, original fields/hashes, privacy boundaries, stored preferences and source acquisition/rights remain unchanged. No summaries, bodies, slugs or URL queries become classification evidence. No CSS, database migration, new service, model calls, grants, secrets or paid subscriptions.
A6. Compiled and public modules agree. One canonical category feeds stream badges/filter/count, server pages and continuation. New order version invalidates old cursors; controlled fixture follows at least two pages without loss or duplication.
A7. Required exact-head release verification, independent authored/generated review, integrity pin/manifest, offline browser and public boundary checks pass before controlled promotion; report actual production category observation separately from CI.

Finite boundary: one contextual implementation, at most three authored CI generations for demonstrated failures, one final release candidate and one staged production deployment if authorized gates pass. Existing workflows and canonical X-01 registry are reused. Tests measure this scope, not universal accuracy. The unchanged public eight-record observation is a targeted regression set, not a random sample. No fabricated numeric confidence or zero-error guarantee.

Knowledge layer: immutable source identities and current17category vocabulary. Trust layer: bounded role evidence and explicit resolved/ambiguous/insufficient states, independently reviewed. Action layer: existing GitHub CI/Vercel staged release with readback; no new runtime external action.
