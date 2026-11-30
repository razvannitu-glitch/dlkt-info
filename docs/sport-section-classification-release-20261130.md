# Sport category correction — official release receipt

Recorded on 2026-11-30 at 17:12 UTC (19:12 Europe/Bucharest). This document closes the reported handball-category incident only. The broader X-01 experience work remains REVIEW.

## Cause and scope

The owner supplied the live screenshot showing SCM Poli Timisoara–Lovcen under Other topics while Craiova–Dinamo appeared under Sport. The original public snapshot generated at 2026-11-30T16:42:50.614Z contained both exact source records. The first already had valid URL-bound publisher sections Alte Sporturi and Handbal; the second had Fotbal Intern and Superliga. The classifier's publisher-section-only table recognized only the three previously reviewed football labels. Its existing ProSport test covered the same limited set, leaving a clear classification gap.

PR [#148](https://github.com/razvannitu-glitch/dlkt-info/pull/148) adds only Alte Sporturi and Handbal to that table. It does not assign all ProSport articles to Sport or rely on a team-name exception. The page/source cursor order moves from r8 to r9; the persisted corpus order stays unchanged. Source titles, dates, URLs, metadata, original material hashes and corpus digests are preserved. No design, schema, source activation, access policy, dependency or schedule change was part of this release.

## Exact source and verification

Baseline: db3a13a99797c48971426d9da34c0f81bf149b46. Authored repair: bb02c864eeb59384f4f1dfe0be15e1b990c93c3f. Follow-up current-version assertions: 1c1ae2a7bca00acabbb4e329e8d0686c9af742bd. Final generated candidate: 148619e8ac1e9c2dfad1c3a8b09f2bfbd6943b6b. Merged main: aad50abb51bacd217e1e96e63b7a8f31395422cd. Candidate and merged main share exact tree 186172023ce6b2d073f7d1a697bb7616cdbf2da0.

The first authored-only ordinary verification failed SOURCE_FILE_SET because assets/pins had not yet been regenerated. The first generated suite then caught two existing assertions still expecting current r8. Each assertion was updated to r9, without removing checks; the new tests continue to reject correctly signed old r8 page and source cursors before reading storage. These historical failures were retained, not relabelled as passing.

[Canonical generation 46467818397](https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46467818397) passed strict TypeScript compilation, 91 packaging tests and 2,784 application/database tests, plus local packaging. Seven newly added cases cover the exact unchanged originals in compiled and public modules, binding and ambiguity, stored corpus/page/lookup projections, counts/filters, the real reader continuation and signed old cursor rejection. Controlled fixtures are explicitly distinguished from the real production corpus.

The verified export contains only SOURCE-PIN.json, source/RELEASE-0.9.46.json and source/public/news-taxonomy.js. Input commit 1c1ae2a7; payload 261970 bytes in 86 chunks; payload SHA-256 04042d824d5e7df666cd5f3500b6bae04cc59d6a8803c40e4e4e72fbf9525652. The complete payload, sequence, each file hash and each base-file hash were verified before import. Source digest 6343551b4336ddedfef81379c2ca52b54a1f4217df2101d3433918463de3327f; manifest digest e315df7802ccaaf64057f8d1b86adfbd1403ce3cd3f338bbe239a45dda46fa99.

Final candidate [Verify 46468516243](https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46468516243) passed 2875 tests, zero failures/skips. Final push Verify 46468420475 and generator 46468420426 also succeeded. [Offline browser 46468516306](https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46468516306) reported OFFLINE_BROWSER_PASS at 320, 360, 390, 430, 440, 768 and 1440 px. These browser fixtures do not substitute for actual hosted category evidence. Exact merged main [Verify 46469244913](https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46469244913) completed successfully.

Independent in-session review examined the actual authored change, the two assertion-only updates and the generated diff separately, finding no blocking defect in this scope. Generated review compared all 1038 manifest entries with the corresponding pin entries and found no differences. These reviews were separate agents, not invented GitHub review submissions, and do not constitute universal semantic or security certification.

## Controlled deployment and official observations

The existing Vercel setting Auto-Assign Custom Production Domains was visibly OFF before deployment; no setting was changed. The new production-target deployment dpl_3RyTz8DWPVw2veQKwXi7ndmdVPuZ was created from exact merged main aad50abb51bacd217e1e96e63b7a8f31395422cd. It reached READY with only the main branch alias. Staged release.json and the actual stored Sport projection were inspected before promotion. Main CI also passed before the existing promote operation was used.

After promotion, provider lookup of www.dlkt.ee resolved to that exact READY deployment. Public [release.json](https://www.dlkt.ee/release.json) independently reported main aad50abb51bacd217e1e96e63b7a8f31395422cd and manifest e315df7802ccaaf64057f8d1b86adfbd1403ce3cd3f338bbe239a45dda46fa99. The receipt itself states that runtime is not attested by the receipt; the runtime observations below are separate.

Public [Sport API](https://www.dlkt.ee/api/news-page?lang=ro&category=15000000&period=recent&sourceScope=all), epoch 6363 / revision 6218, generated 2026-11-30T17:08:51.773Z and started 2026-11-30T17:09:05.936Z, returned the exact SCM original id 4bdf436d23918b14a204a05e as category 15000000, Sport. It returned 13 items, filteredTotal 13, Sport count 13, no next cursor. Its material hash remained 4ae250de3ceeb09f4c0013ab90d1285458ef5757841a8ee6cbe5f5c242a78e91 and observedAt remained 2026-11-30T16:18:50.184Z.

The actual [public reader](https://www.dlkt.ee/) was loaded after promotion. Through its normal category control, Sport was selected in Romanian, recent 24-hour period, all sources, with existing Bucharest context. The displayed article began with Sport, retained the complete SCM headline, ProSport, 29 Nov 2026 and the original source URL. The toolbar showed 13 of 13 subjects. DOM and screenshot were inspected; no screenshot artifact is claimed as committed here.

The original Craiova–Dinamo comparison record is proven in the controlled exact-record regression. It was absent from the current public raw snapshot of 664 cards generated at 2026-11-30T17:11:04.310Z. No claim is made that this exact original was simultaneously visible in the post-release live reader, nor that its absence demonstrates this fix.

## Recovery and remaining boundaries

The prior official deployment dpl_5dsjavd7Qvus2W41gAe3uHE7T4aw at db3a13a99797c48971426d9da34c0f81bf149b46 was reconfirmed before promotion and retained as the rollback reference. No rollback or database recovery drill was performed. This release changes no schema or stored source records.

The specific reported category defect is corrected and observed on the official domain. Counts and availability are time-dependent; 13 is an observation, not a guaranteed catalogue size. The two new mappings do not prove complete classification coverage for all publishers, languages or subjects. Existing grouping, localization/loading, history, Eurostat admission #147 and integrated release #116 issues remain separate and unchanged. The owner's request for coherent, verified behavior across all components is added to the existing plan's Execution contract; it is not blanket publication, spending or access authorization.
