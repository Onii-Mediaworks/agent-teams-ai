# Engineering backlog

IDs are stable; do not renumber. Status: `todo`, `doing`, `done`, `blocked`.
Size: S (under a day), M (days), L (weeks). "Upstreamable" means the change
makes sense without any organization-specific design.

## P0: Security and enforceable governance

| ID | Item | Size | Depends on | Upstreamable | Status |
| --- | --- | --- | --- | --- | --- |
| SEC-1 | Replace prefix-based "safe commands" with a fail-closed read-only parser | S | — | yes | done |
| SEC-2 | HTTP/MCP launches and creates cannot disable approvals or widen permissions unless the operator opts in | S | — | partly | done |
| SEC-3 | Authenticate the HTTP API; give the app, each runtime, and each human a distinct credential | L | ADR 0002 | partly | in progress: team and operator credentials while the sandbox is on; per-human not started |
| SEC-4 | Standalone server: default to loopback, require auth before binding elsewhere | S | SEC-3 for the auth half | yes | done |
| SEC-5 | Default launches to manual approval (today an omitted flag means "skip permissions"), including scheduled tasks | S | PERM-2 so teams do not stall invisibly | no | todo |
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
| PERM-5 | Approval queue view with history; notifications deep-link to a request | M | PERM-2 | yes | in progress: history in Settings; deep links not started |
| PERM-6 | Subscribe to or poll OpenCode pending permissions instead of waiting for a delivery | M | PERM-2 | yes | todo |
| PERM-7 | Anticipated-permission records on tasks, distinct from runtime requests and review | M | PERM-2 | no | todo |
| PERM-8 | Authenticated approval API | M | PERM-2, SEC-3 | partly | todo |
| PERM-9 | Unknown permission state must not render as approved | S | — | yes | todo |

## P2: Runtime reliability

| ID | Item | Size | Depends on | Upstreamable | Status |
| --- | --- | --- | --- | --- | --- |
| REL-1 | Make the hardcoded 8 s timeouts configurable and raise the cold-start default | S | — | yes | done: provider startup checks |
| REL-2 | Surface preflight and bridge failures in the UI with a failure class (network, auth, quota, config, defect) | M | — | yes | todo |
| REL-3 | Review and enable existing runtime recovery (retry, backoff) by default where safe | S | — | no | todo |
| REL-4 | Verify no path falls back to a different or paid provider; add a regression test | M | — | yes | todo |
| REL-5 | "Blocked" is a visible member state distinct from "active" for every runtime | M | PERM-2 | yes | in progress: member cards show a pending approval |
| REL-6 | Orphaned session and process reconciliation after crash | M | — | yes | todo |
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

## P5: Integrations

Teams and agents need to work with the organization's own infrastructure.

Already in the app, from upstream: skill management (create, import, edit,
review), MCP servers (catalog, install, custom, health checks), plugin install,
the app's own MCP server for outside agents, read-only GitHub pull requests, and
outgoing notifications (chat services and webhooks to public HTTPS addresses).
Not present: Gitea, Forgejo, UTCP, incoming events, API tokens for other systems.

Proposed rule: the app holds each integration's credentials and makes the calls
itself. An agent gets named actions that its team has been granted, never the
token, and risky actions go through the same approval requests as other tools.

| ID | Item | Size | Depends on | Status |
| --- | --- | --- | --- | --- |
| INT-1 | Integration core: credential store, per-team grants, approvals and history for every call | L | SEC-8 | todo: design needs the owner's approval |
| INT-2 | Forgejo and Gitea (one adapter, shared API): repositories, issues, pull requests, CI status | M | INT-1 | todo |
| INT-3 | GitHub actions beyond the current read-only monitor, on the same interface | M | INT-1, INT-2 | todo |
| INT-4 | API tokens with roles, so other systems can assign work to teams and read results | M | INT-1, MGMT-5 | todo |
| INT-5 | Incoming webhooks: a push, issue or alert creates a task for a chosen team | M | INT-4 | todo |
| INT-6 | Grant skills, MCP servers and plugins per team and per agent | M | INT-1 | todo |
| INT-7 | UTCP tool sources alongside MCP | M | INT-1 | todo |
| INT-8 | Infrastructure connectors on the owner's list, and outgoing webhooks to private addresses they allow | ? | INT-1 | todo: needs the list |

## Engineering health

| ID | Item | Status |
| --- | --- | --- |
| ENG-1 | Sandboxed local dev and test script | done |
| ENG-2 | Confirm which upstream CI workflows are meaningful on the fork; disable the rest | todo |
| ENG-3 | Fork versioning and a rollback-capable release and install procedure | todo |
