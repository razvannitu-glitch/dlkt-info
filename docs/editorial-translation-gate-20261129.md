# Editorial translation admission gate (source-only candidate)

Base: 3e0f49445f82c329d9fd6d38e16cfe87ce38f6c4. This increment introduces a server-only, provider-independent admission and response-correlation module for exact reviewed publication titles and existing excerpts. It is not wired to public routes, storage, acquisition, or a provider. No source-specific translation grant is issued. No full article bodies, account data, or legal documents enter the projection contract.

A trusted internal registry must supply exact identity/content-bound, field-specific transmission and publication approvals, item-level language evidence, review/expiry and translator version. The deterministic key partitions the cache by these inputs and the target locale; provider payloads contain only the authorized original fields and languages. A response must correlate to the current grant and revision and cannot add fields, masquerade unchanged text as a translation, or replace original records. An expired or revoked grant fails closed on revalidation. Syntactic output checks do not certify meaning or language; actual review, budget/rate limits, durable cache, provider terms and rights decisions are still required before activation.

Vercel environment variable names/targets were inspected without decrypting credentials; no translation-provider configuration was found at this checkpoint. This is a dependency and rights hold, not a live translation claim. No new provider spend, schema, CSS, routes, source registry, auth, billing or production changes. Tests are synthetic and do not establish native linguistic or live provider acceptance.

Run the existing canonical generator and exact integrated release gates. Import verified generated files and pin only after independent verification. Do not merge this source-only candidate or bypass release gates.


## Continuation contract — 2 December 2026

This repairs the existing PR #131 source-only draft. Integration parents are current main 2545064740215b06d0188365aed3aebeed30b70b first, and the original draft 3993b6b8dcd0a3c041f5c92c9af930b03e5b82a9 second. Only this record, source/src/iceo/editorial-translation.ts and source/tests/editorial-translation.test.mjs are authored in this slice. No historical public assets, manifests or source pins are imported. The existing canonical generator must produce fresh integrity output; root independently verifies and imports that output before updating the existing draft.

The user's product outcome remains selected-language reading of every available news item, irrespective of source country or source language, preserving the original and identifying translation. The current platform catalog has 30 target locales, not every world language. This repair does not fulfill the complete product outcome. It fixes two concrete limitations in the old gate: local-news originals were excluded, and all unchanged fields were rejected even when an exact name or identifier should remain unchanged.

C1. Normalize both validated NewsStorySource kinds, plus the compatible bare EvidenceCard input, into a separate immutable public reference. Global inputs must pass the existing strict archive identity/content validation and current source policy. Local inputs must pass the existing city/feed/article validation. Bind kind, ID, identity, URL, city, revision and content digest. Global revision is contentHash; local revision is the checked feed documentHash and a separate canonical digest binds the individual article's exact public wording and provenance. Tests must reject substituted IDs, hashes, local title/summary/city, private fields, unknown sources and expired originals.

C2. Prepare only explicitly approved original title and existing summary. A local card's generated missing-excerpt fallback is never an editorial translation input. Trusted grants remain field-specific, source/revision/target/translator-bound and expiring. No new real grants are issued. Tests must cover missing/duplicate/extra fields, false approvals, unknown targets, wrong target, version and rights revision, invalid timestamps, immutable originals and minimal provider input for both kinds.

C3. A response declares an explicit outcome for every requested field. A changed field cannot be marked unchanged; an unchanged field cannot be presented as a completed translation. Exact unchanged wording requires both an explicit provider outcome and a separately resolved trusted human-review record, bound to request key, field, output digest, reviewer, decision, reason and current validity. Provider or browser data cannot supply that authority. Allowed review reasons are proper-name and identifier; this module does not issue or authenticate reviews. Tests must reject replay, duplicate/extraneous reviews, future/expired reviews, wrong bytes and embedded provider approvals. The returned projection preserves per-field outcomes and review IDs and expires no later than its source, grant or review.

C4. Existing strict compilation, all source/packaging tests, canonical generation and exact final-head verification remain gates. Tests in this slice are synthetic mechanics tests, including synthetic permissions for fixture data. They do not measure translation quality, demonstrate a real provider call or establish native linguistic acceptance. Independent review, generated output import and current CI evidence remain separate.

Resource boundary: one canonical generation after source completion and only a correction justified by a concrete failure. Zero translation/model calls, credentials, account creation, provider activation, source acquisition, database changes, runtime routes, public UI or publication. Existing PR #161 weather/classification work is independent.

## Existing integration points and remaining full-flow work

The actual server resolver is createNewsCorpusStore(...).lookup({id, revision, cityId?}, epoch?) in source/src/iceo/news-corpus-store.ts. It searches exact versions in still-valid committed corpus epochs through dlkt_info_find_news_corpus_article. A future route must resolve public IDs with that capability; never accept arbitrary browser text or outbound URLs. Lookup deliberately caches only concurrent work, because an article's presence in a currently valid committed epoch must be checked again.

The normalizer here cannot establish database membership by itself. A future route must perform current lookup and current grant resolution before every provider dispatch and cached projection read. It must revalidate after asynchronous work and reject stale locale/revision responses. Do not copy projections into originals, Saved records or source receipts. Related-source rows, later updates and local cards must use the same presentation controller; source-language filtering must remain separate from reading language.

source/src/iceo/daily-cache.ts uses an evictable Vercel runtime cache without compare-and-swap. It is not a durable cost cap or global exactly-once guarantee. source/src/http/private-snapshot-cache.ts is process memory only. Existing operational-ledger/storage.ts has private Blob create and conditional compare-and-swap primitives which may be reused only with an authorized, verified store and separate translation paths. No store availability or financial reservation service is asserted here. No translation budget ledger has been added. Provider dispatch remains blocked without a persistent reservation/deduplication strategy and independently configured provider quotas.

Required complete-flow work still includes the real service account/credentials, approved provider configuration and cost ceiling, rights registry, rate limits, durable cached projections, failure/unknown-cost accounting, route, shared UI controller, original/translated attribution, and real-input provider/browser/linguistic acceptance. A source-only passing CI result must not be reported as live translation.

## Provider evidence reviewed on 2 December 2026

Google Cloud Translation Basic v2 is a feasible, unconnected candidate. The official REST reference specifies POST https://translation.googleapis.com/language/translate/v2 with q, target, optional source, format and model; use explicit format=text and model=nmt. The provider array must match the requested field count and order. Omitted source enables provider detection; publisher-edition provenance alone is not per-item language evidence. The official API-key authentication page demonstrates x-goog-api-key for this exact endpoint, avoiding credentials in URL query strings.

Official NMT language coverage includes all current 30 DLKT locales. Map zh-Hans to zh-CN and zh-Hant to zh-TW; fil and he are accepted directly. Other current codes, including fa and ur, remain unchanged. The source and target must remain in separate fields. Source/target support is not proof of semantic correctness.

Google's published NMT tier currently supplies a monthly credit covering the first 500,000 code points, shared between Basic and Advanced, followed by 20 USD per million input code points at the relevant tier. Count code points, including whitespace, rather than UTF-16 units or bytes. Do not assume credit remains unused. Basic's maximum request size is 100 KB with at most 128 strings; the provider recommends small requests of about 5,000 code points or less. Daily character quota is unlimited by default and must be lowered deliberately. Failed or timed-out calls do not prove zero billing.

Provider setup requires a Google Cloud project, billing, enabled API and authenticated credentials. Root rechecked current Vercel environment variable names without decrypting values and found no translation/AI provider variable names. This is a configuration dependency, not permission to create a paid account.

Google attribution and machine-translation markup rules are part of activation acceptance. Its data-usage FAQ states submitted content is not used to train translation models; global Basic endpoints cannot be configured to keep processing inside a chosen region. No provider terms acceptance, production credential or data-location decision is recorded by this code change.

Primary references:
- https://docs.cloud.google.com/translate/docs/reference/rest/v2/translate
- https://docs.cloud.google.com/translate/docs/languages#nmt
- https://docs.cloud.google.com/docs/authentication/api-keys-use
- https://docs.cloud.google.com/translate/docs/setup
- https://cloud.google.com/products/translate/pricing
- https://docs.cloud.google.com/translate/quotas
- https://docs.cloud.google.com/translate/attribution
- https://docs.cloud.google.com/translate/markup
- https://docs.cloud.google.com/translate/data-usage

Buletin de Bucuresti's primary terms, last updated 6 October 2026, currently declare CC BY 4.0. That is a candidate for a bounded pilot of its own admitted title/excerpt fields with existing author/source/license credit and a modification notice, not a blanket grant for all publishers or third-party assets. The source was read at https://buletin.de/bucuresti/termeni-si-conditii/ and the license at https://creativecommons.org/licenses/by/4.0/. This repair issues no permission or approval record.

## Verification status before generation

Authored source and tests only. Canonical run, generated output import, independent review and exact final-head release results are pending and must be recorded using their real commit and run identities. No live translation, publication or provider bill is claimed.
