# Reader-language release proof

The regular public smoke checks layout, navigation, cadence and source links. Its
`languageAcceptance.status` is `NOT_RUN`, even when `LIVE_READER_PASS` is
reported. Neither a French interface nor agreement with the production catalogue's
fallback counts as reader-language evidence.

Run the focused comparison on an anonymous 390 px Chromium viewport:
```sh
DLKT_REVIEWED_READER_LANGUAGE_EVIDENCE=/path/to/reviewed-bucharest-edition.json \
  node scripts/qa-live-reader.mjs
```

The review input is independent of the UI, API text and the production fallback
resolver. Approve both fields and their rights for each admitted card before
using them as expected results. Include:

- `commit` (the exact Git commit in the public release receipt), `epoch` (string)
  and `revision` (number) of one immutable edition.
- `context`: `cityId: "683506"`, `countryCode: "RO"`, `sourceScope: "all"`,
  `filter: "all"`, `period: "recent"`.
- One `cards` entry for each reviewed first-page card: `kind` of `news` or
  `discovery`; `id`; exact HTTPS `source`; and `copy`, keyed by selected
  locale with independent `title` and `summary`. News entries also have
  `story`, the event key. Discovery copies also have `afterNews`, their
  expected position. Omit a locale from an entry if no eligible copy should be
  shown. Include a news event with independently distinct RO and FR text in
  both fields. Keep source checks and editorial attestation with the input.
- Collect a new comparison if the public release or edition changed. Do not
  copy the site's current display into the expected results, or inject text
  into the browser to obtain a pass.

The probe uses the real city and language controls and observes normal GETs.
It must match all visible news and discovery cards on the tested page for the
RO → FR → RO journey. Visible news must also match every delivered first-page
news key in order, even if a missing card was omitted from the review input. It keeps translation POSTs blocked, does not call any
provider and fails focused acceptance if the page tries to translate at read
time. Original articles are not opened. A focused pass is not the 120-cell
launch check, physical iPhone Safari evidence or an assertion about later pages.

Offline positive and negative checks:
```sh
node --test tests/reader-language-evidence.test.mjs tests/live-reader-readonly.test.mjs
```
