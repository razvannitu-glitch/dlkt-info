# ICEO capacity decision — 2026-12-19

Decision: calculate required capacity first, with no new expenditure or provider/source-rights activation. The single ICEO collection/publication path and geolocation/language product rules remain unchanged. No translation quota reset, registry bypass, or fabricated editorial coverage.

## Observed inventory and planning arithmetic

Production corpus fence 17649, revision 16957, generated 2026-12-19 09:40:56.527 UTC (11:40:56 Bucharest). Read-only aggregation of global + local original URLs, deduplicated by URL: 983 originals, 79,643 title Unicode characters, 33 distinct non-empty summaries totaling 9,065 characters. Mean title length 81.0, mean distinct summary length 274.7. This one corpus is a rolling edition, not proof of daily unique arrival rate, publisher permissions, or all-country coverage.

Google Cloud Translation Basic NMT published list pricing: $20 per million processed input code points; up to $10 shared monthly credit (https://cloud.google.com/products/translate/pricing, Basic table and Charged characters). Use a 30-day planning period, one supported native language per original and 29 other target variants, a single cached translation per exact source version/target. Assume a constant daily volume; exclude retranslation, retries, taxes, editorial writing/rights and other infrastructure costs.

| Scenario | Variants/day | Input code points/month | Estimated translation USD/month after full $10 credit |
| --- | ---: | ---: | ---: |
| Current observed fields repeated at 983 originals/day | 28,507 | 77,175,960 | 1,533.52 |
| 500 originals/day, complete titles and summaries averaging 355.7 code points | 14,500 | 154,729,500 | 3,084.59 |
| 983 originals/day, complete titles and summaries averaging 355.7 code points | 28,507 | 304,198,197 | 6,073.96 |

Only 33 of the observed 983 originals had a distinct summary. The latter two rows assume every future original has an eligible complete pair and are not current charges. If native language is outside the configured set, up to 30 target variants may be required.

## Capacity and rights

Current admitted limit: 500 shared reads per month (includes cache/native handling and preparation); max 300k input characters per month; one successful scheduled target per two-minute cycle, at most 720 variants/day. The 983/day scenario requires 28,507 variants/day (19.8/min) and about 855,210 fresh preparation admissions/month even before repeat user/cache requests. Existing JSON CAS ledger/tombstone capacities and configuration ceiling must not be bypassed by splitting instances or resetting counters. A scalable approved redesign should replace that bottleneck within the same ICEO path using transactional durable work/charge fencing, bounded batching, deduplication by original revision and target, and honest coverage metrics. Google publishes default quotas distinct from this project's actual limits (https://docs.cloud.google.com/translate/quotas); no quota increase authorized.

Commercial rights for collection, derivative reading/translation, attribution, third-party processing and redistribution must be checked per source. Current live scheduler has no eligible original/target in the fresh corpus despite an accepted rights registry. Licensing price is unknown until an appropriate written supplier quote; a data API alone is not a republication license (https://help.newsapi.ai/do-you-have-licenses-from-the-publishers-do-you-offer-indemnification/). No contract entered.

A commercially permissive self-hosted model is a candidate, not an accepted deployment: MADLAD-400-3B-MT model card Apache 2.0 (https://huggingface.co/google/madlad400-3b-mt). For the 983/day scenario the required mean throughput is at least 0.33 target variants/sec around the clock, with headroom, independent recovery/quality testing across all 30 languages, and verified source rights. Example published compute rate only: Runpod dedicated secure RTX 4090 $0.89/hour (https://www.runpod.io/gpu-models/rtx-4090), about $640.80 per uninterrupted 720-hour month per instance; two $1,281.60, before storage/network/operations and with no measured throughput or suitability guarantee. Benchmarks must precede any commitment; a model license does not grant source-content rights.

No new paid activity, infrastructure provisioning, new source grant or provider switch authorized by this decision. Full geographic and 30-language access remain acceptance criteria, not established results.
