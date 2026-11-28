# DLKT Material Change Intelligence — F05

Date: 2026-11-28. Scope: a bounded private daily-selection defect, not semantic materiality, paid demand or proof of market superiority. Production remains HOLD. No source, billing, identity, live tracking or design changes. Pilot not started; score 20/100.

## Reproduction on immutable integrated release

Base PR #116: ab84af3578888b43dccbd8598883f6feeb75b570. A separate [baseline test commit](https://github.com/razvannitu-glitch/dlkt-info/commit/5e89edb7e43cda51671376a617e84abf08efc69d) changes only tests/daily-material-change-reproduction.test.mjs. The test imports the original checked-in public modules and validates synthetic publisher listings through the real snapshot validator and full selectDaily flow. Controlled inputs are not claims of actual publication.

[Baseline CI](https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46186091463/job/141106197781) finished with 159/160 packaging tests passed, zero skipped/cancelled, one failure exactly F05. Unchanged and added coverage remained hidden and both original records survived in comparison. Without dismissal, the corrected source was attributed as the primary, with change=different and field=summary; with the old stable-thread feedback, actual topicCount was 0 rather than expected 1. This is now a full selection-level reproduction, not just an isolated helper failure. Subsequent build/prelaunch stages were skipped due to the failure.

## Isolated candidate

[Candidate source commit](https://github.com/razvannitu-glitch/dlkt-info/commit/32f0584c2f3b7e967a0f82ca89fbcadd0a5936ba) on codex/generate-material-change-20261128 starts from the same exact base and changes only daily selection, its browser feedback handler, the existing behavior documentation, and the controlled test. The existing stable group signature for Useful remains unchanged. Explicit new grouped Not today stores a bounded versioned signature with exact comparable metadata of known originals at dismissal, excluding transport hashes and observation time. Suppression follows representative changes and added/removed coverage; a changed known original may reappear, even after a source-check baseline advances. A new explicit dismissal replaces old targeted feedback, rather than relying on a transient change flag. Existing same-day legacy records retain old semantics until date expiry; their historic dismissal-time member revisions cannot be reconstructed. This is an intentional compatibility decision. Oversized records decline the operation instead of broadening suppression. No new persistence fields or endpoints, no passive feedback migration, and no UI design change. Copy describes the revised behavior.

Additional tests exercise reload/baseline advancement, explicit re-dismissal, a subsequent correction, transport hash change, removed/additional coverage, old feedback, Useful, local date/time zone, malformed signatures and size bounds. A source change is not automatically a personalized actionable event. In particular, changed sources not known at dismissal are treated as additional coverage by this bounded design. Real Companion impact/materiality remains a separate unvalidated product gap.

## Candidate gates

[Canonical generator](https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46186284650/job/141106811785) observed: strict TypeScript compilation, public module synchronization, release-manifest and source-pin generation succeeded; full generated verification was still in progress at the ledger snapshot. [Ordinary pre-generation verify](https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46186284603) is not evidence that the final generated source is accepted. Require completed generator result, inspect failed tests if any, import only verified generated text output using the existing export protocol, verify exact committed tree, rerun canonical CI and obtain independent review before integration. No production deploy or main merge authorized. No claim that F05 is fixed until green test evidence on a complete candidate. The earlier helper-only Node harness was not run as a separate suite in this cycle; full selectDaily reproduction covers its F05 finding.

## Next decision

If regression and controls pass on the final generated tree, proceed to source-bound actionability and applicability validation using reviewed fixtures (not new live sources or market claims). Keep the release/security gates independent. Do not recruit participants, enable payment or increase the venture score merely because technical checks pass.
