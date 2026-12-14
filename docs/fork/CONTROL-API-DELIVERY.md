# Control API implementation and gaps

The [target inventory](CONTROL-API-SCOPE.md) defines acceptance. This update supersedes the historical surface counts in the [baseline audit and phase plan](CONTROL-API-AUDIT.md). All fixtures use synthetic data. No working environment, account or organization is required.

For credential selection, all ten scheduler bindings and the status of UTCP and OpenAPI, start with the [API guide](API.md).

## Calling the authenticated server

Use the web server origin. The desktop registers the handlers once. The web server selects a fixed handler for each route. The loopback control server and MCP receive no new privileges. The new endpoints currently require the desktop host with the web server enabled. They are separate from the older loopback catalog.

```js
import { createWebControls } from 'agent-teams-controller'
const api = createWebControls({ baseUrl: process.env.CONTROL_ORIGIN, token: process.env.CONTROL_TOKEN })
const actor = await api.getActor()
const key = crypto.randomUUID()
// In a client, persist the key with the intent before submitting.
const created = await api.createTask('alpha', { subject: 'Check fixture', owner: 'member-a' }, key)
const outcome = await api.getOperation(key)
```

Supply one stable Idempotency-Key per write, using up to 128 letters, numbers, underscores or hyphens starting with a letter or number. Controller methods take it last. Reuse it only with identical arguments and the same credential. A successful write returns ok, receipt.commandId, receipt.operation and receipt.completedAt, plus an ID or count when applicable. After a timeout, look up the original key before retrying. A completed record with ok=false records a refusal. An unknown outcome requires reconciliation. Never retry it with a new key automatically.

## Credentials and upgrades

Before upgrading, reconcile outstanding writes. Token IDs and session identity determine which receipts a caller can see. Tokens created before issuer tracking must be replaced. An administrator can revoke them in settings. A replacement has a new ID and cannot recover or replay its predecessor's receipts.

The desktop and named browser sessions can manage tokens in Remote access. Browser clients use GET and POST /web-remote/tokens and DELETE /web-remote/tokens/:id. Store the secret returned on creation immediately. Each named account can issue within its current permissions and represent only itself. Administrators can revoke any token. Anonymous loopback sessions, shared login tokens and bearer credentials cannot issue tokens or answer approvals.

For a single-team integration, submit a request like this one.

```json
{"kind":"machine","name":"board-reader","teamName":"alpha","scopes":["read"],"expiresInDays":30}
```

A team binding permits only the typed team routes below for that exact name, actor introspection and the credential's own eligible receipts. Global lists, schedules, event streams, raw IPC, proxy routes and administrative scopes are unavailable. Revoke a binding before reusing a team name.

Web-issued tokens must still fit the issuer's configured account on each request. External accounts require an explicit named role and an enabled provider. Directory groups are not refreshed by bearer requests. Remove the assignment or revoke the token when disabling an account upstream. Desktop-issued machine credentials are independent of the login directory. Settings changes restart the server. The web proxy uses a one-use internal ticket valid for ten seconds for the approved method and URL.

## Calls and verification

The following table covers the typed web routes only. Paths are relative to /api. A GET reads state. POST changes state and requires durable storage. The web server checks permissions again before executing a write. A session needs view, work or operate respectively for read, work or teams:operate. Machine tokens may specify one exact team name. Without that field, scopes apply across teams. The lookup uses the original token ID or signed-in identity. It returns neither the stored payload nor a raw exception.

| Method and path | Arguments and response | Required scope | Owner and effect |
| --- | --- | --- | --- |
| GET app/actor | Kind, name, teamName, permissions, scopes and humanOnlyOperations | Authenticated caller | Web server, read only |
| GET app/operations/:key | Stored status, receipt and safe result fields | Original write authority | ApplicationCommandRunner.lookup, read only |
| GET teams/:team/controls | Run state, pause support, elapsed time and limit | read | TeamControlsService |
| POST teams/:team/{pause,resume,controls/stop} | Empty object, receipt | teams:operate | TeamControlsService changes the current run |
| POST teams/:team/run-limit | maxRunMinutes 5–1440 or null, receipt | teams:operate | TeamControlsStore persists the limit |
| GET app/archived-teams | Archived team names | read | TeamArchiveService |
| POST teams/:team/archive | archived boolean, receipt | teams:operate | Hide or restore a team. A running team cannot be archived |
| GET app/leftover-runs | Verified leftovers | read | LeftoverRunsService |
| POST teams/:team/leftover-runs/stop | Empty object, stopped count | teams:operate | Stop verified leftovers only |
| GET tasks, teams/:team/tasks/deleted, teams/:team/tasks/:task, teams/:team/tasks/:task/activity | Tasks, deleted tasks, detail or activity | read | Team IPC and TeamDataService |
| POST teams/:team/tasks | subject and optional description, owner, blockedBy, related, notifyOwner. Returns task ID | work | Create silently by default. Starting requires a separate request |
| POST teams/:team/tasks/:task/{fields,owner,status} | Subject or description, nullable owner, or pending/in_progress/completed | work | Edit, assign or transition a task |
| POST teams/:team/tasks/:task/{start,review,delete,restore} | Empty object, receipt | work | Start, request review, soft delete or restore |
| POST teams/:team/tasks/:task/comments | text, comment ID | work | Append a comment |
| POST teams/:team/tasks/:task/relationships/{add,remove} | targetId and type blockedBy/blocks/related | work | Edit a relationship |
| GET teams/:team/messages | cursor, limit 1–200, message page | read | Team IPC |
| POST teams/:team/messages | member and text, message ID | work | Send a message. Receipt does not prove delivery |
| GET teams/:team/members/activity, teams/:team/members/:member/stats | Activity or member statistics | read | Team IPC |
| GET schedules, schedules/:id | Operational schedule fields without saved prompts | read | SchedulerService |
| POST schedules | teamName, cronExpression, timezone, launchConfig with cwd and prompt. Returns schedule ID | teams:operate | Save an active schedule. Manual permissions remain enabled |
| POST schedules/:id/update | Editable fields and expectedUpdatedAt from GET | teams:operate | Check revision inside the scheduler mutation queue |
| POST schedules/:id/{pause,resume,trigger} | Empty object, receipt and run ID when returned | teams:operate | Suspend, enable or execute a schedule |
| POST schedules/:id/delete | confirmScheduleId matching the target | Machine admin:other (including full local access) or named session with operate and approve | Remove the schedule, potentially cancelling its active run |
| GET schedules/:id/runs | limit 1–200 and offset, run metadata | read | SchedulerService |
| GET schedules/:id/runs/:runId/logs | Redacted byte counts only | read | SchedulerService |

Invalid input returns 400. Missing credentials return 401. A denied call returns 403. A missing record or another actor's key returns 404. Revision, replay, concurrent request and service refusals return 409. Unavailable storage, missing handlers and uncertain execution return 503. Read the code field before taking action. Validation occurs before invoking a service. The command journal covers new writes after admission. It does not audit every denied request or earlier calls.

Bindings and field validation live in `src/features/web-remote/main/infrastructure/controlCalls.ts`. Authorization, command handling and projection live in `controlHttp.ts`. Client methods live in `agent-teams-controller/src/webControls.js`. The route tests in `test/features/web-remote/controlHttp.test.ts` exercise these bindings with an injected HTTP transport, a real SQLite ledger, synthetic IPC handlers, a native offline board and an archive store. The schedule concurrency test is in `test/main/services/schedule/SchedulerService.test.ts`.

## Remaining work by capability

The baseline audit maps individual desktop, service, HTTP and MCP surfaces. This matrix records changes and the next acceptance gate for each family. Existing test references identify evidence for the implemented portions only.

| Family and status | Current surfaces and evidence | Next operation, authority, effect and test |
| --- | --- | --- |
| 1. Discovery — partial | Local HTTP and MCP discovery in control-api. Authenticated HTTP outcome lookup above. See controlApi.test.ts | Web actor lookup exposes identity and token restrictions. Extend catalog coverage and expose scoped cancellation. Return already-finished or unsupported instead of simulating a stop. Test completion races |
| 2. Organizations — partial | Desktop and local HTTP use organizations. See ManageOrganizationStructureUseCase.test.ts and organizationGraph.test.ts | Extend topology preview and role metadata. Operator applies a reviewed revision. Test cycles, a department reporting to a nested team, and one team serving two departments |
| 3. Teams — partial | Team tools cover drafts. Desktop and authenticated HTTP support archives and limits. See teamLifecycle.test.ts | Extend configuration edits with effective time, revision, role history and restore preview. Reject stale versions and preserve attribution |
| 4. Provisioning — partial | TeamProjectContextDraftMaterializer reserves a draft. See TeamProjectContextDraftMaterializer.test.ts | Build offline board provisioning and checkpoint storage. Approved binding plus team ID yields a stable board. Refuse unapproved paths and verify zero launches |
| 5. Routing — partial | Token usage HTTP and desktop budget services. See BudgetService.test.ts and teamBudgetEnforcement.test.ts | Add read-only route resolution and bounded human-authorized probes. Simulate quota, model, authentication and outage failures with no paid fallback |
| 6. Authorization — partial | Web scopes and sandbox policies exist. See apiTokens.test.ts and sandboxPolicy.test.ts | Team binding and account role checks are implemented. Add finer resource-scoped grants. A changed payload, budget, destination or expiry must invalidate authorization. Humans decide grants |
| 7. Execution — partial | Team launch and stop on local HTTP. Authenticated HTTP adds controls above. See teamControls.test.ts | Build pure preflight, drain and session-renewal preview. Operators must preserve tasks, reviews, grants and checkpoints across renewal |
| 8. Coordination — partial | Native tasks and reviews on desktop and MCP. Authenticated HTTP adds task calls. See TaskBoardCommands.e2e.test.ts | Extend task schema, separate cross-team acknowledgement from notification and preserve dissent. Replay must return one destination ID |
| 9. Automation — partial | Desktop scheduler and authenticated HTTP calls above. Event streams tested by eventAccess.test.ts | Build cursor replay, rule simulation, independent run stop and automation holds. Verify one wake per runnable transition and manual recovery while held |
| 10. Skills and policy — partial | Skill validation and import are internal. See SkillValidator.test.ts and SkillImportService.test.ts. Pipeline tools already exist | Add version binding, policy precedence, source ingestion preview and connector health. Reject incompatible versions and require human approval for policy changes |
| 11. Audit and recovery — partial | Scoped command receipts, approval history and internal TeamBackupService. See TeamBackupRestoreExclusion.test.ts | Build redacted history, drift and restore previews. Require owner approval for restore and prove preview makes no changes |

Follow phases 0–9 in the baseline plan. The synthetic test currently proves offline task creation, SQLite reopen, outcome lookup and single-task replay. It does not establish full end-to-end acceptance. Remaining steps include offline provisioning with trusted binding, reporting topology, bounded task approval, route and access resolution, launch preflight, checkpoint survival across renewal, cross-team acknowledgement and a forced free-route failure. A live rollout is outside this test.
