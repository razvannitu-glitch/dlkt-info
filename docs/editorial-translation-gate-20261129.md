# Editorial reading in the selected language

## Scope and evidence status

This continues the existing draft PR #131. The product goal is readable news in the reader's selected language, independent of the publisher's country or edition language. This implementation covers the 30 target locales already offered by the application and only the admitted original title and existing excerpt. It does not acquire full article bodies, rewrite sources, translate private account data or assert coverage of every world language.

The earlier three-file admission repair was independently reviewed and canonically generated on c9e886766c8eac95c37f35ad63e81d93a60e18ce, after integration with weather/security candidate 0920d94d01426da3d8a47e032199eae111d077ed. That run (46924317714, job 143614645320) passed 91 packaging and 2,928 source tests with zero dependency audit vulnerabilities. Its verified import is 9533022f0e0183e2da02cbbb098afcee15515bd7, tree 54b3ec46c71219927403996c131dd1cd8fca284a. The runtime continuation descends from that imported checkpoint. The old draft's history is retained through the preceding integration ancestry.

Those results do not validate the later runtime modules. The new implementation has synthetic acceptance suites for admission, configuration, registry, atomic store, Google adapter, service, endpoint, controller and DOM projection. The exact final integrated head must pass strict compilation, all existing tests, independent review, canonical generation, generated-file readback and release gates. Final run/export identities belong in PR #131's current verification evidence. Authored tests or an old run are not evidence that the new code passed.

All activation defaults are disabled. No provider credential, Google Cloud project, billing account, real source grant, production rights object, translation budget or paid request was created by this change. Current Vercel environment variable names were checked without decrypting values; root found no translation/AI provider variable names. Synthetic fixture records are test data and confer no authority.

## Acceptance contract

C1. Both validated NewsStorySource kinds enter one immutable public projection contract. Global identity and revision must satisfy the existing archive/content-hash validation. Local identity includes city/feed/article validation; its revision remains the checked feed documentHash, and a separate canonical digest binds the individual title, actual excerpt and original provenance. A card's generated missing-excerpt fallback is never an editorial input. The original source, byline, publisher, license, URL and public record remain unchanged.

C2. The browser sends identifiers only: exact id, revision, optional city and epoch, and one canonical target locale. The server resolves membership through createNewsCorpusStore(...).lookup({id, revision, cityId?}, epoch?). This existing resolver searches currently valid committed corpus epochs and shares only concurrent lookup work, not completed membership results. Arbitrary browser text, outbound URLs, provider endpoints, models, languages outside the shipped catalog and grant data are rejected.

C3. A pinned, trusted private registry must authorize the exact source reference, field set, target, translator version and validity period. Transmission and publication are distinct required approvals. Known-language evidence must be canonical and item-specific. Explicit detection requires a different exact grant shape with sourceMode=detect and detectionApproved=true; und, mul and zxx do not become known-language evidence. Publisher-edition language is never substituted for item-level language.

C4. Every output field declares translated, original or unchanged. A transformed field cannot use the original's normalized wording and cannot claim translation into the same detected/known language. An exact detected field already in the target language is labelled original and preserves the exact original bytes. Cross-language unchanged names/identifiers require a separately resolved, current human review tied to the request key, field, output digest, reviewer and reason. A provider response or browser request cannot create that authority. Per-field language detection is provider evidence, not proof of semantic correctness.

C5. Source membership and registry authority are checked before dispatch, after the provider response, after cache commit and on each cache read. Any changed identity/revision, unavailable epoch, revoked registry pin or expired grant stops publication. The grant key separates all exact source and policy inputs. A private stored provider candidate is not a publication receipt. An unchanged candidate awaiting review can be reused after a real current review without making another provider call.

C6. Persistent create/CAS reservation precedes every provider attempt. No reservation means no dispatch. Concurrent requests for one key have one owner; others receive pending. Failed, timed-out, abandoned or otherwise uncertain attempts retain their debit and cannot be taken over or retried automatically. A post-CAS deadline check and a final service check prevent slow storage/revalidation from granting late dispatch.

C7. The view requests work only after a click. It keeps the original available, cancels requests on context changes/disposal, rejects wrong-context and late responses, clears expired projections, renders only textContent, and sets per-field machine-translation language plus correct direction. Feedback copy exists for all 30 current locales. Machine results require the official badge/notice integration. No CSS or typography change is included.

C8. Missing configuration, real authority, corpus resolver or durable CAS leaves original reading available and makes translation unavailable. Fixture coverage must include both source kinds, all target mappings, mixed-language fields, negative/ambiguous outcomes, source/rights revocation during asynchronous work, cache tampering, concurrent budget limits, UTC rollover, cancellation after the request body and provider errors. Live linguistic quality, actual provider serialization, rendered browser layout and account-specific limits remain separate acceptance work.

## Modules and data flow

source/src/iceo/editorial-translation.ts normalizes sources, prepares exact approved input and accepts correlated projections. The browser-safe editorial-translation-contracts.ts owns strict identity/query/reply validation and fixed route/marker/error constants. Input bounds remain title 4,000 and summary 1,000 UTF-16 units, with at most 5,000 input code points; output expansion is separately bounded to 12,000 and 4,000 units. The provider and public response bodies have a 65,536-byte cap. These are rejection boundaries, not promises that every input will be translated.

editorial-translation-configuration.ts validates explicit activation, credentials, the single project budget identity, registry pin, origin allowlist and finite limits. editorial-translation-registry.ts is read-only and validates the exact pinned private record, provider approval, project/budget/instance binding and expiry. It never issues permissions or reviews.

editorial-translation-store.ts uses the existing OperationalLedgerStorage interface and VercelBlobOperationalLedgerStorage implementation: private reads without cache, create-if-absent, and conditional compare-and-swap. It adds translation-specific data under the existing adapter, not a second storage service. Evictable daily-cache.ts and process-only private-snapshot-cache.ts are deliberately not cost authorities.

editorial-translation-google.ts uses only the fixed Basic v2 endpoint, header-only credential, format=text and model=nmt. It accepts a bounded exact response array in field order, requires the requested model response, permits detectedSourceLanguage only for explicit detection, supports all current target mappings and retains individual detected source languages. It makes no discovery, retry, fallback-provider or separate detection calls. Redirects and credentials/cookies are disallowed. Its 12-second deadline and abort propagation reject eventual output from a provider that ignores cancellation.

editorial-translation-service.ts composes the actual corpus resolver, current rights, atomic store and injected provider. It has a 40-second overall deadline. source/api/news-translate.ts serves only an empty same-origin POST to /api/news-translate with x-dlkt-info-request: editorial-reading-v1 and browser fetch metadata. It validates origin and forwarded host, rejects arbitrary fields/body, emits bounded no-store JSON and propagates both request abortion and unfinished response.close. Completed response closure is not treated as premature cancellation. These origin headers are browser protections, not authentication of a nonbrowser caller.

editorial-translation-browser.ts owns one view-scoped request and a separate DOM projection. The controller's enabled option defaults to false. It never fetches on construction or setContext; load() is explicit. It uses no browser persistent cache and a 45-second client deadline. Both response correlation and exact unchanged/original bytes are checked against the copied context. The i18n/editorial-translation-messages.ts catalog contains only UI feedback, not translated editorial content.

## Durable authority and budget contracts

The rights record is read at dlkt-info/editorial-translation/v1/<instanceId>/rights.json. Its SHA-256 must equal the configured registry pin. Its exact top-level fields are version, instanceId, budgetId, revision, reviewedAt, expiresAt, provider, grants and unchangedReviews. The provider record names google-basic-v2-nmt, the actual project and approval decision, current dates, and explicit transmissionApproved, billingApproved and storageApproved values. A grant is the exact current core contract. Records contain no API keys. Replacing or removing the pinned record revokes old instances immediately on their next authority check; issuing a new approved record also requires updating the configured pin.

The authoritative ledger and fixed cache buckets are under dlkt-info/editorial-translation-budget/v1/<projectId>/. Changing an application instance UUID does not reset the project's counters or cache claims. The ledger contains version, projectId, budgetId, updatedAt, exact approved limits, counters and charges. Config-only limit changes or budget-ID rotation fail against the existing authoritative record. Missing ledger means disabled, never automatic initialization. editorialTranslationInitialBudget returns an offline provisioning document only; it performs no writes. Never initialize an empty ledger over existing project usage or restore an older ledger as a reset.

Use one authoritative private store and one budget identity for every deployment that can spend against the project. Verify that the real credential belongs to that exact project; syntax checks cannot establish account ownership. Calls made elsewhere with the same project/credential are outside this application's reservation mechanism and require project-level quotas/controls. A deployment must not silently switch to another empty store.

Monthly/daily/minute code points and minute provider dispatches are reserved before sending. UTC boundary reservations conservatively cover every interval that the bounded dispatch/response window could cross, including two months when necessary. These UTC application counters differ from Google's daily quota reset in Pacific time. Failure does not refund usage; uncertainty is counted. Maximum input is measured as Unicode code points including whitespace, not UTF-16 length or response bytes.

minuteReads and monthlyReads limit admitted reading requests. They are not counts of Blob operations and are not an infrastructure spending ceiling. Even a denied valid request can read the registry and ledger before refusal. A public nonbrowser caller can forge same-origin metadata. Application functions, rejected requests, cache reads and CAS contention can therefore still incur platform/storage costs. Real edge traffic controls, account-specific platform limits/alerts and an agreed incident shutdown path must be configured and tested before activation. No total-storage price or hard infrastructure cap is claimed.

Cache storage uses 32 fixed buckets, each with at most eight live entries and bounded serialized size. Live entries are not evicted to allow duplicate paid work. Expired entries are removed during a later write. No periodic collector or new service is introduced. Logical record bounds do not establish the provider's retained-version billing behavior or a total storage bill. Unknown crashed attempts remain unavailable until their authorization expires; reliability is conservative at the expense of immediate retry.

## Required configuration

No values below are provisioned by this draft. Enabled must be exactly 1; absent/0 is disabled and any incomplete/invalid activation is blocked. Limits are explicit positive integers; the code checks consistency and upper bounds. The approved operational values must be established from the real account and intended usage, not from fixture defaults.

~~~text
DLKT_INFO_TRANSLATION_ENABLED
DLKT_INFO_TRANSLATION_INSTANCE_ID
DLKT_INFO_TRANSLATION_BUDGET_ID
DLKT_INFO_TRANSLATION_PROJECT_ID
DLKT_INFO_TRANSLATION_REGISTRY_SHA256
DLKT_INFO_TRANSLATION_PROVIDER_APPROVAL_ID
DLKT_INFO_TRANSLATION_GOOGLE_API_KEY
DLKT_INFO_TRANSLATION_DAILY_CODEPOINT_LIMIT
DLKT_INFO_TRANSLATION_MONTHLY_CODEPOINT_LIMIT
DLKT_INFO_TRANSLATION_MINUTE_CODEPOINT_LIMIT
DLKT_INFO_TRANSLATION_MINUTE_PROVIDER_REQUEST_LIMIT
DLKT_INFO_TRANSLATION_MINUTE_READ_LIMIT
DLKT_INFO_TRANSLATION_MONTHLY_READ_LIMIT
DLKT_INFO_TRANSLATION_ALLOWED_ORIGINS
DLKT_INFO_TRANSLATION_STORE_ID + VERCEL_OIDC_TOKEN
  or DLKT_INFO_TRANSLATION_BLOB_TOKEN
~~~

Existing NewsCorpusStore configuration must also resolve committed source versions. A syntactically valid key is not proof of API enablement, billing approval, quota configuration, project binding or storage CAS availability. No credential may be placed in browser assets, query strings, diagnostics or published fixture evidence.

## Renderer hook and packaging coordination

The reader writer must use the current actual public source for every global/local card, detail view and related-source rendering path. Set originalFields from the admitted title and real summary; never use a generated local fallback as summary. Pass the current epoch when known. A language change or content revision change resets the context; renderer removal disposes both the view and controller. Reading language remains separate from source-language filters.

~~~ts
const controller = createEditorialTranslationController({enabled: readingEnabled});
controller.setContext({
  query: {id, revision, cityId, epoch, targetLanguage: locale},
  originalFields: {title, ...(summary === undefined ? {} : {summary})},
});
const removeView = mountEditorialTranslationView(translationContainer, controller, {
  locale,
  branding: {badgeUrl: officialBadgePath, noticeUrl: translationNoticePath},
});
// The mounted button calls load(). Do not call it while rendering a card.
const dispose = (): void => {
  removeView();
  controller.dispose();
};
~~~

translationContainer is a dedicated sibling of the original source content. The helper adds DOM elements and does not change original nodes, CSS, saved records, attribution, source links or publisher metadata. Each translated field receives lang=<target>-x-mtfrom-<its source language> and direction for the target; reviewed unchanged fields keep their source language and automatic direction. Results are withheld if branding configuration is missing, and an observed badge load failure clears the result.

The coordinated public mappings are .build/src/iceo/editorial-translation-contracts.js to public/editorial-translation-contracts.js; .build/src/iceo/editorial-translation-browser.js to public/editorial-translation-browser.js; and .build/src/i18n/editorial-translation-messages.js to public/i18n-editorial-translation-messages.js. Browser imports must be rewritten to the flat public i18n paths. The server-only gate/provider/registry/store/service must never be copied into browser assets.

source/scripts/sync-reader-assets.mjs, source/scripts/prepare-public-release.mjs, source/vercel.public.json, root vercel.json and release verification are shared with the NF integration writer. This branch does not overwrite that writer's browser.ts or packaging changes. The assembled release must map api/news-translate.ts to its source wrapper, include the function with a 60-second duration, retain only the intended public route and include the reviewed official badge/notice. The canonical generator produces public JavaScript and integrity artifacts; generated assets are not edited manually.

## Primary provider evidence reviewed 2 December 2026

The [Basic v2 REST reference](https://docs.cloud.google.com/translate/docs/reference/rest/v2/translate) defines the fixed POST endpoint and q/target/source/format/model inputs, permits at most 128 strings, returns detected language when source is omitted, and includes the model field when explicitly requested. This implementation sends at most two strings. The [authentication documentation](https://docs.cloud.google.com/docs/authentication/api-keys-use) documents x-goog-api-key for this endpoint. Setup still requires a real project, enabled API, billing and credentials: [provider setup](https://docs.cloud.google.com/translate/docs/setup).

The [official NMT language table](https://docs.cloud.google.com/translate/docs/languages#nmt) covers all 30 current targets. zh-Hans maps to zh-CN, zh-Hant to zh-TW; fil/he/fa/ur remain direct codes. Regional Chinese source evidence retains explicit Hans/Hant rather than silently dropping the script. Explicit unsupported scripts and unknown detection codes are rejected. A language appearing in the provider table does not guarantee accurate translation of a specific text.

The [published Basic pricing](https://cloud.google.com/products/translate/pricing) currently includes a monthly credit covering the first 500,000 code points, shared between Basic and Advanced, followed by 20 USD per million input code points at the relevant on-demand NMT tier. Source detection within a translate request does not add a separate detection charge. Credit may already be consumed elsewhere; neither these prices nor this draft authorize spending. Count source whitespace too. Network failure or timeout does not prove that the provider performed no billable work.

The [quota documentation](https://docs.cloud.google.com/translate/quotas) recommends requests of roughly 5,000 code points or less and caps Basic request size at 100 KB. Its default daily character quota is unlimited. Configure deliberate project limits before use; Google daily resets occur at midnight Pacific time and changes can take up to 24 hours. These external limits supplement the local durable reservation rather than replacing it.

The [attribution requirements](https://docs.cloud.google.com/translate/attribution) require the official powered-by graphic adjacent to translated results, linked to Google Translate, plus the required notices in the application/help. A text-only invented badge is insufficient. Root coordinates the supplied official asset and notice with the existing UI. [Machine-translation markup](https://docs.cloud.google.com/translate/markup) identifies each translated fragment's source and target; the helper applies it per field. No affiliation or linguistic accuracy guarantee is implied.

The [data-usage FAQ](https://docs.cloud.google.com/translate/data-usage) says submitted text is not used to train translation models; Basic's global endpoint does not offer a chosen processing region. Provider terms/data-location acceptance remains an external decision. Only approved public text fields are transmitted.

The adapter requests plain text and preserves returned literal ampersands/entity-looking text; it never HTML-decodes by guessing or inserts HTML. The reference defines the format but does not establish a universal entity-normalization rule for every plain-text response. Before activation, a bounded real probe must include apostrophes, literal ampersands, numeric/entity-looking strings, combining marks, emoji, RTL and both Chinese scripts. If the observed contract requires normalization, change the adapter with a precise regression fixture before publishing such output. Synthetic tests alone cannot settle live serialization.

[Buletin de Bucuresti terms](https://buletin.de/bucuresti/termeni-si-conditii/), updated 6 October 2026, declare [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Its own admitted title/excerpt fields are a candidate for a bounded pilot with preserved author/source/license and a modification notice. That is not a blanket grant for every publisher, third-party asset or complete article. This draft issues no such real approval.

## Activation and remaining external dependencies

Complete the coordinated reader/route/asset integration and exact-head release checks first. Obtain independent review of the assembled change, verify the official badge/help rendering and exercise all current read paths with injected success, disabled, unavailable, mixed-language, pending and cancellation cases. The new runtime is not a live service merely because compilation or fixtures pass.

Before live provider work, establish the actual project/credential ownership, provider and data terms decision, finite account quotas, agreed spending limits, private storage/CAS access, existing usage baseline and one authoritative budget. Record genuine source-specific field rights and item-language or detection approval in the pinned registry. Keep initial rollout constrained to the reviewed pilot; no grants may be inferred from this document or manufactured to make the feature appear active.

Configure edge traffic protections and an operational stop that disables translation while retaining original reading. Rehearse deletion/replacement of the rights record, missing ledger, CAS conflict, exhausted quotas and cancellation using controlled evidence. Confirm that credentials and original text do not appear in client requests, diagnostics or logs beyond the explicitly approved provider payload.

After authorization for the finite live probe, test the actual provider format and native-language meaning on a representative, approved corpus, including names/numbers, mixed source languages, CJK/RTL and proper names that should remain unchanged. Review the 30 UI feedback translations in their actual layouts. Measure failure rates and review findings without inventing success thresholds or a zero-error guarantee. Original source reading and clear unavailable feedback remain necessary when evidence, permission or a reliable translation is absent.

No live provider call, production activation, source permission, billing approval or linguistic acceptance is claimed by this implementation.
