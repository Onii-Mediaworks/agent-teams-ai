# Architecture record

State of the code at the fork point (`314f7affc9`). "Verified" means read in
source by this fork's maintainers; it does not mean observed in a running
deployment. Anything inferred is marked.

## Components

| Component | Location | Role |
| --- | --- | --- |
| Electron main | `src/main`, `src/features/*/main` | Owns team lifecycle, runtime processes, approvals, persistence, IPC and the HTTP API |
| Preload | `src/preload`, `src/features/*/preload` | IPC bridge |
| Renderer | `src/renderer`, `src/features/*/renderer` | React + Zustand UI |
| HTTP API | `src/main/http` (Fastify) | Control API used by the MCP server and browser mode |
| Standalone server | `src/main/standalone.ts`, `docker/` | Read-mostly browser mode with no team control |
| MCP server | `mcp-server/` (FastMCP) | Tools that agents call |
| Controller | `agent-teams-controller/` | Task/message/review file operations; calls the HTTP API for runtime operations |
| Runtime | external `claude-multimodel` binary, pinned in `runtime.lock.json` | Runs Claude and Codex agents; bridges OpenCode |

`src/main/index.ts` (about 3,700 lines) is the composition root, and
`src/main/ipc/teams.ts` (about 4,900 lines) holds much of the team behaviour
behind IPC. Newer code follows a feature-slice layout under `src/features`.

### The runtime is an opaque dependency

The runtime ships as binaries from `777genius/agent_teams_orchestrator_binaries`.
The source repository `777genius/agent_teams_orchestrator` carries no license,
so this fork does not treat it as something it may modify or redistribute.
Consequences:

- Tool-permission semantics inside the runtime cannot be changed by this fork
  and have not been audited.
- Enforcement the organization relies on must live in the application, in the
  OS sandbox, or at the provider.

## Persistence

| Data | Store |
| --- | --- |
| Team config, metadata, launch state, inboxes | JSON files under `~/.claude/teams/<team>/` |
| Tasks | JSON files under `~/.claude/tasks/` |
| Work-sync, journals, command ledger, templates | SQLite via `src/features/internal-storage` (migrations in `internalStorageMigrations.ts`) |
| Approval settings | In memory in main; mirrored in renderer `localStorage` |
| Pending approvals | In memory only |

There is no single authoritative store. Agents run as the same OS user as the
application and can read and write all of the files above.

## Control surfaces and trust boundaries at the fork point

**Historical snapshot.** The following table predates the authenticated web server, desktop API guard and standalone access changes. For the current access model see the [API guide](API.md), [Web UI](WEB_UI.md) and [desktop sandbox](SANDBOX.md).

| Surface | Authentication | Notes |
| --- | --- | --- |
| Electron IPC | Renderer only | The only way to answer an approval |
| HTTP API, desktop | None. Loopback bind plus Host/Origin check (`registerBoundControlHttp`) | Any local process, including any agent with a shell, can call it |
| HTTP API, standalone | **None.** Binds `0.0.0.0`, CORS `*`, no Host check | Must not be exposed to an untrusted network |
| MCP tools | None; caller supplies `teamName` | No notion of which agent or department is calling |
| Files under `~/.claude` | OS user | Shared by the app, all agents, and the user |

**There is no identity model.** The application cannot distinguish an
administrator, a lead, a worker, or an unrelated local process. Every
authorization feature depends on introducing one; see
[decisions/0002](decisions/0002-authorization-boundary.md).

## Permission and approval lifecycle

1. A launch with `skipPermissions !== false` (the default when omitted) runs the
   lead with `--dangerously-skip-permissions` and OpenCode with
   `permission: 'allow'`.
2. In manual mode the lead raises `control_request` on stdout; native teammates
   send `permission_request` through the lead inbox; OpenCode requests are
   listed lazily after a message delivery reports `permission_blocked`.
3. Main applies `shouldAutoAllow`, otherwise holds the request in a `Map` and
   pushes one IPC event to the renderer.
4. Settings are reset from the launch flag on every launch
   (`initializeToolApprovalSettingsForLaunch`).

Nothing can list pending requests, so a renderer reload loses them while the
runtime keeps waiting (default timeout action: `wait`).

## Verification of the operations research

An external research pass over v2.19.0 was supplied with the fork. Its claims
were rechecked against the fork point.

| Claim | Result |
| --- | --- |
| Approvals are push-only, in memory, with no list call | Verified |
| Settings reset on every launch; per team only | Verified |
| "Safe commands" is a bypassable prefix allowlist | Verified, and broader than reported: `$(…)`, newlines and relative redirects also passed. Fixed, see [decisions/0001](decisions/0001-agent-originated-launches.md) |
| MCP `team_launch`/`team_create` accept `skipPermissions` | Verified. Additionally `extraCliArgs` accepted flags such as `--allowedTools`. Both gated, see decision 0001 |
| HTTP API has no approval routes or auth | Verified |
| Desktop HTTP API is limited to loopback | Verified, including Host/Origin checks |
| Organizations are not authorization | Verified (stated in the feature README) |
| Budgets only alert | Consistent with source; scheduled runs alone pass `--max-budget-usd` |
| 8-second hardcoded timeouts | Verified: provider preflight, provider diagnostics, Codex app-server client |
| `blockedBy` is not enforced | Consistent with source; enforcement only affects initial status |
| Scheduled tasks skip permissions by default | Verified (`ScheduledTaskExecutor.buildArgs`) |
| OpenCode permissions discovered lazily | Not independently re-verified |
| Faded-check icon for unknown permission state | Not independently re-verified |

## Existing reliability machinery

`src/features/team-runtime-recovery` already classifies runtime failures and
schedules retries with capped backoff. Both the transient-error and rate-limit
retries are **off by default**. Reliability work should extend this feature, not
add a parallel one.

## Tests

The repository has a large Vitest suite plus separate suites for the MCP server
and controller, and many desktop E2E workflows. Baseline results for this fork
are recorded in [DEVELOPMENT.md](DEVELOPMENT.md#baseline).

## Not yet investigated

Context exhaustion and session renewal; orphaned runtime process cleanup;
OpenCode bridge failure paths; credential storage and what runtime environments
inherit; token-usage accounting accuracy; the external-agent-connection
permission model.
