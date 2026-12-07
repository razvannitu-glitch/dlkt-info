# dlkt-info

DLKT INFO — Daily Life. Key Things. AI-powered global and hyperlocal information intelligence platform.

## Source and verification

Changes to news acquisition, grouping, category filters and pagination follow the [news feed acceptance rules](AGENTS.md).

The application lives in `source/`. Its release manifest verifies the application and database contract. `SOURCE-PIN.json` pins every source file, including documentation, configuration and assets. The repository root provides reproducible packaging for the existing DLKT INFO Vercel project.

Use Node.js 22. Run `npm run setup` to install the locked dependencies. Run `npm run typecheck`, `npm test`, or `npm run verify` from the repository root. `npm run build` compiles the application. `npm run verify:release` also verifies the complete source pin and the application's release gate.

After an intentional, reviewed source change, update the corresponding release-manifest hashes and run `npm run source:pin`. This records the complete source index and synchronizes the public Vercel configuration. Run the release gate before deploying the new pin.

## Deployment

The only official platform and production URL is `https://www.dlkt.info/`. `dlkt-info` is an internal repository and project label, not a separate public platform. A deployment on a legacy hostname or a `vercel.app` hostname does not satisfy the publication requirement.

Before publishing, verify the project that owns `www.dlkt.info` separately from the deployment targeted by its alias; these can differ. Publication is complete only after the official hostname resolves to the approved deployment and the requested behavior is verified directly at `https://www.dlkt.info/`. A successful build or a check on another hostname is insufficient. If domain access prevents that final association, report publication as blocked rather than complete.

Vercel uses `node bootstrap.mjs`. The bootstrap verifies the pinned source, the production project and protected configuration, and the exact database readiness fingerprint and activation receipt. It builds a temporary copy, creates the reviewed public surface, and emits its API handlers and assets without modifying `source/`. No sandbox archive, historical Git repository, or external source download is required.

`npm run package:check` checks source and public configuration without contacting a service. `npm run package:local` compiles and emits the public surface into the ignored `.dlkt-local-build/` directory. Source files, root API wrappers and configuration stay unchanged. This local mode is refused on Vercel and does not attest production readiness.

Production credentials belong in the existing Vercel project's protected environment. Keep secrets and generated output out of Git. External account providers remain subject to their explicit verification gates. A build does not apply database migrations, promote a deployment, or enable a provider.

## Reading language

After `npm run setup`, run `node scripts/qa-live-reader.mjs --reading-languages ro fr` with Node 22 and Chrome (`DLKT_CHROME_BIN`). The existing scheduled and manually dispatched live-reader workflow runs this check on the published edition. The reader test switches languages on the Bucharest homepage and checks the visible title and summary against their source or reviewed reading. For native copy the audit also checks the text of each field with an offline language detector. Short or ambiguous fields can remain unconfirmed. A missing field or a foreign original remains in the sample and prevents a complete-reading result. The check blocks translation requests before transmission and reports reading available without an external provider call. A passing sample covers the pages, languages and edition in its report. The separate interface and layout checks continue to run on pull requests.

A saved manual language always wins, including over a conflicting entry URL. Without a manual preference or explicit language link, the current approximate IP-country language is the starting point; unsupported national languages fall back through browser preferences to English. Changing the information city does not change the language. English remains available. The homepage continuation keeps eligible originals across source languages; edition-filtered endpoints and an explicit source-language filter can narrow them. External translation requires the applicable publisher permissions and provider authorization. The public reader can display DLKT-authored, source-bound readings without calling a translation provider. See `source/CONTEXTUAL-EDITION.md` for coverage limits, local-news promotion and acquisition rules.

### Publish reviewed readings

The live-reader language check saves the validated edition inputs in a private sibling directory under the runner temporary directory. Its seven-day QA artifact contains the editorial queue with source URLs and evidence fingerprints. Use the public edition pages captured for the chosen locale. Run `npm run build` and `node scripts/prepare-reviewed-readings.mjs --pending pages.json previous-catalog.json` to identify missing or changed readings. The output covers the supplied pages. Capture each continuation for edition-wide coverage. Review the original reporting and supporting evidence. A draft supplies the original URL, an independently written title and informative summary in the reading language, and evidence URLs with review notes. Bind corrections to the fresh evidence digest reported by the pending command. Cite every original in a grouped story.

Run `node scripts/prepare-reviewed-readings.mjs --catalog pages.json drafts.json previous-catalog.json` to assemble the updated catalog. The previous catalog is the latest `readings/<locale>.json` on the `dlkt-newsroom` branch. Keep other current readings, remove withdrawn or expired rows during editorial review, and use a fast-forward update against the head you read. Reconcile concurrent updates against the new head before publishing. Each catalog has a 1 MiB delivery limit. The branch contains data and its deployment opt-out. A newsroom update requires no website release. Inspect the matching revision through `/api/news-page?view=readings&lang=<locale>` and in the visible card. Record the edition, language, position and original links. A missing or changed source stays pending until a new reading has been checked. Publishing the catalog delivers reviewed copy and does not generate new prose.

## Prelaunch control and production identity

The public homepage is generated from `source/public/iceo.html`, not the historical `source/public/index.html`. Every verified public package includes `/release.json` containing the exact source release-manifest SHA-256, version, revision and an optional sanitized Git SHA. This is **build provenance only**. It deliberately never discloses database identifiers, credentials, private API configuration or a false runtime-health attestation.

The official site remains `noindex, nofollow` with `robots.txt` blocking general indexing during prelaunch. To inspect the static output after `npm run package:local`, run `npm run qa:prelaunch`. This deterministic test fails on homepage drift, invalid or missing assets, broken internal links, release-receipt mismatch, missing static accessibility hooks, legal navigation, source attribution and unexpected SEO exposure. It also emits **explicitly unverified** requirements: real-device visual/keyboard journeys, live source availability, live database verification, publisher licensing, consumer-law review, payment flow and official deployment alias parity.

The static preflight is a **necessary but insufficient** release gate. Its passing result must never be presented as approval for public search indexing, a finished subscription launch, validated browser layouts or deployment to `www.dlkt.info`. A deliberate public-launch change requires switching SEO controls and this gate together after the outstanding security, editorial, operational and commercial checks are independently verified. The Vercel preview build currently fails closed on `BUILD_IDENTITY` because production OIDC attestation is mandatory; do not remove that control merely to get a preview URL.
