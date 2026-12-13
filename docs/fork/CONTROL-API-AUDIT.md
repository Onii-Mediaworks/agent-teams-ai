# Control API audit and phased plan

Historical baseline. Read the [current implementation and gaps](CONTROL-API-DELIVERY.md) and [complete acceptance criteria](CONTROL-API-SCOPE.md) alongside this phased plan.
Method: file and symbol search of the `testing-ui` branch. It is not an exhaustive read of every file, so "missing" means "not found by search" and should be re-checked at the start of each phase. All examples are synthetic.

## 1. Surfaces that exist today

| Surface        | Where                                                                                      | What it covers                                                                                                                                                                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP server     | `mcp-server/src/tools/*.ts`, catalog in `agent-teams-controller/src/mcpToolCatalog.js`     | 59 tools: tasks, kanban, review, runtime callbacks, messages, cross-team, group chat, processes, work sync, pipelines, five team tools plus connection info                                                                                                                                             |
| Local HTTP API | `src/main/http/*.ts`, `src/main/http/teams/*`                                              | About 60 routes: config, projects, search, notifications, SSH, updater, teams (list, get, launch, stop, force-stop, runtime, board target, member diagnostics, work sync, OpenCode callbacks, cross-team targets). It is the same server as the browser UI and has no per-operation authorization today |
| Desktop IPC    | `src/preload/index.ts`, `src/shared/types/api.ts` (`ElectronAPI`), feature preload bridges | Everything the screens use                                                                                                                                                                                                                                                                              |
| Feature slices | `src/features/*`                                                                           | Organizations, approval history, token usage, sandbox, leftover runs, team controls, archive, schedules, web-remote roles, internal storage                                                                                                                                                             |
| Services       | `src/main/services/**`                                                                     | Team data, provisioning, schedules, backups, approvals ledger, runtime lanes                                                                                                                                                                                                                            |

Reusable building blocks already in the fork:

- **Idempotent commands.** `src/features/application-command-ledger` records a command id, an idempotency key and a payload hash. Outcomes include started, duplicate completed, already started, conflict, and `unknown_after_timeout`, so a client can learn the committed result after a reconnect. Tests are under `test/features/application-command-ledger`. It is already used by `src/features/task-board-commands/core/application/TaskBoardCommandFacade.ts` and `src/features/team-provisioning/main/composition/createTeamMemberSettingsFeature.ts`.
- **Roles and permissions.** `src/features/web-remote/core/domain/roles.ts` defines `view`, `work`, `approve`, `operate`, `admin` and the roles owner, operator, member, viewer. Nothing is granted by default.
- **Approval ledger.** `src/main/services/team/approvals/ToolApprovalLedger.ts` and `SavedApprovalSettings.ts` (tests in the `__tests__` folder beside them) hold tool-approval decisions and per-team settings.
- **Organizations.** `src/features/organizations` (core use cases, JSON repository, IPC and HTTP adapters). Tests: `core/application/__tests__/ManageOrganizationStructureUseCase.test.ts`, `core/domain/__tests__/organizationGraph.test.ts`, `main/infrastructure/__tests__/JsonOrganizationStructureRepository.test.ts`, `test/features/organizations/TeamDirectoryOrganizationAdapter.test.ts`, `test/renderer/api/httpClient.organizations.test.ts`.

## 2. Gap matrix

Status key: **Exposed** (reachable on the surface named), **Internal** (implemented, no API), **Partial**, **Missing** (not found).

### 1. Connection and discovery

| Capability                         | Status  | Evidence                                                                  | Gap                                                                           |
| ---------------------------------- | ------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Application identity               | Partial | MCP `app_get_connection_info`, `/api/version`                             | Add build commit, channel, API version, data-root identity                    |
| Capabilities and operation schemas | Partial | `agent-teams-controller/src/mcpToolCatalog.js` lists MCP tools            | No cross-surface capability list, no schemas with privileges and side effects |
| Health and degraded causes         | Missing | No aggregate health found                                                 | New                                                                           |
| Caller identity and grants         | Partial | Web sign-in principals in `web-remote`; MCP callers carry team and member | One `actor` operation that works on every surface                             |
| Async operation status and cancel  | Partial | Application command ledger records outcomes                               | No list, lookup or cancel surface over it                                     |

### 2. Organizations and relationships

| Capability                                          | Status                        | Evidence                                                                                                    | Gap                                                                                        |
| --------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Create, update, move, remove units; place teams     | Internal and desktop and HTTP | `OrganizationsElectronApi` in `src/features/organizations/contracts/api.ts`; `registerOrganizationsHttp.ts` | Not on MCP. Remove is the only removal; archive and restore do not exist                   |
| Typed relations                                     | Partial                       | `OrganizationRelationKind` in `contracts/dto.ts`: contains, communicates, delegates, depends_on, observes   | Add reports_to, serves, owns, coordinates; allow group-to-team and team-to-group endpoints |
| Roles separate from permissions                     | Missing                       |                                                                                                             | New                                                                                        |
| Validate, impact preview, export and import preview | Missing                       | Graph code exists in `core/domain/organizationGraph.ts`                                                     | Build on it                                                                                |

### 3. Team configuration and membership

| Capability                                                      | Status                  | Evidence                                                                              | Gap                                              |
| --------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------ |
| List, get, update, create, trash                                | Exposed on MCP          | `team_list`, `team_get`, `team_update`, `team_create`, `team_trash` in `teamTools.ts` | Add provenance, draft status, archive status     |
| Offline edit of workspace, runtime, review, tool policy, limits | Partial                 | Saved-request editing in the desktop; `src/features/team-provisioning`                | MCP `team_update` scope to be checked per field  |
| Validate, diff, history, restore                                | Missing                 |                                                                                       | New, with expected-revision checks               |
| Member management with stable ids                               | Partial                 | `createTeamMemberSettingsFeature.ts`                                                  | Stable member ids and transfer preview are new   |
| Archive, duplicate, trash restore                               | Exposed on desktop only | `src/features/team-lifecycle`, `useDuplicateTeam.ts`, `restoreTeam` in `ElectronAPI`  | Expose via the application service; add previews |
| Templates, export, import                                       | Partial                 | `src/features/team-templates`, `custom-team-templates`, `team-import`                 | Export with secret references excluded is new    |

### 4. Provisioning, workspaces, projects

| Capability                                           | Status  | Evidence                                                       | Gap                                      |
| ---------------------------------------------------- | ------- | -------------------------------------------------------------- | ---------------------------------------- |
| Provision a board without launching                  | Missing | `createConfig` saves a draft; the board is created at launch   | Key gap for the first acceptance test    |
| Approved workspace roots, bind and migration preview | Partial | `src/features/project-folder`, `task-folders`, workspace trust | No bind or preview operations            |
| Stable project registry                              | Partial | `src/features/team-project-context`                            | Project ids independent of paths are new |
| Checkpoints, versioned records, scoped import        | Missing | No checkpoint or record store found                            | New                                      |

### 5. Providers, models, routing, spending

| Capability                        | Status               | Evidence                                                                                                          | Gap                                                     |
| --------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Providers, models, quotas         | Internal and desktop | `src/features/runtime-provider-management`, `codex-model-catalog`, `codex-account`                                | Expose read-only through the control surfaces           |
| Effective route per member        | Partial              | Provider fields on saved requests                                                                                 | A single `resolve` with the source of each value is new |
| Fail-closed routing and free-only | Partial              | Shell-set Anthropic key no longer passed through (`ProviderConnectionService.ts`, REL-4); no free-only flag found | New policy and a fixture                                |
| Probes                            | Internal             | `src/main/services/runtime/providerModelProbe.ts` runs a real model call                                          | Must sit behind a preview with cost bounds              |
| Usage                             | Internal and desktop | `src/features/token-usage`                                                                                        | Measured versus estimated cost split is new             |
| Budgets                           | Missing              |                                                                                                                   | New                                                     |

### 6. Access, data, authorization

| Capability                              | Status  | Evidence                                     | Gap                                                                                   |
| --------------------------------------- | ------- | -------------------------------------------- | ------------------------------------------------------------------------------------- |
| Effective access preview                | Partial | `src/features/team-sandbox`, workspace trust | Per-member preview across paths, tools, network, connectors is new                    |
| Data classification and export check    | Missing |                                              | New                                                                                   |
| Credential binding status               | Partial | Provider connection status                   | Values must never be shown; status only                                               |
| Grants (request, approve, deny, revoke) | Missing | Approval ledger covers tool approvals only   | New. Approve and revoke human-only (`approve` permission on an authenticated surface) |
| Denial explanations                     | Missing |                                              | New                                                                                   |

### 7. Preflight, execution, recovery

| Capability                           | Status             | Evidence                                                                            | Gap                                    |
| ------------------------------------ | ------------------ | ----------------------------------------------------------------------------------- | -------------------------------------- | ---------- | -------- | ------------------------------- |
| Read-only launch preflight           | Missing            | Existing preflight in `TeamProvisioningProviderPreflight.ts` calls CLIs and probes  | A new check that performs no inference |
| Launch, stop, status                 | Exposed            | `team_launch`, `team_stop`; `/api/teams/:team/launch                                | stop                                   | force-stop | runtime` | Preflight reference, retry keys |
| Pause, resume, limits                | Internal           | `src/features/team-controls` (desktop only, tests in `test/features/team-controls`) | Expose; pause is POSIX only            |
| Leftover runs                        | Internal           | `src/features/leftover-runs` (desktop only)                                         | Expose                                 |
| Reconcile, logs, compaction, renewal | Missing or Partial | Launch-state files exist; no renewal                                                | New                                    |

### 8. Tasks, delegation, review, decisions

| Capability                        | Status  | Evidence                                 | Gap                                                   |
| --------------------------------- | ------- | ---------------------------------------- | ----------------------------------------------------- |
| Task CRUD, comments, links, owner | Exposed | 18 task tools in `taskTools.ts`          | Typed work-package fields are new                     |
| Review                            | Exposed | `reviewTools.ts` and `kanbanTools.ts`    | Policy edit and cycle inspection                      |
| Dispatch                          | Partial | `cross_team_send` in `crossTeamTools.ts` | Idempotent dispatch returning the destination task id |
| Decisions and dissent             | Missing |                                          | New                                                   |
| Inbox delivery status             | Partial | Work-sync and notification code          | Delivery receipt surface                              |

### 9. Events, schedules, wakeups

| Capability                                 | Status  | Evidence                                                | Gap                                       |
| ------------------------------------------ | ------- | ------------------------------------------------------- | ----------------------------------------- |
| Event feed                                 | Partial | `/api/events` stream in `src/main/http/events.ts`       | Durable ids and a replay cursor not found |
| Schedules                                  | Desktop | `src/main/services/schedule`, `ScheduleAPI` in `api.ts` | Expose; validation and dry run            |
| Dispatch rules, holds, dedupe, quiet hours | Missing |                                                         | New                                       |

### 10. Skills, policy, knowledge, integrations

| Capability                    | Status          | Evidence                                                             | Gap                                          |
| ----------------------------- | --------------- | -------------------------------------------------------------------- | -------------------------------------------- |
| Skills registry and versions  | Missing         | Only import handling in `team-import`                                | New                                          |
| Policy sources and precedence | Partial         | `src/features/team-prompt-management`                                | Effective-policy view                        |
| Knowledge sources and search  | Missing         |                                                                      | New                                          |
| Integrations                  | Partial         | `external-agent-connection`, `notification-channels`, `dev-pipeline` | Health and effective-access views            |
| Pipeline actions              | Exposed (basic) | `pipeline_access`, `pipeline_run`                                    | Validation, side-effect preview, idempotency |

### 11. Audit, recovery, maintenance

| Capability                                  | Status   | Evidence                                                                            | Gap                                                |
| ------------------------------------------- | -------- | ----------------------------------------------------------------------------------- | -------------------------------------------------- |
| Audit history                               | Partial  | Approval history; work-sync audit                                                   | One general, filterable audit log with actor kinds |
| Drift                                       | Missing  |                                                                                     | New                                                |
| Backups                                     | Internal | Team backup service referenced from `src/main/index.ts` and `src/main/ipc/teams.ts` | Expose inventory and restore preview               |
| Retention, support bundle, maintenance hold | Missing  |                                                                                     | New                                                |

## 3. Control contract (applies to every operation)

1. Every read and preview operation is free of side effects: no model call, no runtime start, no message, no write. Tests assert this with stubs that fail on any call.
2. Every write takes an idempotency key and, where it edits something that has a revision, an expected revision. Both reuse `application-command-ledger`.
3. Every write returns an audit receipt and can be read back.
4. Authorization is shared: one service checks the actor's permission (existing roles plus `approve` for human-only actions) and any grant, for desktop, HTTP and MCP alike.
5. Human-only operations (approve, deny, revoke, credential entry) are not registered on MCP.
6. Unknown price or route fails closed. Idle teams use no inference.
7. Errors are structured: stale revision, policy denial, ambiguous scope, unavailable model, partial outcome.

## 4. Phased plan

| Phase                                      | Content                                                                                                                                                                                                                | Exposes vs extends vs new              | Verification                                                                              |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------- |
| 0. Contract                                | Operation registry, `capabilities`, `schema`, `actor`, `health`, operation status and cancel over the ledger, audit receipt store, structured errors                                                                   | Extend (ledger), new (registry, audit) | Registry test that each operation declares authority and side effects; no-inference stubs |
| 1. First acceptance path                   | `team_provision` (board without launch), offline `team_update` fields with an effective-when report, `team_runtime_resolve`, `team_access_preview`, `team_launch_preflight`, checkpoints, `team_session_renew_preview` | New and extend                         | The fixture in section 5, steps 1 to 6                                                    |
| 2. Expose what exists                      | Run controls, leftover runs, archive and duplicate, schedules, organizations on MCP, usage and provider reads                                                                                                          | Expose                                 | Each operation calls the same service as the desktop; parity test                         |
| 3. Grants                                  | Request, check, withdraw over the API; approve, deny, revoke on authenticated human surfaces only                                                                                                                      | New                                    | Test that an agent actor cannot approve; payload-bound grants invalidate on change        |
| 4. Organization                            | Typed relations, validate, impact preview, export and import preview, roles                                                                                                                                            | Extend and new                         | Fixture step 3; cycle and orphan tests                                                    |
| 5. Spend and routes                        | Route list and validate, fail-closed fixture, budgets and preflight, measured versus estimated usage, probe preview                                                                                                    | New                                    | Fixture step 8: simulated quota failure never reaches a paid route                        |
| 6. Work coordination                       | Typed work packages, readiness, blockers, idempotent dispatch, decisions, review policy                                                                                                                                | Extend and new                         | Fixture step 7: replayed dispatch creates one task                                        |
| 7. Events and automation                   | Durable event feed with cursor, delivery retry, dispatch rules, simulate, holds, dedupe                                                                                                                                | New                                    | Replay tests; hold keeps manual actions                                                   |
| 8. Knowledge, skills, integrations, policy | Registries and previews                                                                                                                                                                                                | New                                    | Per-registry fixtures                                                                     |
| 9. Audit and recovery                      | Audit read and export, drift, backup inventory and restore preview, retention preview, support bundle, maintenance hold                                                                                                | Extend and new                         | Redaction tests; restore preview changes nothing                                          |

Each phase gets its own design note with, per operation: owning service, inputs and outputs, required authority, effects, error cases and tests. This document does not authorize building any phase.

## 5. First acceptance fixture (synthetic)

1. Provision a draft board offline for team "alpha" (no runtime started).
2. Bind an approved synthetic workspace folder.
3. Place the team in an organization and record a group-to-team reporting relationship.
4. Create one bounded task and its approval.
5. Resolve the effective runtime and access, then run preflight.
6. Stop, renew the session, and verify the task, approval and checkpoint survive.
7. Replay a dispatch with the same idempotency key and verify no second task.
8. Simulate a free-route failure and verify no paid fallback.
9. Read the audit receipts, and verify that preview steps caused no inference and no runtime launch.

## 6. Risks and open questions

- The HTTP server has no per-operation authorization. New operations must not be added to it before the sign-in and roles work covers them.
- Pause relies on suspending processes and is unproven against long pauses on a real runtime.
- Backup and restore need an owner decision on where restores are approved.
- Exact MCP scoping (which tools a team member sees) needs a design decision before phase 0 ships.
