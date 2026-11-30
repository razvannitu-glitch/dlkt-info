# Protected Eurostat test-client preparation

## Scope and authority

This is an isolated QA preparation, not a second product release. The product candidate remains PR #147 at 7947246f43d9755f6178b26dab3fe446dd06e13e with manifest SHA-256 e8cfde5807759daadf8f03e7aa21ae286a8e8ad6c83905501fefeb06a4c921d5. Product source, manifests, public JavaScript, credentials omission, data admission, existing public domains and deployment protection are unchanged by this QA branch.

The preparation branch is planning/dlkt-hosted-eurostat-qa-20261130. Its only new executable workflow is a three-minute offline self-test with contents:read and no OIDC permission. The hosted workflow is present for review but matches only refs/heads/codex/dlkt-hosted-eurostat-qa-20261130. That final execution branch must not be created or advanced before the specific access authorization. After authorization, create it from the approved product parent and fast-forward to the exact reviewed QA commit, so the push event and OIDC workflow identity use that immutable reviewed SHA.

The owner already authorized source-only work and isolated QA preparation. The Source Autonomy Policy does not grant new credentials, permissions or trust rules. No trust entry, automation secret, share link, OIDC token, hosted request or protected workflow execution is authorized by this document.

## Acceptance fixed before execution

T1 requires syntax and deterministic negative cases to pass in Node 22 without network or a browser. The request policy must reject lookalike origins, non-HTTPS URLs, userinfo, non-default ports, redirects outside the origin, unsafe methods, existing credentials, newline-bearing headers and token leaks through URLs or other headers. Reports must exclude credentials. The review-window, expected receipt, workload identity and token claims must fail closed.

T2 requires an independent review of the exact test-client commit and workflow triggers. No file in the product candidate may change. The prep branch may execute only the noncredentialed self-test. A passing self-test proves only the pure policies it exercises, not real CDP interception, runner OIDC compatibility or hosted application behavior.

T3 is the later authorized hosted phase. It must use only https://dlkt-info-git-codex-generate-research-admi-2b6f60-dlkt-group-ou.vercel.app with GET/HEAD and the unchanged application. It must reject the old staged identity before browser navigation. The expected product SHA/manifest must match before and after the observation. The science-category card must have its original date, complete credit/licence/source policy, visible content and a real admission response with the exact digest and valid ETag format. A 304 is recorded only if actually observed; no fake clock, fixture API response, data injection or cache bypass may stand in for admission propagation. Receipt reads may request fresh identity; application request/cache policy is untouched.

T4 remains an independent release gate. Visibility alone is not withdrawal. This initial transport/visibility harness must report HOLD and exit nonzero while actual source-specific withdrawal in an already open reader remains UNVERIFIED. It must not synthesize a revocation result or convert a missing hosted gate to PASS. A later exact reviewed extension and real release-path operation are needed for that criterion before any public activation.

Knowledge is the pinned product identity, exact Eurostat card/digest and original source provenance. Trust is the independently reviewed workload, finite editorial window and authenticated provider transport. Action is bounded read-only test traffic; source activation, alias movement and withdrawal are not performed by this client. There is no business uplift or coverage claim from these tests.

## Proposed temporary trust rule, not applied

Use the existing Vercel Custom provider form to add one rule on project prj_3JKAWw8EvzWKNPqFNFxk4iDL2l7P. This additive UI path preserves current entries; the normalized get_project response omits Trusted Sources maps, so an incomplete replacement through update_project is not justified.

The issuer is https://token.actions.githubusercontent.com. In one AND rule, require aud=https://github.com/razvannitu-glitch, repository=razvannitu-glitch/dlkt-info, repository_id=1466510122, repository_owner_id=258917096, ref=refs/heads/codex/dlkt-hosted-eurostat-qa-20261130, event_name=push and workflow_ref=razvannitu-glitch/dlkt-info/.github/workflows/dlkt-hosted-eurostat-qa.yml@refs/heads/codex/dlkt-hosted-eurostat-qa-20261130. Require workflow_sha and sha to equal the actual independently reviewed preparation commit, recorded in the canonical evidence report before the decision. For the Custom provider subject, accept only either documented representation of this same identity: sub=repo:razvannitu-glitch/dlkt-info:ref:refs/heads/codex/dlkt-hosted-eurostat-qa-20261130 or sub=repo:razvannitu-glitch@258917096/dlkt-info@1466510122:ref:refs/heads/codex/dlkt-hosted-eurostat-qa-20261130. All numeric identity and workflow/commit conditions remain mandatory for either representation. This handles GitHub's documented July 2026 immutable-subject rollout without inferring the repository's setting. An unexpected customized subject remains denied. Do not use wildcard claims or silently substitute a later commit.

The only target environment is production. This provider rule permits the matching workload to pass Deployment Protection for ALL protected Production deployments of this project. It is not a server-enforced restriction to one deployment, URL, path or HTTP method. The client imposes its separate exact-origin and GET/HEAD limits. Application-level authorization remains independent. This real scope must be disclosed in the access decision.

No permanent bypass secret or public share grant is needed. The hosted job alone declares contents:read and id-token:write; it has no deployment/admin token or repository-write permission. A token must remain in process memory, be masked before use and never appear in artifacts or URLs. The Chrome profile must be removed after process termination. The temporary external trust rule must be removed and its removal read back after the approved pilot; closing the browser or deleting a branch does not revoke a provider rule.

## Boundaries and recovery

At preparation time the alias still belongs to the old candidate d66db166, so the new receipt check is expected to reject it. A new exact protected production-staged build must be prepared through the already documented no-custom-domain-assignment route before the authorized hosted job can succeed. No build is performed by this QA script.

The product review deadline remains 2026-12-01T15:18:55Z. The client must stop when the remaining window is insufficient; no automatic renewal is permitted. It is one finite viewport/source observation, not a publisher collector, new service, scheduler, telemetry system, generalized browser harness or full UI audit. External images and other off-origin requests are blocked, so screenshots cannot certify their rendering. Any code, trust or target identity change invalidates affected observations and requires exact rechecking.

Primary references read on 30 November 2026 are https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/trusted-sources and https://docs.github.com/en/actions/reference/security/oidc. The former describes all-claims matching, target environment scope and the OIDC request header. The latter defines GitHub-issued workload identity. These references explain capability; they are not user authorization.

## Observed startup correction, 30 November 2026

The authorized 0a9c4ba protected run 46495291396 successfully authenticated and read the exact 7947246f product receipt, then failed while waiting for Chrome's DevToolsActivePort at eight seconds. No application visibility or withdrawal was observed. The temporary external trust rule was removed and removal read back after that attempt.

A separate credential-free diagnostic at 4d07b9d97b07e5382ae26f0433780cc495d92539, run 46496261876, reproduced failure of the eight-second bound: with the same executable selection, profile location and launch flags, the port appeared at 12844 ms. It completed local target discovery, WebSocket connection, Runtime.evaluate of 1+1 and process/profile cleanup. The browser version probe returned empty output, so its version is not attested. Browser-internal background activity is not claimed to be absent.

The only functional correction to the hosted client is the Chrome startup wait from 8000 to 24000 ms, matching the existing main reader QA bound. All origins, methods, issuer/subject/claim restrictions, expiry controls, total workflow limits, content checks, cleanup and HOLD semantics are unchanged. The retained preparation workflow also runs the credential-free startup probe so policy-only tests cannot stand in for browser startup coverage. This is a startup readiness bound, not a change to any content acceptance criterion or reader latency target. The original failure and original reviewed commit remain part of the evidence. No later commit implicitly inherits the exact-SHA access decision for 0a9c4ba.
