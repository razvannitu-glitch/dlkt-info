# Translation initialization — bounded implementation contract

## Objective and current source

Prepare the existing article-translation runtime to use the owner's dedicated private Vercel Blob store without a public provisioning endpoint, provider calls, fabricated permissions or resettable usage accounting.

Canonical baseline: razvannitu-glitch/dlkt-info, main 960bd85a303f6e1a4bbc6c71c882db94b17a3fa9. The current reader already selects visible originals for automatic translation when its reviewed feature flag is enabled. This work preserves EDITORIAL_TRANSLATION_READER_ENABLED=false and the actual production runtime flag DLKT_INFO_TRANSLATION_ENABLED=0.

Owner setup and connector readback on 2026-12-03T20:33:37Z confirm private store store_ccCfJ2n3SWdfVN6W, Frankfurt fra1, connected to the dlkt-info production environment only. The Google credential is a sensitive production variable; its value has not been inspected. The Google project is dlkt-info, with an observed daily quota and configured application cap of 10000 codepoints. Owner Billing screenshots establish the project's billing-account association, not actual provider acceptance or zero future charges.

## Protected behavior and scope

Reuse the existing configuration parser, rights reader, Blob adapter and single project usage ledger. Add an explicit production build administration hook, its implementation and offline regression tests. Export only a pure validator for existing budget documents. Update release hashes for those exact source changes.

Do not change CSS, animation, reader geography, source ingestion, the public translation flag, provider behavior, source grants, API credentials or actual spending configuration. No new public endpoint, recurring job, service, registry of sources or usage ledger is added.

The immutable initialization receipt at the project budget root records the operation identity only. All usage counters and reservations remain exclusively in ledger.json.

## Acceptance criteria fixed before execution

A1. With the administrative flag absent, empty or zero, the initializer returns without constructing storage, reading the clock or mutating environment values. Local packaging never invokes the production hook.

A2. An explicit administrative request must require Vercel production, the exact DLKT project, actual runtime flag zero, OIDC storage authentication, complete candidate configuration, a UUID operation identity, exact rights-document hash and a confirmation digest binding every identity plus all six limits. Wrong identities or incomplete inputs fail before external storage access.

A3. The exact rights document passes the existing runtime rights validator in memory before Blob access. Invalid, expired or unapproved provider authority fails closed. The initializer never creates source grants or converts a false approval to true.

A4. Read the initialization receipt, budget and rights before writing. Existing rights without a budget, existing receipt without a budget, mismatched identities, malformed budgets and different rights bytes fail closed without replacement.

A5. Only an acknowledged create-only initialization receipt allows that invocation to create a first missing budget. Receipt creation is followed by actual readback. A conflicting or ambiguous receipt creation stops. Deleting the budget and rights later cannot automatically recreate empty usage while the receipt remains.

A6. Create missing objects in receipt, budget, rights order using the existing private no-overwrite adapter. Validate actual budget and rights readback. Existing valid counters, reservations and bytes are never serialized or written by initialization. No compare-and-swap is used by this administrative path.

A7. Concurrent initializers create at most one first budget. An ambiguous budget or rights write remains a failed operation; a later explicitly authorized invocation may verify existing state and finish missing exact rights without resetting usage. An ambiguous receipt with no budget needs operator reconciliation.

A8. Errors and the bounded success receipt contain no API key, OIDC token, rights document or original provider exception. The success receipt reports hashes and object creation status only. The module never imports or invokes the Google provider or translation service.

## Resource boundary and evidence

Offline tests use synthetic fixture approvals and in-memory storage only. A successful first initialization performs at most nine application-level Blob operations: six reads and three create attempts. The real adapter's provider-internal retry policy is not redefined here. A repeated successful verification performs five reads and zero creates. This work itself executes zero real Blob writes and zero Google translation requests.

Run the existing required Release integrity and tests gate on the exact candidate. Keep actual CI results, independent review and any failures separate from this pre-execution contract. A passing fixture test is not a real storage, Google credential or translation-quality acceptance.

## Real activation prerequisites and execution

The build hook is disabled by default. To execute it later, an operator must supply genuinely approved finite provider/storage parameters and an independently reviewed exact source-rights document. The actual runtime flag remains zero during initialization. The explicit administrative inputs are DLKT_INFO_TRANSLATION_BOOTSTRAP_ENABLED, DLKT_INFO_TRANSLATION_BOOTSTRAP_OPERATION_ID, DLKT_INFO_TRANSLATION_BOOTSTRAP_RIGHTS_JSON and DLKT_INFO_TRANSLATION_BOOTSTRAP_CONFIRM, alongside the existing complete translation configuration.

The confirmation is SHA-256 of the UTF-8 compact JSON authority object, in this order: version, operationId, storeId, projectId, instanceId, budgetId, registrySha256, limitsSha256. version is dlkt-editorial-initialization-1. limitsSha256 binds the existing configuration's ordered six-limit JSON. The code defines and tests the exact serialization.

After actual initialization and readback, remove the temporary administrative inputs before normal later releases. The immutable receipt remains. It is not safe to delete that receipt or the usage ledger to recover from an error. This first-initialization mechanism deliberately rejects different operation identities and does not provide a general rights-renewal interface.

A real bounded provider pilot, semantic/provenance checks, complete ongoing source-rights administration and reviewed reader activation are still required. One pilot source grant cannot establish translation coverage across the entire feed. No deployment, live translation, cost approval or universal source permission is asserted by this implementation.
