DLKT INFO — Loading mini-card motion parity — 1 December 2026, Europe/Bucharest.

Status: implementation and scoped browser acceptance complete; publication BLOCKED. PR154 remains open at ac8cb75821471ae126430f2e4c60d8542c1ae631. No main merge, deployment, promotion, collector invocation, source activation, permission change or threshold relaxation was performed in this increment. Existing production remains f90f89568db2cc494ee3f5f37ec9984405f145ab, independently read from https://www.dlkt.ee/release.json during this task.

The user asked for the three DAILY LIFE / KEY THINGS / YOUR DAY loading illustration cards on mobile to have the desktop animation. The supplied screenshot concerns the loading illustration, not article cards. The exact starting source was main f90f89568db2cc494ee3f5f37ec9984405f145ab, Git tree e82e9aa54b797d580f567b92faf3af5dfbcbb26e. Read-only diagnosis of loading.css, iceo.css, reader-theme.css and styles.css found no mobile-only animation suppression. The shared animation stopped after three1.4-second cycles, with0/.12/.24-second delays: all motion finished within4.44seconds even if loading continued. A static screenshot does not establish whether native Safari executed the first cycles or whether the device had reduced motion enabled.

The authored application change is confined to source/public/loading.css. It keeps the existing keyframes, transform origin, vertical0→−9→0px movement, card tilts−13/0/13degrees,1.4-second duration, ease-in-out curve,0/120/240ms delays and all responsive geometry. The same animation now repeats in both actual pending phases, initial and slow. The selector no longer matches error or hidden. The existing prefers-reduced-motion override suppresses animation. Skeleton-card scan animation, requests, eight-second notice, result timing, retry behavior, source admission and classification are unchanged.

The only other authored path is scripts/qa-browser.mjs. Its existing compiled-page, isolated Chromium and loopback transport are reused; no new dependency, workflow or service was introduced. Motion is sampled from actual computed transforms over requestAnimationFrame callbacks, alongside Web Animations timelines and keyframes. This verifies visible motion rather than merely the presence of animation declarations. Generated paths are only SOURCE-PIN.json and source/RELEASE-0.9.46.json.

Authored commit f1fcad0a7bcb8ed45a81d30d22cfbda3f40ecdaf was independently reviewed with no blocking defect within scope. The canonical generator https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46536148064/job/142262493503 passed91packaging and2867source tests, with no failures or skipped tests and audit0. Export framing contained78ordered chunks and239572payload bytes, SHA2565bde83e25860baaa3a797852038b40adf8db5c36d85fec758ffcb81535846c75. The root independently verified payload and file hashes, base hashes, exact input commit, unchanged metadata, all1101source-pin entries and1049manifest entries. Only public/loading.css and the manifest binding changed in the source index. Source index074a9c401a383174b89251c37acff29373c79e12ca499d71d6eb2c2743463dcb. Manifest11b6f53b6bba544748a63070a3e62dc0918bb5c8143aae4543d3eb59d46fe731. The generated import commit is7ff0f0727696c1982e8ffb822c2e0ef84a5cbd16.

Attempt history is retained. The authored-source ordinary verification46536148421 correctly failed SOURCE_INTEGRITY:public/loading.css against the old pin; the canonical generation repaired the binding before candidate acceptance. The first browser candidate46536710627/job142264447101 failed because the new sampler expected effect.getTiming().easing to be ease-in-out, whereas the browser correctly returned linear at that effect level. CSS animation-timing-function applies between keyframes. Final QA-only commit ac8cb75821471ae126430f2e4c60d8542c1ae631 reads the computed CSS timing function separately, preserves effectEasing and raw keyframe easing in evidence, and keeps the same strict ease-in-out assertion, transform/timeline checks and cross-viewport definition comparison. Independent review confirmed a measurement correction, not a weakened criterion. Reference: https://www.w3.org/TR/css-animations-2/#animation-timing-function. No application or generated source changed in that correction.

Exact final release verification https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46536979194/job/142265415631 passed2958tests (91+2867),0failures,0skipped,audit0,verified package and15/15static controls. Its corresponding push verification46536971677/job142265377191 also passed. The older candidate PR verification46536710487 was cancelled after the new commit and is not reported as passing; older push46536668789 passed but is superseded.

The final candidate's first browser attempt46536979323/job142265404267 passed the preceding390px motion lifecycle assertions, then failed the existing independent-card exposure check with a measured fraction of0. One unchanged single-job retry, job142266828523, passed the whole suite. The first failure is retained, and its cause is not established or claimed repaired. No threshold or assertion was changed for that retry. Final report: https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46536979323/job/142266828523.

Independent acceptance of the actual final report passed M01–M04. All three mini cards moved at390px,440px/DPR3 and1440px with equal animation definitions. Mobile observations confirmed coarse pointer, no hover and one touch point. The initial390px startTime was360.624ms for every card; the real slow phase progressed through8249.676→8849.676ms while preserving that startTime. Changing language also preserved it. Normal-motion sample ranges were positive for every card, whereas reduced-motion ranges were exactly[0,0,0] with no active animations at all three widths. Error and successful results likewise produced zero movement and no active animation. A real retry began at a new startTime11476.846ms. The seven existing layout formats320/360/390/430/440/768/1440 all passed; their measured document widths were320/360/390/430/440/753/1425.

Selected measured receipt follows. These ranges are movement observed during approximately600ms samples, not a claim that each sample spans the full1.4-second cycle.

```json
{
  "initial390": {
    "range": [
      6.606120000000001,
      4.056629999999999,
      5.735099999999999
    ],
    "startTimes": [
      360.62399999997297,
      360.62399999997297,
      360.62399999997297
    ]
  },
  "slow390": {
    "range": [
      6.60042635576,
      4.049983109,
      5.384649860000001
    ],
    "currentTimes": [
      8849.676000000027,
      8849.676000000027,
      8849.676000000027
    ],
    "startTimes": [
      360.62399999997297,
      360.62399999997297,
      360.62399999997297
    ]
  },
  "reduced390": {
    "range": [
      0,
      0,
      0
    ],
    "animationCount": [
      0,
      0,
      0
    ]
  },
  "error390": {
    "range": [
      0,
      0,
      0
    ],
    "animationCount": [
      0,
      0,
      0
    ]
  },
  "success390": {
    "hidden": true,
    "range": [
      0,
      0,
      0
    ],
    "animationCount": [
      0,
      0,
      0
    ]
  },
  "parity": [
    {
      "width": 440,
      "dpr": 3,
      "mobile": true,
      "coarse": true,
      "hoverNone": true,
      "ranges": [
        5.94514,
        7.991099999999999,
        8.8761903
      ],
      "reducedRanges": [
        0,
        0,
        0
      ]
    },
    {
      "width": 1440,
      "dpr": 1,
      "mobile": false,
      "coarse": false,
      "hoverNone": false,
      "ranges": [
        5.94553,
        7.99133,
        8.8761898
      ],
      "reducedRanges": [
        0,
        0,
        0
      ]
    }
  ]
}
```

M05 remains BLOCKED by the separate, existing production collection/freshness gate. The first monitor46536710361/job142264446124 at23:27:14.905Z and final-candidate monitor46536979248/job142265403042 at23:28:58.509Z failed collection-state on revision6389. A single final read-only retry46536979248/job142269169514 at23:36:27.812Z still failed, now also fresh-source-check,fresh-scheduled-publication and fresh-durable-readback. The unchanged snapshot was generated at23:21:05.316Z, with last scheduled success23:21:06.354Z,640cards,514publications and50/51available source definitions. Direct public JSON observation during this task confirmed the same generatedAt and card count. Final failure: https://github.com/razvannitu-glitch/dlkt-info/actions/runs/46536979248/job/142269169514.

Existing production runtime logs for deployment dpl_3bh2TJNfwQyi7wYDgfYqKbmdQWHk recorded DLKT_ICEO_REFRESH_PHASE_FAILED snapshot-validate CONTINUOUS_SNAPSHOT_INVALID at23:12:50.577Z,23:23:08.213Z,23:24:58.782Z,23:27:12.171Z and23:31:09.689Z. These are pre-publication failures in existing main. The grouped runtime-error query returned no error clusters, while the subsequent targeted warning-log query exposed these warnings; absence of error clusters was not treated as proof of health. The precise invalid snapshot field is not identified by the existing safe code and remains unverified.

An independent read-only code trace established that X-ICEO-Collection-State is delayed when a stored ready collection has refreshedAt older than240000ms; otherwise it exposes the stored state, including backoff. The failed monitor alone does not distinguish delayed from backoff. Public GET does not trigger collection. No manual collector request, policy bypass or shortened threshold was used. The existing public homepage browser run46536979373/job142265405079 passed320/390/768/1440 with0mutating requests; this shows usable existing pages and is not fresh collection or deployed candidate proof.

Production publication was not attempted. The Vercel Production Auto-assign Custom Production Domains checkbox was freshly observed unchecked; it was not changed. The previous public release receipt matched main f90f89568db2cc494ee3f5f37ec9984405f145ab and manifest e17d0e88b4684fc4965cdcb478313cf424c7a36cc7865b9ae05a4ac3954d8b33. No rollback was attempted or needed for this unpublished increment.

Limits: compiled Chromium fixtures and mobile emulation are not native iOS Safari execution. The original screenshot is not an animation timeline. Reduced Motion is preserved as the platform stop mechanism; no complete WCAG compliance claim is made. W3C reference for user-controlled moving content: https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html. The single unchanged browser retry does not diagnose the earlier exposure failure. The separate collection incident is not repaired by this CSS change.

The existing canonical X-01 remains REVIEW with approval none and35tasks preserved. This document records scoped evidence, not a new task tracker or approval. Resume publication only after the collection validation incident is resolved and verified, then revalidate exact candidate/main identity and applicable release gates before staging and promotion. Source admission and unrelated project work remain outside this increment.
