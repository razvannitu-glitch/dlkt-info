# Reader control, weekday and weather repair — LIVE receipt

Observed and recorded on 2026-11-30, with final public verification completed by 20:06 Europe/Bucharest (18:06 UTC).

## Outcome and scope

The owner-reported reader header defects are repaired on https://www.dlkt.ee/. The exact public release is 4ad5088bdf9c4e426147ecbd9df51dca95cf0183, deployment dpl_E7QYsUckzBCX1NwQDA4DQrLH7Je7, manifest 0be97658b2a50f4507283a7eed15fa588fe6d58ce44fb399a2619feddbe50304. The official-domain deployment lookup and rendered public release.json independently reported this identity. The actual Romanian reader then rendered the full weekday, localized negative temperatures with intact units, equally sized controls and measured clearance from the rules.

This is a bounded header/presentation repair. It does not certify every reader component, every category, every locale, every browser or all project quality work. X-01 remains REVIEW for its other recorded gaps. Eurostat #147, integrated #116, historical coverage and unrelated source/localization questions are not adopted by this release.

## Verified cause

The calendar explicitly requested Intl weekday: short, which produced lun. The weather helper copied raw decimal-point numbers and a dash separator into a single text node. The utility style allowed overflow-wrap:anywhere, so the Celsius unit could wrap separately. The base editorial toolbar supplied a top border while the theme supplied zero top padding. Refresh and Filters had independent sizing rules.

On the prior public release aad50abb51bacd217e1e96e63b7a8f31395422cd at 1363 CSS pixels, the visible pending-news Refresh control was 135.797 by 44px and Filters was 82.797 by 44px. The Refresh-to-rule gap was 4px and the top rule-to-Filter gap was zero after subtracting its 1px border. These were measured defects; no Safari zoom percentage was inferred from the owner's screenshots.

## Implementation

The selected-city calendar now uses a complete, locale-capitalized weekday while preserving timezone and dateTime. The temperature projection preserves the checked source record and uses locale decimal formatting, a true minus sign, an ellipsis separator, and a non-breaking number plus Celsius unit at each endpoint. Equal values collapse to one endpoint and negative zero becomes zero. Invalid or reversed ranges are not manufactured into valid presentation.

The actual controller creates text-only elements for each endpoint and the continuation group. Currency amount plus currency code is grouped in the same way. Focus transfer still occurs before a utility disappears on expiry. The original evidence, its validity, acquisition count, storage writes and source admission are unchanged.

Refresh and Filters share width, padding, font metrics, minimum 44px height and radius. Their width is clamp(156px,12vw,168px). Existing theme rules are edited in place, with 12px toolbar padding and explicit rules; no extra override layer or DOM reordering was introduced. Enlarged text can grow vertically without clipping.

The exact change is [PR #149](https://github.com/razvannitu-glitch/dlkt-info/pull/149). The final candidate 940a710e6191284c04c71892cd84a10d1e9a96e6 and merged main 4ad5088bdf9c4e426147ecbd9df51dca95cf0183 have the identical tree c4b7f58a75f199a153811c965d62c4d82ffad67e.

## Independent review

Independent in-session review inspected implementation 200c4093efea3b9342f02b277404a5e26588a0b0, QA 5d38a5e19a24bcaf6e4e7e0912db06cd164b7286 and the two following commits. One real coverage finding was raised: the normal-font pending-news label could grow taller without failing its first gate. Commit 9a1803b332395b2ac6e701ddff14b8841be6b5a0 adds balanced:true for that state, uses the actual accented Romanian label and supplies sufficient common width. Font stress retains its deliberate allowance for vertical growth.

Final code review found the finding closed in source, generated JavaScript corresponding to its TypeScript, unchanged source/privacy boundaries and no other blocking defect. The reviewer explicitly did not claim execution or hosted acceptance. Root separately reconciled those receipts. These are actual in-session reviews, not invented GitHub review submissions or a dedicated universal security certification.

## Canonical generation and integrity

[Generator 46477309113](https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46477309113) verified input 9a1803b332395b2ac6e701ddff14b8841be6b5a0 and passed 91 packaging checks plus 2789 application tests, zero failures. Its 262303-byte export used 86 ordered chunks and payload SHA-256 c0ba03b5336f3ff5e44f090855d6020e06b050dc3681ea8a33dd94c6670f0643. Root checked the complete frame, input SHA, bytes, payload hash, expected four-path set, each generated file hash and each exact-input base hash before importing.

The four generated files are SOURCE-PIN.json, source/RELEASE-0.9.46.json, source/public/glance-browser.js and source/public/glance-presentation.js. The final import also adds bounded QA failure diagnostics outside the source pin; diagnostics rethrow the original error. No generated output was hand-patched.

The earlier authored-head ordinary checks failed SOURCE_FILE_SET before canonical generation/import. Those failures remain historical failures and are not relabeled PASS. The final committed checks pass: [candidate Verify 46478044288](https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46478044288) and [merged-main Verify 46479069000](https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46479069000), each 91 plus 2789 equals 2880 tests, zero failures.

## Browser acceptance

[Offline browser QA 46478044874](https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46478044874) reports OFFLINE_BROWSER_PASS for the final candidate. The seven existing widths are 320, 360, 390, 430, 440, 768 and 1440 CSS pixels. All original density, request, navigation, source, accessibility and disclosure gates remain active.

Normal Romanian Refresh and Filters measure 156 by 44px at the six widths through 768px and 168 by 44px at 1440px. They share the right edge. The same dimensions are observed with the synthetic label Arată noutățile · 123. All three rule clearances are at least 12px; at 320px they are 17.359px, 14.078px and 14.094px because the neighboring title and summary legitimately make the rows taller.

The first useful card remains within the existing compact-layout budget: 343.375px at 320, 320.172px at 360, 322.984px at 390, 316px at 430 and 440, and 295px at 768 and 1440. The 360px ceiling was not relaxed.

The controlled forecast travels through the actual parser/controller and renders −4,8 °C … −3,8 °C. Painted text bounds prove each number/unit group and the range continuation fit their button and occupy one line. The date is Luni, 30 noiembrie 2026. The controller tests also cover timezone midnight boundaries and RO/EN reprojection without another request or storage write.

The existing 440px/DPR3 font stress doubles actual computed font sizes. Weather and currency groups still fit intact, with no horizontal overflow, and pending labels remain complete. RTL layout, keyboard access, disclosures and navigation also pass. Synthetic forex and pending labels are explicitly layout fixtures, not observed quotes or actual refresh-state transitions. This font stress is not native browser zoom. The top screenshots at 320 and 1440 were visually inspected.

## Controlled publication and actual public readback

Vercel's existing Auto-Assign Custom Production Domains control was observed OFF. The exact merged main SHA was built once as a staged production-target deployment, dpl_E7QYsUckzBCX1NwQDA4DQrLH7Je7. Its rendered release.json matched main and the verified manifest. The official domain still resolved to the old deployment before promotion. After all gates passed, the existing promotion operation was used; the official domain then resolved to the expected new deployment.

On the actual public reader at 1363 by 936 CSS pixels, DPR 1 and visual scale 1, Refresh and Filters both measure 163.546875 by 44px. Their right edge is 1210px, and the three rule clearances are exactly 12px. The document width is 1348px, within the viewport.

The observed date is Luni, 30 noiembrie 2026. The actual source-backed temperature range at observation is −4,9 °C … −4,2 °C and the displayed reference quote is 1 € = 5,3445 RON. These are observations of the interface, not independent weather or financial advice. Every temperature/unit, continuation and currency group fits and remains on one painted line. Values differ from the controlled test because the public forecast is current; source data was not rewritten.

The actual Filters panel opens at 440px wide, from x 770 to x 1210, within the viewport. Escape closes it and returns focus to the toggle. A resting desktop screenshot was inspected after the focus repaint; the controls retain their normal outlines. The public page is preserved for review.

## Limits and recovery

There was no native Safari session in this task. A browser zoom shortcut in the cloud tab left its viewport, DPR and visual scale unchanged, so no native 200% or 400% zoom result is claimed. The demonstrated enlarged-text evidence is the explicit font-stress scenario, together with seven viewport widths.

The public build receipt itself says runtimeVerification: not-attested-by-receipt. Hosted rendering and interaction were therefore observed separately, as recorded above. One desktop readback does not substitute for device-wide field testing or prove all platform components anomaly-free.

Recovery reference is the previous production dpl_3RyTz8DWPVw2veQKwXi7ndmdVPuZ / aad50abb51bacd217e1e96e63b7a8f31395422cd, manifest e315df7802ccaaf64057f8d1b86adfbd1403ce3cd3f338bbe239a45dda46fa99. No unnecessary rollback drill, access change, secret change, database/schema mutation or automation modification was performed.
