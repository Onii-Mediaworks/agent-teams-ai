# Engineering backlog

IDs are stable; do not renumber. Status: `todo`, `doing`, `done`, `blocked`.
Size: S (under a day), M (days), L (weeks). "Upstreamable" means the change
makes sense without any organization-specific design.

## Active goal · API-1 · Implement the full Agent Teams control API

**Status** — doing. An authorized operator must be able to configure, run,
supervise and recover teams through the API. Use the [control API audit](CONTROL-API-AUDIT.md)
as a baseline and the [target inventory](CONTROL-API-SCOPE.md) as the scope. Track all eleven areas in its gap matrix, including operations
that already exist on only one surface. Record tests and implementation
references as each milestone closes.

### Milestones

- [ ] **Discovery interoperability** — Publish the [proposed web OpenAPI description](API.md#recommended-integration-pending-implementation), test UTCP conversion from a remote origin and verify the approved tool subset.
- [ ] **0. Control contract** — Discovery, schema, health and actor reads exist.
      The [authenticated control routes](CONTROL-API-DELIVERY.md) now have scoped
      status, replay and receipts. Cancellation and full audit coverage remain open.
      Verify cancellation races, repeat requests, restart and cross-team denial.
- [ ] **1. Team setup** — Provision offline, bind workspaces, edit configuration,
      resolve runtime, preview access and launch readiness, checkpoint and renew.
- [ ] **2. Existing controls** — Expose run controls, leftover runs, archive,
      duplicate, schedules, organization, provider and usage reads consistently.
- [ ] **3. Grants** — Request, check and withdraw grants. Bind approvals to the
      exact payload and keep approval decisions on authenticated human surfaces.
- [ ] **4. Organization** — Manage roles and relationships, reject cycles and
      orphans, preview impact and imports, and export configuration.
- [ ] **5. Routing and spend** — Validate routes, enforce budgets, distinguish
      estimates from measurements and refuse unknown costs or paid fallback.
- [ ] **6. Work coordination** — Handle readiness, blockers, bounded delegation,
      idempotent dispatch, decisions and reviews.
- [ ] **7. Automation** — [All ten scheduler commands](API.md#scheduler-coverage) have HTTP routes. Support resumable events, retries, deduplication,
      simulation and holds that preserve manual control.
- [ ] **8. Knowledge and policy** — Expose skills, knowledge, integration and
      policy registries with validation and previews.
- [ ] **9. Recovery** — Export audit history, detect drift, inventory backups,
      preview restore and retention, redact support bundles and support maintenance holds.

### Completion criteria

- Map every audit row to a tested operation or a documented human-only restriction.
  Verify HTTP, MCP and UTCP discovery against the shared catalog and desktop
  behavior. Enforce actor and team permissions at execution, including after
  access changes. Never allow agents to grant themselves authority.
- Test reads and previews with writes, launches, messages and inference disabled.
  Require idempotency keys, revision checks where applicable, receipts and
  readback for writes. Confirm retries cannot duplicate work.
- Pass all nine steps of the audit's synthetic acceptance scenario and the
  per-phase tests in CI. Record evidence here before marking the goal done.
  Keep production rollout and live workforce changes separate from acceptance.
- Use [local Penpot](UI_PLAN.md) for the operator workflows that accompany the API.

## P0: Security and enforceable governance

| ID | Item | Size | Depends on | Upstreamable | Status |
| --- | --- | --- | --- | --- | --- |
| SEC-1 | Replace prefix-based "safe commands" with a fail-closed read-only parser | S | — | yes | done |
| SEC-2 | HTTP/MCP launches and creates cannot disable approvals or widen permissions unless the operator opts in | S | — | partly | done |
| SEC-3 | Authenticate the HTTP API; give the app, each runtime, and each human a distinct credential | L | ADR 0002 | partly | doing · Desktop API guard independent of sandbox mode, named web sessions and [API tokens](API.md) implemented. Verify runtime and MCP coverage. |
| SEC-4 | Standalone server: default to loopback, require auth before binding elsewhere | S | SEC-3 for the auth half | yes | done |
| SEC-5 | Default launches to manual approval (today an omitted flag means "skip permissions"), including scheduled tasks | S | PERM-2 so teams do not stall invisibly | no | done: an omitted flag now means manual approval on the IPC, HTTP and scheduled paths; only an explicit true skips prompts |
| SEC-6 | Run each team in an OS sandbox: scoped filesystem, no application data, scoped credentials, egress limits | L | — | partly | in progress: opt-in, needs a real agent trial ([sandbox](SANDBOX.md)) |
| SEC-7 | Protect permission state from agents: `team.meta.json`, `.claude/settings*.json`, inbox-borne `permission_response` | M | SEC-6 | partly | in progress: settings and hooks are read-only in the sandbox; team metadata and inboxes are not yet |
| SEC-8 | Authorization model: organization, department, team, agent, task, resource; deny by default; higher scopes cannot be widened from below | L | SEC-3 | no | todo |
| SEC-9 | Enforced budgets: stop or refuse launches at a limit (provider-side key limits meanwhile) | M | — | yes | done upstream: per-team "block launch" and "stop team" budget actions |
| SEC-10 | Audit what credentials and environment variables runtimes inherit; pass only what each needs | M | — | yes | in progress: sandboxed teams no longer inherit non-provider credentials |
| SEC-11 | Constrain `cwd` and `worktree` on remote launches to registered project roots | S | SEC-8 | partly | todo |
| SEC-12 | "Allow all" on the approval sheet silently turns on team-wide auto-approve; make it explicit and confirmed | S | — | yes | done |

## P1: Permission and approval management

| ID | Item | Size | Depends on | Upstreamable | Status |
| --- | --- | --- | --- | --- | --- |
| PERM-1 | Re-deliver pending approvals from main when the renderer loads | S | — | yes | done |
| PERM-2 | Persist approval requests with states pending, approved, denied, cancelled, expired, orphaned (append-only journal in the app data directory) | M | PERM-1 | yes | done |
| PERM-3 | Reconcile on startup and runtime exit: a request whose run is gone becomes `orphaned` or `cancelled`, never silently pending | M | PERM-2 | yes | done |
| PERM-4 | Persist per-team approval settings across launches; named profiles | M | — | yes | in progress: settings persist; named profiles not started |
| PERM-5 | Approval queue view with history; notifications deep-link to a request | M | PERM-2 | yes | done: history in Settings; a notification click focuses the window, where the approval sheet already shows pending requests (oldest first, not the one clicked) |
| PERM-6 | Subscribe to or poll OpenCode pending permissions instead of waiting for a delivery | M | PERM-2 | yes | todo |
| PERM-7 | Anticipated-permission records on tasks, distinct from runtime requests and review | M | PERM-2 | no | todo |
| PERM-8 | Authenticated approval API | M | PERM-2, SEC-3 | partly | todo |
| PERM-9 | Unknown permission state must not render as approved | S | — | yes | done |

## P2: Runtime reliability

| ID | Item | Size | Depends on | Upstreamable | Status |
| --- | --- | --- | --- | --- | --- |
| REL-1 | Make the hardcoded 8 s timeouts configurable and raise the cold-start default | S | — | yes | done: provider startup checks |
| REL-2 | Surface preflight and bridge failures in the UI with a failure class (network, auth, quota, config, defect) | M | — | yes | done: launch and create dialogs show the class, what to do and whether retrying helps, above the specific hint (`FailureClass`, `ProvisioningFailureNote.tsx`) |
| REL-3 | Review and enable existing runtime recovery (retry, backoff) by default where safe | S | — | no | done: on by default for new installs; existing configs deliberately keep their saved choice (changing that is the owner's call) |
| REL-4 | Verify no path falls back to a different or paid provider; add a regression test | M | — | yes | in progress: Codex fix and a test that a stored Anthropic key is never used outside API key mode; a key from the shell environment is no longer passed through unless API key mode is chosen |
| REL-5 | "Blocked" is a visible member state distinct from "active" for every runtime | M | PERM-2 | yes | done: member cards show blocked (needs your approval, sign-in needed, usage limit reached, needs setup); connection problems and retries in progress are not blocks. OpenCode requests still arrive late until PERM-6 |
| REL-6 | Orphaned session and process reconciliation after crash | M | — | yes | in progress: stale OpenCode hosts are reaped at startup; teams with recorded runtime pids still alive after a restart are now logged (nothing is stopped); a notice with a Stop button (only for processes whose command line names the team) is shown in the app; no automatic stop |
| REL-7 | Investigate context exhaustion and session renewal | M | — | — | todo |
| REL-8 | Enforce `blockedBy` on task start and completion (upstream issue 618) | S | — | yes | done upstream (`assertDependenciesResolved`) |

## P3: Management plane

| ID | Item | Size | Depends on | Status |
| --- | --- | --- | --- | --- |
| MGMT-1 | Evaluate upstream's hosted-web work (issue 135, PR 252) before designing our own | S | — | done: not reusable, see [decision 0003](decisions/0003-web-ui.md) |
| MGMT-2 | Extract team lifecycle and approvals behind transport-neutral application services | L | PERM-2 | todo |
| MGMT-3 | Headless service mode with full team control | L | MGMT-2, SEC-3 | todo |
| MGMT-4 | Browser UI parity: approvals, tasks, supervision, live updates | L | — | in review: [web UI](WEB_UI.md), needs the desktop app running |
| MGMT-5 | OIDC login (Authentik) behind a reverse proxy | M | MGMT-3, SEC-8 | in review: OpenID Connect, LDAP, proxy and local sign-in |
| MGMT-6 | Sign in with plain OAuth 2.0 services that lack OpenID Connect, such as GitHub (owner wants this eventually) | M | MGMT-5 | todo |
| MGMT-7 | Server mode: run teams on a server with no desktop session (owner is considering it; see MGMT-3) | L | MGMT-3 | todo |

## P4: Organization and multi-user

| ID | Item | Depends on | Status |
| --- | --- | --- | --- |
| ORG-1 | Human users, department membership, roles | SEC-8, MGMT-5 | in progress: users and configurable roles; department membership not started |
| ORG-2 | Departments as enforced boundaries for messaging, tasks and resources | SEC-8 | todo |
| ORG-3 | Human assignment and human-agent communication | ORG-1 | todo |
| ORG-4 | Delegation, dissent and escalation records | ORG-1 | todo |

## P5: Development pipeline toolkit

Users connect their own source hosts, CI/CD and other tools, and teams work
through them. Design: [decision 0005](decisions/0005-development-pipeline.md).

Already in the app, from upstream: skill management, MCP servers, plugin install,
the app's own MCP server, read-only GitHub pull requests, and outgoing
notifications.

| ID | Item | Size | Depends on | Status |
| --- | --- | --- | --- | --- |
| INT-1 | Connections, credential storage, per-team grants, approvals and history | L | SEC-8 | in progress: grants, approval prompt, history, agent tools, drop-in connectors and the Integrations page built |
| INT-2 | Full GitHub management, including Actions | L | INT-1 | in progress: repositories, issues, pull requests, CI runs and releases; access, secrets and settings not yet |
| INT-3 | Generic connections: MCP, UTCP, OpenAPI, incoming and outgoing webhooks | L | INT-1 | todo |
| INT-4 | Forgejo and Gitea, with their Actions and Woodpecker | M | INT-2 | todo |
| INT-5 | GitLab and Jenkins | M | INT-2 | todo |
| INT-6 | Bitbucket, Azure DevOps and other CI systems | L | INT-2 | todo |
| INT-7 | Gerrit, SourceHut, deployment tools and registries | L | INT-2 | todo |
| INT-8 | Grant skills, MCP servers and plugins per team and per agent | M | INT-1 | todo |
| INT-9 | API tokens with roles, so other systems can assign work and read results | M | INT-1, MGMT-5 | done · [Machine scopes, user roles and team binding](API.md#credentials-and-boundaries) |
| INT-10 | Pipeline view: task, branch, pull request, build and deployment together | M | INT-2 | todo |

## P6: Infrastructure tools for agents

What agents need to manage infrastructure. Each follows the same rules as P5:
the user grants it per team, the app holds the credentials, and risky actions
ask a person.

| ID | Item | Size | Depends on | Status |
| --- | --- | --- | --- | --- |
| INF-1 | Remote systems: run commands and move files on granted machines over SSH, with every command recorded | L | INT-1 | todo |
| INF-2 | Disposable local sandboxes (containers or VMs) that a team can create, use and discard | L | SEC-6 | todo |
| INF-3 | Containers, VMs, Kubernetes and infrastructure-as-code: plan freely, apply with approval | L | INT-1 | todo |
| INF-4 | Monitoring and logs: read metrics and alerts, and turn an alert into a task | M | INT-3 | todo |
| INF-5 | Tools that are not language models, for work they do faster or more reliably: code search and indexes, static analysis, test and build caches, local classifiers | M | INT-3 | todo |
| INF-6 | Hardware acceleration where a tool can use it, such as a local GPU | M | INF-5 | todo |

## P7: Bots, team setup and desktop connectors

Approved plan for Orca Bots-style features (stablyai/orca, MIT). A bot is an
existing team plus a link to a chat channel. The app holds the token and does the
sending; agents never see it. No hosted relay, and nothing is posted without the
owner approving the exact text in the app or web UI. Items are in build order.

| ID | Item | Depends on | Status |
| --- | --- | --- | --- |
| BOT-1 | Finish the approval queue, including requests that are not tool use, such as a chat post (PERM-5, PERM-9) | PERM-2 | done: the ledger records message requests; nothing creates them until BOT-7 |
| BOT-2 | Finish visible failures (REL-2, REL-5) | PERM-2 | done |
| BOT-3 | Team setup helper: propose teams, roles, models and handoffs from a description and a project; create nothing until confirmed | BOT-1, BOT-2 | [Planner chat and draft review implemented](WEB_UI.md#team-planner). Project import pending |
| BOT-4 | Install an Agent Teams connector into Claude and ChatGPT desktop; show and ask before changing their config, keep a copy, uninstall cleanly. Check first what each app supports | BOT-1, BOT-2 | todo |
| BOT-5 | Discord connection on the Integrations page: token, team, channels, who can ask (only the owner by default). Outward connection only | INT-1 | todo |
| BOT-6 | Incoming only: a mention from an allowed person becomes a task marked as outside input; the team's sandbox must be Active | BOT-5, SEC-6 | todo |
| BOT-7 | Replies through the approval queue; a failed send is shown and never silently retried | BOT-1, BOT-2, BOT-6 | todo |
| BOT-8 | Slack, GitHub mentions and Telegram on the same path | BOT-7 | todo |
| BOT-9 | Schedules and event triggers | SEC-5, BOT-7 | todo |
| BOT-10 | Always-on server mode; ask before exposing anything, including incoming webhooks | MGMT-3 | todo |

## Engineering health

| ID | Item | Status |
| --- | --- | --- |
| ENG-1 | Sandboxed local dev and test script | done |
| ENG-2 | Confirm which upstream CI workflows are meaningful on the fork; disable the rest | todo |
| ENG-3 | Fork versioning and a rollback-capable release and install procedure | todo |
