# Local request cancellation — 3 December 2026

## Source and outcome contract

Current canonical DLKT INFO main is 219bb537c225e15bbc8f54d68411af0b818481bd, tree 8fe7341067303def440be623fc8d64df08fff01e. Vercel www.dlkt.info points to the matching READY deployment dpl_8w6uQ7NAyJSLiGLirzz2x65WosRv. This increment completes the narrow P-01 cancellation repair already recorded in planning/dlkt-master-development, without adopting historical PR115 wholesale.

The confirmed defect is that setupLocal.load ignores stale responses through its sequence guard but leaves the superseded /api/local transport running until completion or timeout. City search already has a separate AbortController; it must retain its independent ownership.

C1. Selecting another city aborts the previous local snapshot request before starting the new one. Observe the actual request signal and, in controlled Chromium, the loopback connection closing before a response is sent.

C2. A transport that ignores abort cannot let an old success, failure or finally handler replace the current city, snapshot, cards, event or pending-control state. Observe deferred settlements both before and after the current response.

C3. Re-selecting the same city supersedes its prior request as well. A request without a city is not issued. No recurring polling or automatic persistent location is introduced.

C4. The current wrong-city, invalid or failed response still fails closed, clears stale local cards and exposes unavailable state. The actual currentLocalSnapshot identity/freshness/source validator remains authoritative.

C5. Manual city priority, country-only startup, reading-language independence, finite NF uniqueness and the current design remain unchanged. Exact source, canonical generated assets, required release tests and independent raw-diff review must pass. Native Chromium observations are controlled fixtures and do not establish physical Safari behavior, external forecast truth or measured server-side savings.

C6. Publication requires exact accepted-tree merge, fresh Vercel build, matching canonical alias and delivered asset readback. A deployment being READY is not sufficient. No provider, translation enablement, source admission, database, SMTP, billing, extra infrastructure or external email is part of this increment.

Scope is source/src/local/browser.ts, one targeted source regression test, a bounded helper in the existing native browser gate, its integration, this receipt and canonical generated artifacts. One writer owns the product/test paths and the coordinator owns root QA/assembly. The existing public release authorization applies after all actual gates pass.

Resource boundary is at most two canonical generation runs for a demonstrated correction, one exact final browser gate plus one diagnostic corrective run, and one fresh production build of the accepted merge. Native cancellation QA has at most 18 local requests and no external source/provider calls. Further execution requires a recorded concrete cause, not a blind retry. Failed or skipped checks remain explicit.

## Remaining independent external dependencies

At 10:47 UTC the project still had 43 environment-variable metadata entries and no translation/Google/GCP/Blob keys. Account integration and project connector listings were empty. No secrets were decrypted. Translation remains disabled; connecting an actual Google project, securely supplied key, finite provider/infrastructure budget, eligible content rights and a real bounded probe remains necessary. The current adapter handles eligible titles and excerpts in the 30 existing target languages, not every external full article.

Supabase hosted Auth/SMTP remains a separate manual authentication dependency. No claim is made that its hosted configuration or email delivery changed in this increment.

## Independent review and retained input check

The product raw diff at c2ccf22862e666162f32963435cb4b178c85c8ca and root QA at 07d7c6283386151c08c657b200d7e3ad40dc0b2e received independent read-only review without a blocking finding. The reviewer requested only accurate naming of the controlled HTTP 503 case; its report label is corrected to current-http-failure-remains-unavailable. The source regression separately rejects a transport promise to cover an actual simulated network failure. Review is not execution evidence.

The ordinary push release check on generation input f174bdf6840b938e497c7af32ef39d8945beaa5d stopped in run47091231873/job144200416223 with SOURCE_FILE_SET after 136 packaging tests passed. That input intentionally precedes canonical regeneration and adds one unpinned test. Its failure is retained, not used as release acceptance. The separate canonical generator run47091231857 compiles and regenerates before checking the complete release. No gate was bypassed and no production deployment occurred at this stage.

## First canonical generation failure and precise fixture correction

Generation run47091231857/job144200414740 on f174bdf6840b938e497c7af32ef39d8945beaa5d passed strict compilation and 136 packaging tests, then reported 3,143/3,151 source tests passed and eight failed. All eight failures were the new test fixture stopping in weatherCard with WEATHER_HOURLY_COVERAGE_MISSING; the no-city case and all 3,142 pre-existing tests passed. No generated export or production build was accepted.

The fixture clock is exactly 10:00 UTC. The real weatherCard requires seven hourly samples from ceil(now/hour) through the sixth full hour, including 10:00 and 16:00. The synthetic rows incorrectly started at 11:00, giving only six eligible samples. Correct only the fixture timestamp from now+(index+1)*3600000 to now+index*3600000. Retain all eight input rows, the actual validator and every cancellation, identity, rendering and error assertion. Product code is unchanged. The second canonical generation is the already bounded corrective run, not a bypass of the failed checks.
