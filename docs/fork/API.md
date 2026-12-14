# Agent Teams web API

This guide describes the fork at `5a729696c9`. It records source and synthetic test coverage. Check the installed build separately before relying on these behaviors.

## Start here

1. Run the desktop app and enable the [Web UI](WEB_UI.md). By default it is off. Configure a named sign-in and assign roles. The standalone dashboard is a separate server.
2. Use **Remote access → API tokens** on the desktop or in a named browser session. Give an integration the smallest set of scopes it needs. Save the secret when it is shown. [Older credentials require rotation](CONTROL-API-DELIVERY.md#credentials-and-upgrades).
3. Use the web origin, usually `http://127.0.0.1:3470` locally. Use HTTPS for remote access. Send `Authorization: Bearer <token>` on each API call. The desktop loopback operator credential and the Web UI login token serve different purposes.
4. Check the signed-in identity before enabling writes. A successful actor lookup does not grant every listed operation.

From the repo with dependencies installed, set `CONTROL_ORIGIN` to the origin without a path and supply `CONTROL_TOKEN` through your secret manager. This example reads identity only.

```js
import { createWebControls } from 'agent-teams-controller'
const api = createWebControls({
  baseUrl: process.env.CONTROL_ORIGIN,
  token: process.env.CONTROL_TOKEN
})
const { kind, name, teamName, permissions, scopes } = await api.getActor()
console.log({ kind, name, teamName, permissions, scopes })
```

## Credentials and boundaries

| Credential | Authority | Limits |
| --- | --- | --- |
| Named browser session | Local account, OIDC, LDAP or trusted proxy, with built-in or custom roles | Approvals require the appropriate permission. Provider setup and origin configuration stay on desktop. |
| Machine API token | Explicit scopes from `read`, `work`, `teams:operate`, `admin:config`, `admin:notifications`, `admin:other` | Optional exact `teamName` binding. A bound token can use matching typed team routes, actor lookup and eligible receipts. It cannot access schedules, global lists, raw IPC, event streams, proxy routes or admin scopes. |
| User API token | One named user and a built-in role from `viewer`, `member`, `operator`, `owner` | No approval authority, even for an owner. Named web users can issue these only for themselves. |
| Shared Web UI sign-in or loopback no-sign-in mode | Broad interactive access | Cannot issue tokens, answer approvals, use the web planner or delete schedules. Avoid these modes for shared production use. |

Neither API token type can manage tokens, run the planner or approve requests. Web-issued tokens are checked against current configured permissions. External delegation requires an explicit user assignment. Disabling a directory account alone does not revoke an existing token. Remove the assignment or revoke the token. Desktop-issued machine tokens are independent of sign-in accounts.

Use the [authenticated route reference](CONTROL-API-DELIVERY.md#calls-and-verification) for tasks, messages, team controls, schedules and command receipts. The browser also has an allowlisted IPC bridge. Some older routes go through a proxy to the local control server. The typed routes' validation, response filtering and durable receipts apply to those routes only.

## Scheduler coverage

All ten commands registered by [desktop scheduler IPC](../../src/main/ipc/schedule.ts) have [typed HTTP bindings](../../src/features/web-remote/main/infrastructure/controlCalls.ts). Nine have bearer-capable [controller methods](../../agent-teams-controller/src/webControls.js). For a user token or session, `view` corresponds to `read` and `operate` to `teams:operate`. Schedule routes are application-wide, including when a schedule targets one team.

| Method and path | Controller | Required authority or input |
| --- | --- | --- |
| GET `/api/schedules` | `listSchedules()` | `read` |
| GET `/api/schedules/{id}` | `getSchedule(id)` | `read`. Includes the revision timestamp when available. |
| POST `/api/schedules` | `createSchedule(input, key)` | `teams:operate`. Requires teamName, cronExpression, timezone and launchConfig with cwd and prompt. |
| POST `/api/schedules/{id}/update` | `updateSchedule(id, patch, expectedUpdatedAt, key)` | `teams:operate`. Use the timestamp from a fresh read. |
| POST `/api/schedules/{id}/pause` | `pauseSchedule(id, key)` | `teams:operate` |
| POST `/api/schedules/{id}/resume` | `resumeSchedule(id, key)` | `teams:operate` |
| POST `/api/schedules/{id}/trigger` | `triggerSchedule(id, key)` | `teams:operate`. Can start real work. |
| POST `/api/schedules/{id}/delete` | Human session only | Named session with `operate` and `approve`. Body must contain `confirmScheduleId` matching the path. |
| GET `/api/schedules/{id}/runs` | `listRuns(id, {limit, offset})` | `read`. Default limit 50, maximum 200. |
| GET `/api/schedules/{id}/runs/{runId}/logs` | `getRunLogs(id, runId)` | `read`. Returns stdout and stderr byte counts with a redaction flag. |

Send JSON and a stable `Idempotency-Key` for each POST above. Use `{}` for pause, resume and trigger. After a timeout, check `GET /api/app/operations/{key}` with the original identity. Reuse a key only for the identical request. A receipt confirms the command outcome. Check run history for execution results. See [error and replay semantics](CONTROL-API-DELIVERY.md).

**Full automation coverage remains open.** The live browser event stream does not supply a durable replay cursor. The [agreed automation scope](CONTROL-API-SCOPE.md) also requires delivery inspection and retry, rule simulation, automated dispatch holds with manual control, and independent stop of an individual run. Pausing a schedule, stopping a team and deleting a schedule have different effects.

## Discovery and OpenAPI

The application currently publishes a custom operation catalog and a native UTCP manual. It does not publish an OpenAPI description for the Agent Teams web API. The [OpenCode capability reader](../../src/main/services/team/opencode/capabilities/OpenCodeApiCapabilities.ts) consumes another service's OpenAPI document.

| GET route | What it returns |
| --- | --- |
| `/api/app/actor` | The actual session or bearer identity on the web origin. The local control server has a separate generic actor report. |
| `/api/app/capabilities` | Catalog entries and counts by transport. This is a subset of the running application's operations. |
| `/api/app/schema/{operation}` | One catalog descriptor. Its optional JSON Schema input describes one tool. |
| `/api/app/health` | Component health from the control server. |
| `/api/app/utcp` | Native read-only tool manual generated by [the catalog builder](../../src/features/control-api/core/index.ts). |

Except for actor lookup, these web requests depend on proxy access and the local control server. The [manual handler](../../src/features/control-api/main/registerControlApiHttp.ts) builds absolute URLs from the local Host header. The [proxy](../../src/features/web-remote/main/infrastructure/apiProxy.ts) sets that header to loopback. Do not distribute the proxied manual as a remote client configuration. The [UTCP HTTP protocol](https://www.utcp.io/protocols/http) rejects loopback tool URLs discovered from a non-loopback origin.

### Recommended integration, pending implementation

Publish an authenticated OpenAPI document on the web origin. Use one route definition for validation, operation IDs, request and response schemas, required permissions and side effects. UTCP HTTP clients can discover that document and convert operations to tools. A client would fetch the description once, then call an operation such as `GET /api/schedules` on the authenticated web origin. The description itself executes nothing.

Keep human-only actions out of automation discovery. Preserve the read-only UTCP policy unless explicitly expanded. Enforce authorization again on every call, including team binding, and require the same revision and idempotency checks. Verify with a remote client that the advertised origin is correct and that denied operations remain inaccessible.

## Verification

[Authenticated HTTP tests](../../test/features/web-remote/controlHttp.test.ts) exercise the controller, Fastify request injection, SQLite receipts and synthetic schedule handlers. [Scheduler tests](../../test/main/services/schedule/SchedulerService.test.ts) cover service behavior separately. [Discovery tests](../../test/features/control-api/controlApi.test.ts) cover the catalog. Live reverse proxy, identity provider, UTCP client and production run acceptance remain separate checks.
