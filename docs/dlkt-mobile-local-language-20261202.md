# DLKT INFO mobile, local context and reading-language continuation

Task accepted on 2 December 2026. Source inspected before changes: main
2cb456c1a96bb0b2aab1e149b2ae26945f5f0f6a. Both www.dlkt.info and www.dlkt.ee
pointed to the same production deployment at the start of this work.

## Acceptance contract recorded before implementation

M1. Result cards have one consistent, restrained viewport-entry animation and
touch/keyboard feedback on mobile and desktop. Reduced-motion preferences win.
Content remains visible if observers are unavailable. A locale render or ordinary
refresh must not repeatedly animate the same story. Existing loading-scene
animation remains independently tested; passing Chromium is not Safari evidence.

L1. The mobile strip below the header has a complete location, calendar date and
clear weather/FX controls. The redesign may intentionally increase the previous
single-line height. Its new acceptance is full labels, controls at least 44 CSS
pixels, no horizontal overflow at 320, 360, 390, 430 and 440 CSS pixels, and useful
first-card content above the fixed mobile navigation. Desktop remains compact.
Keep night appearance, RTL layout and the 440px DPR3 enlarged-text check.

L2. Date and weather use the selected/resolved city context. Approximate city
location and a city-centre forecast are not precise device/address observations.
Changing reading language cannot silently change the city. Stale results for a
previous city must not overwrite the current context.

L3. Automatic FX currency follows a supported country mapping. Unknown or
unsupported countries cannot silently become USD. Manual currency selection
remains explicit. The ECB source's date-only reference date is preserved in every
city timezone; a reference rate is not a live retail or bank quote.

D1. The subsequent explicit instruction makes https://www.dlkt.info/ the sole
public origin. Replace active canonical/share URLs, ingress allowlists, provider
identification URLs and operational verification targets. The owner's subsequent retirement instruction supersedes the earlier redirect
proposal. Legacy www.dlkt.ee, info.dlkt.ee and dlkt.ee must be denied at the firewall, never
serve INFO and never retain authenticated origin authority. The .info apex and
Vercel alias still redirect to the sole canonical origin. Preview deployment hosts remain
internal verification surfaces. Identity, account and Connections share strict
served-host checks. Hosted Supabase Site URL, exact locale redirects and email
templates require independent readback; a repository commit is not that evidence.
The owner confirmed office@dlkt.info, home@dlkt.info and contact@dlkt.info.
The current office contact is replaced in source, generated pages and organization
requests. Hosted SMTP sender/reply-to configuration requires independent readback.
The separate DLKT World product is outside this INFO publication.
Historical release receipts retain the addresses actually observed at the time.
Host-bound cookies and browser-only preferences cannot migrate automatically to
a different origin. Users sign in on .info; account-backed records remain tied
to their existing identity. No credentials or browser data cross through URLs.

T1. The real public limitation is recorded: the manual language preference fix
does not translate publisher text. Extend PR163's existing bounded reader for
automatic visible-card projection without creating another provider path.
Retain originals/provenance, cancel stale locale/context/revision work and bound
the request queue. Disabled-provider fixture tests cannot prove live translation
or linguistic correctness. Public activation requires the real provider,
protected credential, approved finite budget and source permissions.

C1. Explain creator subscriptions with official YouTube/TikTok capabilities and
commercial restrictions. No payment product, subscription, social authorization,
provider account or publication rights are created merely by this design work.

## Scope and evidence

Use one writer per source file. Product changes use the existing canonical asset
generation, source-pin verification, release gate and native browser workflow.
No terminal execution in the user's environment. No private message access,
external sending, provider credential change, paid API call or new automation.
Independent review covers the raw final change before publication.

The public mobile/local/domain fixes remain independent of the disabled
translation candidate. Domain publication must verify hosted authentication,
callback destinations and existing links before claiming a complete cutover.
Only observed tests, release receipts and public behavior may be marked verified.

## Operational configuration readback

The production Vercel environment variable DLKT_INFO_CONNECTIONS_ORIGIN was
updated to https://www.dlkt.info and read back with its existing production-only
scope on 2 December 2026. Other environment variables and provider gates were
not edited. This prepares future builds; it is not evidence of a deployed release.
Hosted Supabase authentication settings remain pending administrative sign-in.

## Generation feedback

Generation f4a69f05 compiled strict TypeScript and passed 91 packaging tests.
Its source suite passed 2975 of 2977 tests; the two failures exposed an omitted
motion asset in the packaging test fixture and the previous mobile row-layout
expectation. The fixture now includes both shipped motion assets, and the layout
assertion requires the new full city/date/utility rows declared above. The native
geometry limits remain 174px mobile and 64px desktop; browser acceptance is still
required. The independent location review also found a pre-existing same-ID
geography overwrite in the snapshot event path; the handler now rejects it before
state mutation, with two added DOM tests. These edits require a fresh CI run.

## Native startup observation and bounded repair

The canonical generation for input cecee3a4 passed 91 packaging and 2,979 source
tests with no reported dependency vulnerabilities. Release verification also
passed on fb2ec8ad. Native Chromium observation then exposed a distinct startup
case: a location/context replacement may detach a news node before its native
animation starts. Marking that identity seen immediately suppressed all future
motion for its replacement. This is a product finding, not a passed native gate.

The follow-up controller retains every seen identity and permits at most one
replacement attempt only when the detached original still has native pending=true,
startTime=null and currentTime=0 before cancellation. An already started effect,
connected scope change, focus, touch, reduced-motion or hidden-page cancellation
cannot grant retry credit. The retry state is a subset of the existing bounded
identity memory and does not add timers or an animation queue.

The native observer retains both effects and checks the original ready promise,
cancellation and detached target before allowing a null timeline start. A later
effect for the same identity must still demonstrate real sampled progress. Guard
fixtures reject missing cancellation evidence, borrowing another story's progress,
reversed attempt order, replay after playback and more than two attempts. These
fixtures are not browser evidence. The new source and full native journey require
fresh canonical verification before release.

## Measured mobile density correction

Generation 46970023092 passed 3,124 tests and reported zero dependency
vulnerabilities. Native run 46970738736 then passed the full card-motion journey
at 390 and 1440px, including native touch/focus, locale/theme replacement and
reduced-motion checks. The main 320px geometry gate subsequently failed:
first useful card top 399.625px exceeded the unchanged 360px limit; the Glance
strip measured 165.734375px. City/country/date were complete, every measured
control met the 44px target and forecast temperature units remained on one line.

The follow-up changes only six mobile Glance rules. Utility captions and source
metadata share the first row; values retain the entire second row. The minimum
control height is 48px, with automatic growth and wrapping for longer text.
Outer vertical padding and the utility gap are reduced. Fonts, city/date rules,
desktop, the 174/64px strip ceilings and the 360px first-card gate are unchanged.
Actual geometry must be measured again; the expected improvement is not a pass.

## Current retirement and redesign continuation

On 2 December the owner explicitly requested deactivation, superseding the earlier
legacy-host redirection behavior. Vercel project routing version
6b2f29db-3e0e-4d46-ac07-ee84932f4ac0 replaces only the former INFO canonical rule
with an exact three-host 410 response. The remaining eleven project rules were
read back unchanged. HTTP run 46977754275 found that /mat still redirected to the
separate World product, so the routing rule alone did not meet retirement.
The independently reviewed exact-host firewall deny rule is now first in active
firewall version 3. It has no persistent-IP duration; the existing audience rate
rule was read back byte-identical. Run 46979287395 at 2026-12-02T21:54:05Z then
verified 28 old www/info GET and POST probes as terminal 403 without Location or
INFO markup, old apex as 403, canonical www as 200 and .info apex as 308 to www.
The source configuration mirrors this denial through routes.mitigate.action=deny.
DNS/domain
associations and hosted Supabase configuration are not claimed removed by this
routing mutation. Historical receipts are not rewritten as if their observations
had occurred on the new domain.

The mobile filter redesign follows the owner's supplied 440px Safari screenshot.
The large filter panel must become a bounded, labelled modal with explicit close,
reset and apply controls, predictable focus and no obstruction of its own actions.
Reading language remains separate from source selection and geographic context.
Existing geometry, 44px target and no-overflow requirements remain in force.

## Combined source verification feedback

Generation input 727a2ef66b774fc97eea15bf01a25ba026222d93 compiled strict TypeScript
and synchronized public modules. Run 46980260114 passed 136 packaging tests,
then stopped at 16 failures in the 3,099-test source suite. It did not export a
release artifact and is not accepted as a passing release.

The failures include obsolete language-exclusion and inline-filter test contracts,
a malformed retirement-test string, function-map ordering and the changed legal
update date. The automatic local-article case also exposed a real registration
boundary: the global source allowlist cannot validate local publisher originals.
The correction must use the existing local publisher registry with exact source,
city and URL identity, and retain the stricter global allowlist. Fresh compilation,
source tests and native browser evidence are required for the repaired candidate.

## Canonical combined candidate accepted

Generation run 46983442729 for input cc05b96ee70d5c7d2fac62d75e2fdce7dcaec7ca
passed 136 packaging and 3,104 source tests (3,240 total), strict TypeScript,
release verification, local packaging and the dependency audit with zero reported
vulnerabilities. The complete generated source index and all 20 export preimages
were independently verified before committing the exported artifact. Source hash:
`7b8de3e149f8e7a32bd8a0a35f09954c040c156c9ff109657ad0c4ee566af8cf`.

The full active-source/public/template scan now reports no retired INFO origin or
mail recipient. Earlier failing generation runs are retained as diagnostic evidence;
the later tests correct their actual failures without relaxing the retirement,
filter, freshness, source identity or publication gates. Native browser acceptance
is still required for this exact generated source. Hosted authentication and the
real translation provider remain separate unresolved activation dependencies.
