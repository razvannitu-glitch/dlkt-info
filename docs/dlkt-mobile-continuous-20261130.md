# DLKT mobile reader and continuous discovery — 30 November 2026

## User outcome and authority

Răzvan explicitly requested a new mobile structure and design, a large continuous ICEO news service, and subscription profile access to email and social accounts. The screenshot supplied on 30 November shows excessive controls and utility cards before editorial content. This request supersedes the previous design freeze for this scope.

Task identity: `dlkt-mobile-continuous-20261130`. Author and remote writer: coordinator. Independent acquisition, mobile acceptance and account audits use separate read-only assignments. Source: `razvannitu-glitch/dlkt-info`, main `23b958886ef38fae815e808c0ad978b3a04ca11c`, implementation base `88be89f30500111919c2ba4a507c2170bbc5db2a` (includes the independently verified knowledge and 503 fixes). No terminal commands, new paid infrastructure, automatic payment activation, personal account connections or outgoing messages are authorized by this implementation.

## Acceptance contract

M1: On 320, 360, 390, 430 and 440 CSS-pixel normal-text viewports, the first useful card starts no later than min(360px, half the viewport height). Measure raw page geometry without subtracting the language toolbar. Its full headline must enter the first viewport. Preserve full original headlines, publisher, source language, publication date and source links.

M2: Home, Explore, Saved and Profile are directly reachable. A fixed mobile navigation reserves its footprint and safe area. There is at most one active destination. Settings and filters are keyboard operable; Escape restores the visible trigger. Retain minimum 44-pixel controls, Night, RTL, 200% text, absence of horizontal overflow and source-title integrity.

M3: Editorial stories precede operational local cards. City/date/weather/FX remain truthful and accessible; interface language, appearance and information move to Menu. Category, source scope, period and edition details move to Filters, with an accurate current selection summary outside.

N1: The default is the server-supported rolling 24 hours, accurately labeled. Today remains the selected-city calendar-day option. Never change original publication/verification timestamps or pass older stories off as today's publications. Pagination must continue across actual distinct server-ordered items without fabricated totals.

N2: Independent knowledge remains eligible without a successful news response, in both period choices; dates/geography/review/reading-history checks remain intact and no card is duplicated between the independent section and the news cadence.

P1: Profile points to the existing private Wallet. Connections appear before the long preferences form, alongside a subscription section that displays only verified service availability. The existing OAuth/read/sync/disconnect machinery is reused. An unauthenticated or failed response never produces a connected state.

P2 BLOCKED: Real subscription entitlement is absent in the inspected repository. `DLKT_PLUS_PLAN` explicitly says planned and billingAvailable false; no per-owner billing authority or webhook exists. Do not represent sign-in, PUBLIC_READY, preferences or a test-owner allowlist as a paid entitlement. Real paid connection authorization cannot be accepted until a verified per-owner commercial authority exists and checks begin, callback and sync; GET/disconnect must remain available after expiry.

P3 BLOCKED: Vercel project metadata on 30 November shows no provider CLIENT_ID, CLIENT_SECRET, ENABLED or PUBLIC_READY variables for Gmail, Outlook, Instagram or Facebook Pages. Only shared connections token key/origin/test-owner names exist. No secret values were retrieved. No real provider connection or provider approval is claimed.

## Observed acquisition baseline

Read-only aggregate from Supabase project gxzpvuyawpzevwwbrlpz at 2026-11-30T00:54:19.47682Z, latest published epoch generated 00:52:41.299Z: 310 distinct canonical global original URLs, 42 publishers within the 24-hour publication / 1-hour verification window; only 24 originals since Bucharest midnight. This is an inventory predicate, not final grouped stories or a measurement at the screenshot time. Local eligible cards: eight in the recent window and one today.

The previous 24-hour diagnostics reported 713 cycles, 42,623 HTTP attempts, 9,071 accepted observations (not unique originals), 33,025 rejected, 29,210 metadata-unverified, and 625 cycles using the 60-request cap. Thirty retained epochs contained 423 distinct canonical URLs and 662 URL/observedAt pairs; 174 URLs were reverified without a contentHash change, up to 17 times. These measurements establish a throughput problem, not thousands of useful distinct stories delivered.

The 1-hour verification TTL is retained. No fetch cap, revalidation TTL, source rights, safety rule or charge budget is expanded to manufacture volume. A focused reuse correction requires evidence that the same index observation already produced the same still-fresh original; changes and failed refreshes must still invalidate reuse.

## Validation and finite work

Prepare one coherent implementation, then canonical generation, required release checks and browser acceptance at the exact final source. Use at most two initial correction rounds; additional work requires a concrete remaining defect, not optional repetition. Required CI gates may execute their existing broader suites. An independent review examines the actual diff. A hosted preview is a separate deliverable with its own deployment identity, not inferred from local fixture checks. Production release, actual provider authorization, commercial activation and thousands of distinct useful reports remain separate claims requiring their own observations.

This file is the acceptance contract, not a successful result receipt.
