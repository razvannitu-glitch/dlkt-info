# DLKT INFO public reader validation — 2026-12-15

The published application and observer were both commit `7a0d7857c2a5ea5ae2044089f86233e870a2eeae`. The official `https://www.dlkt.info/release.json` returned this identity before and after the run, with manifest SHA256 `1249d0fd47b5cee875d08a07c4a96b853d70e845d4e44606faebecb8eb366c29`. The committed source pin is `0429e290d747ebd8691db70fe8073a8f1db64a802e29cff785e5b84e5c41ff59`.

This was a manual, anonymous Vercel Sandbox execution from 2026-12-15T01:37:21.460Z through 2026-12-15T01:47:28.150Z, using Node v22.24.0 and Google Chrome 159.0.8154.58. It used the unchanged committed public harness, exact checkout and manifest checks, source-pin validation and Git ancestry. It did not fabricate a GitHub event or weaken the automatic main-history gate. The temporary sandbox is stopped and was nonpersistent.

## Results

**Public reader: LIVE_READER_PASS.** All four viewport checks (320, 390, 768 and 1440 pixels) had no reported failures. The extended native-gesture journey ran at 390 pixels in the environment's actual English/US context, with no selected city. It delivered **515 distinct stories in 25 continuation actions**, across 26 accepted pages and 27 GET requests. The contiguous resolution covers 520 positions: 515 delivered and five attributable unavailable positions. The original DOM prefix, original links and reading continuity were retained. The unavailable positions were not counted as delivered stories.

The extended run encountered a real HTTP 503 with the exact corpus-unavailable error and Retry-After 30. At observation 18, the runtime waited the declared 30 seconds and repeated the same signed cursor request. The resumed request returned HTTP 200 and passed the page and continuation checks. The first failure remains part of the evidence. This proves the specific recovery under real public traffic; it is not a guarantee against every future outage.

**Anonymous account fixture and public boundary checks: PASS**, both exit code zero.

**Reading-language acceptance: READING_COVERAGE_INCOMPLETE, exit code one.** The first page of a Bucharest edition with 898 eligible stories was measured for all 30 supported locales, plus an English round trip: 31 stages. Each stage sampled the same 20 stories. Every stage had **zero complete title/summary pairs and zero available summaries**; all 20 summary fields were missing. Confirmed source-language titles included nine in English and one in Romanian. Changing the selected language retained the same edition, order and source identities. This is a real content-supply failure, not universal language acceptance. The language phase blocked 33 translation POSTs before delivery, observed zero mutating first-party requests and zero blocking errors. It does not prove provider execution, provider failure or full-edition/worldwide coverage.

**Overall execution: FAIL** because the required language phase failed. The PR remains draft. The bounded own-editorial executor is included but disabled; no new paid generation or automatic publication was activated.

## Evidence and limits

`reader-evidence.json` is an explicit metadata projection of five completed local reports. It retains original file hashes and byte counts, phase results, request timings, continuation counts, the recovered failure, viewport results and every language stage. Compact tuple fields and dictionaries are described inside the file. Its SHA256 is `6916a1f6fa0d0c6f89c9b757b90fe4d821b1331f66cf11cbbfd88feaf1c465d8`, 47,306 bytes. Publisher prose, raw response bodies, request URLs, signed cursors, credentials, screenshots and private newsroom inputs are excluded. Raw diagnostic strings are represented by a verified code or hash; the `recordedFailures` collection also includes the redacted recovery-reason enum, not two additional terminal viewport failures.

`public-recovery.json` retains the separately read, bounded real 503/200 receipt. `public-release.json` records the official release and installed browser identity. `manual-runner.mjs` is the exact orchestration used around the committed observer; SHA256 `d13749ae48b1643cc242886bbce0ed90a62e073244252f8f9d7727b4bf825a1c`. `ci-proof.json` lists the four exact-commit CI checks. The checkpoint retains its original `NEVERIFICAT` status and is not presented as a final acceptance report.

The complete release passed 4,328 tests (295 packaging and 4,033 source), with zero failures and skipped tests, plus 142 public-package checks and a dependency audit reporting zero vulnerabilities. The separate controlled Chrome regression also passed a 503-to-200 retry with the same signed request and unchanged DOM anchor. These controlled checks are distinguished from this public run.

This evidence branch adds validation records only. It does not modify or replace the published application commit.
