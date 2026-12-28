# Historical upstream review refs

This fork's live development baseline is the 15 December owner-owned source.
Older upstream review branches are not release branches. Their exact Git
history is valuable, but mutually incompatible source experiments and
hardcoded review workflows are not interchangeable with current behavior.

The editor tab language classifier was recovered from
`776a38e5f665475d3a09e7c9abf23b30f10d46de` as the compatible cherry-pick
`95211c03584f826ad19402cd7a3da209c18780a5`: the original function and output
labels are unchanged; metadata imports no longer load CodeMirror syntax
catalogs. The original review regression is retained.

## Retained historical diagnostic workflows

The following exact November review tips contain only a review-specific
workflow as their final commit. Their parents are already ancestors of the
listed still-inspected source candidates. Each workflow targets a pinned old
upstream SHA, creates no product functionality, and triggers on its own
temporary review branch. The current fork no longer carries the legacy
provider Host package these lanes were designed to qualify. Restoring these
workflow files into the active tree would add obsolete automatic builds and
would not establish current qualification. These exact commits are retained
as Git ancestry (not asserted to be current implemented behavior).

| Exact review tip | Specific evidence | Parent source preserved in |
| --- | --- | --- |
| `4863d37deb2dd74e029bbb53fc273d7f74cc9ae0` | H6 non-mutating merge-conflict inspection | `17164b9e04` |
| `69599da6b75d4476e88b9447fb0f818f8c4f8617` | H6 exact TS7/index-control diagnostic | `17164b9e04` |
| `b512ad023b62c8984583f772d93c883b42e4de6d` | earlier exact TS7/index-control diagnostic | `17164b9e04` |
| `2f06dce97e5f6f42badfb1345169e3d9686394b8` | H7 four finite desktop lanes, explicitly not full acceptance | `776a38e5f6` |
| `8e0f09f3b84e3c9c1e75e19ca58b786b3d4d6401` | H2 four finite desktop lanes, explicitly not full acceptance | `776a38e5f6` |
| `a1de1b4febf9804ba07f0cb0fd59d78e8f3112fa` | H6 four finite desktop lanes, explicitly not full acceptance | `776a38e5f6` |
| `78de5c815dbcad39b1040efd1e0c065b79d9bddc` | H8 four finite desktop lanes, explicitly not full acceptance | `776a38e5f6` |
| `41587997128915e73f3b9aee0682dfbfac6ff8a4` | H3 original Darwin Review diagnostic lane only | `776a38e5f6` |

The independent source candidates and other historical hosted-web/current
provider implementation alternatives remain under source-aware inspection.
No wholesale merge of the removed legacy agent Host, old pinned vendor
catalog, WorkSync SQL import architecture, or alternative hosted-web
activation flow is implied by retaining this evidence.

## PR317 exact architecture-review revisions

The 18 temporary PR317 exact tips form a single history chain whose maximal
tip is `c5c40f914f8854602beda855b981aac34ee3736b`. From the earliest review
tip `8b51916a11` through this maximal tip, all 31 review commits modify
only the then-current `scripts/ci/feature-*` AST analysis and
`test/architecture/` fixtures, not product runtime code. None of the
18 individual tip changes' paths remain in the 15 December tree. The
current fork uses `check-team-provisioning-architecture.mjs`,
`team-provisioning-architecture-baseline.json` and ESLint feature
boundaries; the old generic analyzer is a separate obsolete architecture
implementation, not a safe current CI graft. Its exact source and tests
remain recoverable as history, without claiming the current, narrower
guard provides every old analysis guarantee.

The later PR317 team provisioning source alternatives remain under review.
The following exact intermediate refs are preserved through the maximal
history tip:

- `review/hosted-web-pr317-exact-16affc558` — `16affc55895ae15a0d5773f9bdfe9c32250e2df5`
- `review/hosted-web-pr317-exact-288ccb904` — `288ccb9046c83d4ec6fb331b56865e8f63bf7e67`
- `review/hosted-web-pr317-exact-45dda8239` — `45dda82396b05d9ffc5af4f9f5944bedcfc631a5`
- `review/hosted-web-pr317-exact-474410a4d` — `474410a4daa11e2f132c1ba9728d5ef028429023`
- `review/hosted-web-pr317-exact-4a74eed` — `4a74eed09611c22303926a4d16f6b0949ff1d9d4`
- `review/hosted-web-pr317-exact-4bc854141` — `4bc8541416005f8638c48d27ac677f0c29937ed5`
- `review/hosted-web-pr317-exact-6dcf16704` — `6dcf167041834e9a82ca4aaffa3dad9fd159851d`
- `review/hosted-web-pr317-exact-8b51916` — `8b51916a116b5502d849e55348c324682146938f`
- `review/hosted-web-pr317-exact-a5c411509` — `a5c4115091cd806f30d3d0adb80d5de3538d6de4`
- `review/hosted-web-pr317-exact-a7dd7e533` — `a7dd7e5338cb78f0dd3e96b3cb4779a60a2fb6e0`
- `review/hosted-web-pr317-exact-bab1c43f3` — `bab1c43f33df6a4093550100fabfa24b6f02cb17`
- `review/hosted-web-pr317-exact-bbb8bfe` — `bbb8bfe6f386a56a152c7d6b752684778ecd161a`
- `review/hosted-web-pr317-exact-c5c40f914` — `c5c40f914f8854602beda855b981aac34ee3736b`
- `review/hosted-web-pr317-exact-c8928c7` — `c8928c7dcd59914807842caf4630879d77089fde`
- `review/hosted-web-pr317-exact-cc6bb2d` — `cc6bb2db8205b9d4785965ed48a42c1e5a2005eb`
- `review/hosted-web-pr317-exact-d2a6993` — `d2a6993b151ced4963c6ce243d9b103473d5f7f1`
- `review/hosted-web-pr317-exact-d6ae60c90` — `d6ae60c9012bdf514f73272c4d6b65b107b26485`
- `review/hosted-web-pr317-exact-db1eb8d8b` — `db1eb8d8b0dfdb49849f998b6945ab2e878f1495`

## Phase 0 remediation and exact fallback coverage

The July Phase 0 evidence tip
`5c2288686f6ac4f5d1f8a961634563a1994d41c6` (see exact parent below) is
retained as history, not as a replacement hosted-web design.

The 15 unique commits contain historical documents, experimental backup
spikes, and four committed product/test changes. Their dispositions in
the current fork:

- `ebf710b97f` enabled the pinned SQLite native dependency. Current pnpm
  11 workspace uses explicit `allowBuilds.better-sqlite3: true`; the old
  pnpm 10 `onlyBuiltDependencies` field must not be reinstated.
- `b0118cd9c5` removed redundant provisioning non-null assertions.
  Current API test already uses the typed required API values without
  assertions.
- `e1dfff43f7` preserved approval timeout rejection handling. Current
  synchronous-capture + Promise rejection path retains the same failure
  handling and retry semantics, with regression tests for synchronous
  rejection/claim release.
- `c1b8e3fe69` corrected an environment-dependent SQLite fallback test.
  The actual test is recovered in this branch: native worker availability
  and initialization rejection are injected explicitly while keeping
  current journal-replication assertions. Both injections are verified.

Current focused editor, fallback, approval timeout and API tests passed
137/137 on pinned Node 26.12.1 and frozen pnpm 11.22.0 dependency graph.
Old phase-specific docs, handoffs and backup research tools remain
recoverable via Git history; they are not reintroduced into the active
web-remote/control-API architecture or treated as current acceptance.

## Intermediate inherited refs

These remaining historical names now point to commits already reachable
from the preceding explicitly retained histories. They add no new source
or commit objects when retained as independent branches. The commit SHA
continues to identify the complete original source. Alternative old
hosted-web/provider-host runtime behavior is unqualified on the current
fork, and later maximal source candidates still require separate review.

- `review/frontend-parity-e2e-r1-20261115-105552` — `9acd65ba51c0b3059a3056ad4ea5f149fae9454e` (docs: plan three bounded E2E follow-ups)
- `review/hosted-web-phase-00-remediation-fastgate-w3-v1` — `5c2288686f6ac4f5d1f8a961634563a1994d41c6` (docs(hosted-web): add Phase 0 W1 W2 review evidence)
- `review/hosted-web-phase-02-canonical-source-v17-r1` — `11db7aea9ba9c7c4c6eabc777a4aa75e4cf302dc` (fix(hosted-web): run node:test architecture suites in CI and de-stale doc entry points)
- `review/hosted-web-phase-02-foundation-arch-security-v17-r1` — `39f98d62089a345c58f10bead0e5610b5c2a0b2d` (docs(hosted-web): plan phase 2 identity lanes)
- `review/hosted-web-router-policy-51685` — `51685f6331ba73c106f067ba194e05b188eb430e` (docs(hosted-web): unblock agent onboarding through the phase router)
- `review/hosted-web-runtime-ingress-merge-v52-r1` — `cbe3958fb92355b00837cc77cea3828dc08280df` (feat(hosted-web): integrate guarded runtime ingress)
- `review/hosted-web-unaudited-drift-4e18-source-v18-r1` — `4e18a1e1f55e4ae11d4248c0ebd5ce787c5b06c6` (docs(hosted-web): add the built-code context map and align router prose)
- `review/provider-host-h6-integrated-main-20261124` — `17e7a17970724f0d2e9173face4b1b8a648049e6` (merge(host): integrate checked V2 probe fixes with current frontend parity tree)
- `review/provider-host-main-integration-20261123` — `048d12870a38781fb3b893c4b127b25c537e8cbf` (test: preserve string types in team-scoped cleanup fixture)

## Remaining H4/H5 diagnostics

Two further November PR1220 review tips each add precisely two commits
to an already retained source ancestor, modifying only their pinned
temporary review workflow. Both preserve review-only finite E2E evidence,
not product behavior or current qualification.

- `9575ea2284cf2d9bdf6381c25e967d1c900f5879`: H4 finite lane and
  Git index stat-cache correction; source parent `77cc9dc655` reachable.
- `54631332767152aa91c5b6bf964b15c1621ac94a`: H5 finite concurrent-read
  diagnostics and corrected parent assertion; source parent
  `ae193bf191` reachable.

Their obsolete review-triggered workflows are retained in history only.

## Remaining H7/H8 and M8 qualification alternatives

- `17164b9e04ea243a22d6be546d0362a0cf5a66fc` (including H7
  `730be6f3b4537a3d2a1bc82e3520db4ecdeb842c` and H8
  `1662084eeb9caaccbb72e758573dd8abc4f0dfb3`): the already retained H6
  source advances only old `packages/legacy-agent-host/` credential and
  source-read implementations/tests plus the obsolete exact review CI file.
  The current fork has removed that package and routes runtime provider
  management through its current feature. These are not applicable live
  patches and do not prove current runtime performance/currentness.
- `eff86200e06aae5c9a32ae9c7860a6315309e679` and
  `8984a0bf6dc2ff52123a5fb3549dd9815dda0a52`: the M8 old Host
  integration was a merge of the native main source `e876918f36` (already
  an ancestor of current main) with the alternative retained old Host
  branch. Its final independent runtime change at `4b26cc83a7`, moving
  the roster-removal snapshot helper, is byte-identical in the present
  `editTeamRuntimeChanges.ts` and imported by the live Edit Team dialog.
  The remaining fixture changes corrected old TS/lint issues; current
  pinned native TS7 **all nine configs passed**, current four affected
  test files passed **55/55**, and current source-size/architecture and
  scoped lint gates passed. The two exact pinned CI control workflows
  are retained as history only, not restored as automatic builds.

These five historical review names are now ancestors of the current
branch without reviving old Host dependencies or qualifying old runtime
claims. The other PR1220 source recovery/merge and hosted lifecycle
alternatives remain source-specific inspection work.

## PR1220 provider recovery and integration

The last seven commits of `776a38e5f665475d3a09e7c9abf23b30f10d46de`
were inspected against current fork source, not simply discarded:

- The editor classifier extraction is recovered in `95211c0358`, with
  formatting in `b8d6c4a43c`; pure classifier parity across 126 inputs
  and the 98 current editor/CodeMirror tests passed.
- `39d9c31dfe` strengthens the old cold store read regression with actual
  gateway claim counters. The compatible regression now executes both
  pre-claim and post-commit failures through the **current** public storage
  methods with a real isolated native SQLite gateway. A cold metrics read
  makes no implicit claim and leaves the durable outbox intact; an explicit
  retry issues one actual gateway claim. The native file passed 49/49. Its
  obsolete primary-incarnation reset fixture is not revived: current
  prepared authority rejects foreign ownership and fresh-primary recovery,
  with these cases exercised in the same native suite.
- `03173dc063`, `422b577fdc`, `627e3c17c6`, `a39aac4846`, and
  `c15af0dbf5` optimize or instrument the removed legacy-agent-host provider,
  its native model probe, registered process and old driver lifecycle tests.
  Current OpenCode readiness is handled by the native readiness bridge,
  handshake and runtime policy under `src/main/services/team/opencode/`.
  The old path and its directly imported fixtures no longer exist. These
  are retained as source history only; no claim is made that the obsolete
  process/ownership performance observations qualify current behavior.

`5f002cfee5fb9319a1c996346447bfc1bbae4660` is an old two-parent
review integration. Both its parents are already retained; its tree is
byte-identical to parent `15deedada01348d9ed838d580ff5316726baae05`.
Re-merge diff is 60 lines removed in three old
`scripts/legacy-agent-host/` UI test/control files, none present in current
fork. Therefore this last merge adds exact source ancestry but no missing
live product delta. The old deadline evidence is historical, not a current
qualification result.

## July PR317 final r45 partial admission

Unlike the removed old Hosted provider package, the approval preview
security work has a real live equivalent. The current desktop IPC used
an unbound absolute path and opened it without pending-request authority,
allowing a call unrelated to an active approval. The old r45 preview
policy and platform readers are recovered with current preload/renderer
contract and pending authority maps in commit `c67319a122316888a096b34fd1e002898ce4d3cd`.
A caller must supply exact pending team/run/request/path, only Edit/Write
are admitted, and the approval identity is checked again after reading.
The recovered native reader refuses symlinks, hard links, traversal,
non-files, and changed path identity; short reads and size are bounded.
Actual Linux native and registered IPC plus renderer tests passed 330/330
executed; eight Windows-native tests skipped on Linux. Windows helper
source and its transport/mock checks are preserved, not a Windows native
qualification. Existing nine native TypeScript configurations, scoped
lint, source-size and team provisioning architecture gates passed.
Browser preview remains unsupported by the current HTTP client.

The r45 branch is **not** fully admitted: its attachment generation,
transactional metadata/rollback, and hosted authority histories remain
under review. Current task attachment save writes directly to the final
path and metadata later in the IPC caller; current deletion still unlinks
then checks and recursively removes an apparently empty directory. Old r45
has separate generation, deletion journal and mutation coordinator.
These are genuine outstanding deltas requiring source-aware qualification,
not grounds to claim that all r45 behavior was already implemented.

A further bounded task-attachment recovery landed in `c938ef249327efca9375be59adc8410194e88c74`:
current atomic-create publication preserves a concurrent exact-path
winner rather than overwriting it, the existing process-wide keyed mutex
serializes same-task ID admission within the current process, ambiguous
existing identities are refused, and empty-directory cleanup uses atomic
nonrecursive removal. Five direct native filesystem regressions plus 289
registered IPC tests passed (294/294); scoped lint, nine TypeScript
configurations, file-size and architecture guards passed. The test for
an external exact-path winner simulates its publication at the filesystem
link boundary, rather than claiming a full multi-process stress run.
Cross-process different-filename uniqueness, metadata+bytes transactions,
durable deletion intent and compensation remain outstanding. No review
ref containing those missing behaviors should be discarded on the basis
of this partial recovery.

Cross-process task-attachment stage `94cb2be2ea` restored the exact
historical pinned locking coordinator and ID-only publication target.
Frozen pnpm verified all integrity entries; two actual independent Node
processes racing the same ID with different filenames produced one winner.
The final transactional attachment recovery `4535384cff70e38bc609e73818a1dce0de390f19` restores strict
new UUID/base64 admission with legacy reads, file generation receipts,
no-clobber publication, metadata-failure compensation (including whole
comment batches), deletion intent/pin lifecycle, owner-fenced backup
settlement and internal generation-artifact refusal during restore.
Recovered 46 original native storage/crash/race tests. One exposed a
current shared removal regression: rename may have detached the exact
transaction target despite reporting ENOENT. The fix resumes only an
existing transaction-owned detached path after its exact validation and
records durable removal proof; original test now passes without a waiver.
Actual registered save/delete/comment IPC failure fixtures and configured
startup/ordinary backup tests prove current task metadata and attachment
bytes are reconciled before journal completion. Foreign or unavailable
reference authority fails closed. Combined 11 native suites **486/486**;
all nine current TypeScript configurations, scoped lint, file-size and
provisioning architecture passed. These are process/filesystem fault
fixtures, not a claim of power-loss safety across an unqualified platform
or current controller's preexisting best-effort metadata fsync.

The final July change-review remount/selection fixes were not obsolete.
The original four decision-replay/selection tests failed against the current
fork (stale file decisions, stale hunk/hash refs, cross-file selection clear).
The current duplicate-entry renderer retains its newer per-entry identity
and draft guard but now synchronizes decisions before passive editor setup,
reads latest refs at replay, and scopes selection cleanup to the actual entry.
History remount paths now resolve scoped bulk descriptors, deduplicate
current slash aliases and preserve case-sensitive path identities. Recovered
actual keyed CodeMirror cleanup regression and new same-disk-path duplicate
coverage; all 15 current renderer tests passed, all nine TypeScript configs,
scoped lint and architectural/file-size gates passed. Commit `fcc7ed9dec3f72784379fd80ca665d82b15aeee1`.

The July terminal review was also live: three baseline fixture failures
exposed a destructive blank-history close, focus after a rejected SDK
command, and confirmation retargeting after a session change. Current
terminal operations now share exact session/kernel/team scope, keep focus
and modal state isolated, and treat every non-prewarmed terminal close as
potentially destructive. The existing localized warning was restored.
Current task creation now normalizes and validates related/blockedBy IDs
before the actual registered IPC path hands them to storage. Native terminal
renderer 101/101 and registered IPC 293/293; current web-remote auth,
runtime-control, task-board commands and IPC combined 509/509. Nine
TypeScript configurations and architecture/file-size guards passed; scoped
lint had nine preexisting fast-refresh warnings and no errors. Full locale
validation still reports preexisting missing keys; the modified key and
all 30 unchanged catalog structures/placeholders were independently checked.

The July r45 and five AST alternatives (r35/r36/r38/r40/r41) are preserved
as exact history after these active fixes. The other alternatives differ
in old feature-boundary AST machinery and unmounted hosted authority,
runtime-ingress and shadow comparator prototypes, not a current product
entrypoint. The old task-board hasher adjustment was test-only and the
current native command tests pass with the current class. Eight old
'baseline' commits are empty; the find-my-way security update is already
pinned to 9.7.0. Do not revive the obsolete feature composition tree;
historical merge parents retain all original code for inspection.

## August alternate hosted product and current production recovery

The five final August references (720fc627, d7167159, d2a636b7,
780efa96 and the duplicate 720fc627 ref) form one ancestry. The
current fork retains its Authentik-capable web-remote/control API,
not the alternative hosted-web controller. These are different trust
boundaries; the HTTPS actor does not prove a provider process's owner.

The historical cancellation fix `face7881f2` was not present in the
current production boundary (its exact preimage was present). Restored
nine original regression fixtures beside current coverage; seven failed
before the fix. Recovered exact owned-stop coalescing, retry of retained
failures, and fencing against a newer run. The current+restored 33 tests
pass; nine related current lifecycle/provider/trust/metadata/IPC suites
passed 683/683. The historical v11/v12 backup migration fence is for an
alternate internal-storage schema; the current migration list ends at v7,
so transplanting a migration number would be wrong.

The historical process ownership fix `8693e96024` exposed three actual
baseline failures. A recorded numeric process group alone can authorize
unrelated later processes once its root exits. The current implementation
now records birth-verified membership only while the original root exists;
after root exit it retains only matching known members, allowing the current
detached descendant handling through verified surviving parent identities,
never adoption of an unknown process merely because its PGID matches.
Missing or non-detached spawn proof fails closed. The close-only Windows
handle release (`4d9f6cd7c2`) also failed before the fix; ownership and
close-time stream unit suite now passes 58/58. A real Linux disposable
launcher plus detached child was terminated and verified through the
current entrypoint. Actual Windows/macOS runtime is not qualified.
Current file-size ratchet remains unchanged; policy is extracted into its
own focused module.

No signed owner/socket runtime activation was enabled or claimed ported.
At exact 720fc627 both production eligibility and orchestrator capability
constants in HostedApprovalRuntimeAdmissionComposition.ts are false.
Disabled composition revokes, rather than admitting. Its frozen
`docs/hosted-approval-activation-v2-contract.json` explicitly requires a
coordinated three-gate built-artifact E1 qualification, including exact
orchestrator and OpenCode provider atomic-reply capability. It binds
manifest v4, owner-image and OpenCode executable digests, a pinned
Ed25519 SPKI and exact contract digest, proof-last HMAC challenge,
persistent lifecycle socket birth identity and the final WAL/provider
effect token. The current fork has no compatible orchestrator peer,
manifest/owner lease producer or cross-artifact release E1. Reusing an
OIDC/LDAP/API actor, adding a standalone cryptographic helper, or enabling
only a product gate cannot safely replace those capabilities. Preserve the
entire inactive alternative as exact ancestry for a separately authorized
cross-artifact implementation. This historical merger does not enable
the alternate hosted controller, release its binaries, or imply parity
for all historical architectures, platform targets or future policies.
