# Football context classification correction, 30 November 2026

## Observed defect and primary evidence

The owner screenshot shows the ProSport Mbappe/Antonio Sivera match incident under Sanatate. Current main and public deployment are 4ad5088bdf9c4e426147ecbd9df51dca95cf0183. The public /api/iceo response generated at 2026-11-30T19:48:55.407Z contains exact card 55bbb363381a2306f5a86d8d, content hash 96b80700d4c074b8492a3e8d2de2074b2d24e245ca6296d23811e52fa2c338a1, with URL-bound JSON-LD sections Campionate Externe, Fotbal Extern and La Liga. The untouched record is in source/tests/evidence/prosport-football-context-20261130.json. The 661-card response is a partial snapshot, not an audit of every stored publication.

The original publisher page https://www.prosport.ro/fotbal-extern/campionate-externe/spania/kylian-mbappe-antonio-sivera-conflict-real-madrid-deportivo-alaves-20579616 identifies La Liga and reports a football match exchange. The term spital is part of the quoted exchange. No article body, photo or transformed publication metadata is copied.

The shared classifier already prioritizes bound publisher metadata. All three observed section labels are missing from its precise section-only vocabulary; its URL fallback also lacks these segments. It therefore falls through to the medical headline expression on spital. The previous handball fix covered a different branch of this vocabulary and did not establish complete category coverage.

## Outcome and protected behavior

Add those three observed editorial sections to the existing precise publisher-section mapping. This covers the same football desk independently of player name or headline vocabulary. Keep title, identity, date, verification time, hash and acquisition provenance untouched. Do not assign all ProSport articles to Sport, add a player-name exception, remove valid medical vocabulary, expand URL/keyword inference, change the metadata binding validator or collapse contradictory sections.

Use the same corrected projection in compiled and public reader modules, stored corpus reads, category filters/counts, exact revision lookup and reader continuation. Advance only the existing page/source cursor order marker r9 to r10 because reclassification changes offsets. Keep the persisted corpus format/order version intact. No database write, schema, source acquisition, CSS, layout, dependency, access grant or Eurostat admission change.

## Acceptance criteria established before execution

C1. The untouched observed card passes material-hash/archive validation and yields Sport with publisher-metadata basis in both compiled and public modules.

C2. Each of the three exact labels works independently and as a hierarchy, for neutral headlines and sporting quotes containing medical, financial or warfare terms. Binding to another URL, labels used only as keywords, geography, approximate labels and publisher identity alone cannot manufacture Sport.

C3. Precise Health, Economy and Culture sections on the same publisher retain their categories. Real medical headlines remain Health. Conflicting precise section categories remain ambiguous with a neutral headline.

C4. A controlled epoch containing the unchanged original and separate health/unknown controls produces coherent All/Sport/Health/Other pages, counts and corpus digest. The validated corpus adapter and exact-revision lookup use only existing reads and preserve original content.

C5. Reader continuation follows All/Sport/Health changes consistently. Correctly signed prior r9 page and source cursors expire before corpus reads, preserving the existing r8 and older rejection tests.

C6. Existing canonical generation, strict compilation, release tests/integrity and final offline browser QA must pass. Generated JS and manifests are imported only from the verified bounded export. Independent review examines raw authored changes and final generated differences.

C7. Release identity and actual original card/category on www.dlkt.ee must be observed separately from controlled tests. An expired or missing original does not count as a successful live category observation.

## Execution and evidence boundaries

One isolated branch derived from current main, codex/generate-sport-context-20261130, with root as sole writer. Use existing GitHub/Vercel workflows and standard build resources. One initial generation and its final verification are planned; another attempt needs a concrete newly diagnosed cause. No new recurring job, service, external account grant or paid feature is introduced.

The user requests correction of the displayed classification. The pending Eurostat exact-client access decision remains separate and unexercised. Source/admission eligibility is unchanged. Record executed tests, independent review, deployment and public observations in the existing canonical planning record. A passing bounded correction is not proof of universal semantic accuracy.

## Owner-requested general context rule

After the bounded football correction, the owner explicitly requested a general safeguard for this recurring class of error. The scope is extended before execution to the shared title/discovery/editorial inference and saved-interest projection, with the original football correction retained. This requires another canonical generation because the requested behavior is broader than the first passing narrow candidate.

G1. Classify from independently supported context. Bound precise sections and known URL sections remain usable. A term inside a quotation cannot by itself determine any of the 17 news categories. Exact publisher information can still classify a fully quoted headline.

G2. Use one shared quotation-aware inference projection across direct taxonomy rules, legacy headline rules, the existing explicit care-delivery exception and discovery/interest handling. The original title, source evidence and content hash remain untouched. Quoted text must not reappear through stale discovery hints, topic defaults or publisher-wide specialist defaults.

G3. Distinguish conflicting precise sections from absent/unrecognized metadata. Verified contradictory sections stop single-category inference, including the care-delivery override. Unbound metadata is ignored and cannot manufacture a conflict. The existing Retail Medicine care-delivery exception remains for independently stated context on a broad Business section.

G4. Parse quotations with a bounded linear scan. Support straight, English, Romanian/German, French and Japanese delimiter pairs. Apostrophes within names, contractions, possessives and numeric measurements are not opening quotes. An unmatched opening quote makes title-only inference abstain; precise independent metadata remains usable. A sentence boundary replaces a removed quotation so adjacent fragments cannot create a new phrase.

G5. Confirm the rule with all 17 category controls, multiple quote styles, real external narrative for every category, metadata conflicts, discovery/interest recovery and specialist fallback negatives. Preserve genuine medical, financial, crime, disaster, sporting and cultural context outside quotations, including game/movie titles and the existing figurative tsunami case.

G6. Existing full release checks, generated-module parity, independent review and public original-card verification remain mandatory. No new service, AI provider, arbitrary confidence score, schema, telemetry, source request budget or acceptance exemption is introduced.

This is a general evidence-priority and quotation-context safeguard, not complete natural-language understanding. It may leave quotation-only or conflicting articles without a supported category. It does not claim that every figurative phrase or unsupported publisher section is recognized. Current source windows, editorial/source admission and all other release constraints remain unchanged.


## Review corrections and deliberate policy changes before release

The first general-rule generation at a6a29bfa66e66a5998d6c664025dc10ee167947a ran 2806 application tests: 2801 passed and five failed. The 91 packaging tests passed. No generated export from this attempt was admitted and nothing was deployed. Independent raw-code review also held the candidate on three boundary defects: an internal plural possessive could prematurely close a single quotation, Japanese quotation marks incorrectly required spaces, and quoted-title editorial/interest inference lost reviewed non-English narrative context.

The followup separates ASCII apostrophe/measurement guards from unambiguous typographic delimiters. A trailing ambiguous single-quote closure makes headline inference abstain; it cannot expose the remaining quoted words. Locale-aware editorial and interest projections use the existing reviewed vocabularies with only the source URL edition marker retained, never its section or publisher default. The quoted-title interest branch also recomputes when no legacy discovery hint is present. Original source records stay unchanged.

The historical Guardian political-realignment fixture retains its independent political subject using a paired direction-plus-electoral-wave context rule, with physical movement and diagram controls. It does not depend on the quoted slogan, a person's name or publisher identity. Discovery provenance basis is retained when correcting an existing hint.

Two old expectations deliberately change under G1/G3: conflicting precise Economy and Science sections now abstain, and the original Spanish title with warfare only inside a quotation abstains in title-only discovery. Its exact bound Guerra en Ucrania metadata still classifies the untouched original correctly. Neither source binding nor any release gate is relaxed. The original failed checks and the independent review remain part of the task evidence.


The c8a28e1d16023a7523e0a055823257e86a33cc98 generation passed all 91 packaging and 2810 application tests, but independent review still held release: an intervening quotation reset the single-closure ambiguity marker, and a Romanian/German mixed opener could close early at an inner English opener. That passing export was not admitted. The followup retains the bounded set of candidate closing marks across later spans and rejects orphan typographic endings; exact nested/mixed regressions cover both reported routes, plus independently bound metadata and valid nested-quotation controls. ASCII double quotes adjacent to letters remain quotation delimiters; numeric inches retain their opening guard. This closes a concrete reviewed boundary, not a claim that arbitrary malformed natural language has a uniquely recoverable parse.


The c2fcad82069f23e642e3d8450952397587992948 generation passed 91 packaging and 2811 application tests. Independent review prevented admission again because the outside-span ASCII double-quote ambiguity check also rejected a numeric inch mark after an earlier quotation and successive valid Japanese ASCII quotations. The corrected boundary retains persistent ambiguity tracking for single marks, rejects an opening-shaped ambiguous double mark inside an open span, and preserves ordinary numeric measurements and continuous-script closings after sentence punctuation. Positive tests exercise both measurement orders, multiple quotations and Japanese full-stop/question/exclamation endings; all nested false-positive regressions remain intact. No passing superseded export is treated as the final release.
