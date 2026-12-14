# Web UI

The desktop app can serve its interface to a browser through an allowlisted bridge. The Web UI is **off unless you turn it on**. See the [API guide](API.md) for token access, schedule automation and discovery.

## Turn it on in the app

**Settings → Access → Web UI**. Turning it on asks how people sign in:

| Method | Notes |
| --- | --- |
| OAuth / OpenID Connect | Register this app with your provider. The redirect address is the web UI's public address followed by `/login/oidc/callback`. |
| LDAP | Over `ldaps://`. The app binds as the person signing in. |
| Reverse proxy | The proxy sends the user and group headers, plus a secret header only it knows, so a local program cannot pose as it. |
| Accounts kept in the app | Least preferred. Passwords are stored as scrypt hashes. |
| No sign-in | Loopback only. Direct local callers receive all machine scopes. |

## Optional local access

On the desktop, open **Settings → Access → Web UI**, edit sign-in, keep a named method and switch on **Allow local clients without sign-in**. Save to restart the web listener. This switch defaults to off. The saved setting is `allowLocalWithoutSignIn`. The separate **No sign-in** method still restricts the entire listener to loopback. Environment-managed shared login does not use this switch.

With the switch on, an unauthenticated direct loopback request gets all machine scopes across teams, including administration, the planner and schedule deletion. Local clients can confirm their own [potentially billable activations](API.md#activation-confirmation). They cannot answer approvals or issue credentials. Named sessions and API tokens keep their own permissions. An invalid bearer or stale session cookie is refused. Clear an expired session cookie or sign in again.

Both the TCP peer and Host must be loopback. Use `127.0.0.1`, `localhost` or `[::1]`. Forwarding headers disqualify the request. Remote clients still need authentication. The desktop control port, MCP and the standalone dashboard have separate access rules.

Any process with access to the loopback port, including a local agent, can use this shared identity. A tunnel or local relay that rewrites the Host and removes forwarding metadata can look local. Separate scoped credentials support team isolation and per-caller auditing.

**Allow automated approval of paid model activation** is a shared switch under **Settings → Access → Web UI** in both the desktop app and browser. Changes take effect immediately without restarting the listener. Browser administrators and machine clients with `admin:config` can read or change the switch with GET or POST `/api/config/paid-activation`. POST accepts `{"enabled":true}` or `{"enabled":false}` and returns the saved boolean. It defaults to off. When enabled, all machine API keys and direct local machine clients skip the cost prompt for metered and unknown prices within their existing permissions. Named sessions and user tokens still use normal cost checks. This grants no workflow approvals. Read `automaticPaidActivation` on `GET /api/app/actor` to check the current caller's effective setting.

## Roles

| Role | May |
| --- | --- |
| `owner` | All web role permissions, including administration. Desktop-only controls remain separate. |
| `operator` | Run teams, review changes, answer approvals, take part |
| `member` | Read shared web data and work with tasks and messages |
| `viewer` | Read shared web data |

Roles are given to user names or to groups. Someone with no role cannot sign in.

Settings are saved in `web-ui/settings.json` in the app's data folder, which only
your user can read. Two things are set only there: your own roles, and a role for
anyone who signs in but matches nothing else.

```json
{
  "roles": { "approver": ["view", "approve"] },
  "assignments": { "fallback": "viewer" }
}
```

Permissions are `view`, `work`, `approve`, `operate` and `admin`.

## Turn it on by environment

Environment variables take priority over the app's settings, and sign in with a
shared login token. Approval decisions and API token management require a named sign-in or the desktop. See [API credentials](CONTROL-API-DELIVERY.md#credentials-and-upgrades).

Create an access token:

```bash
node scripts/fork/web-ui-token.mjs
```

Start Agent Teams with the printed `AGENT_TEAMS_WEB_UI_TOKEN_SHA256` in its
environment, then open `http://127.0.0.1:3470` on the same machine and sign in
with the token.

| Variable | Default | Meaning |
| --- | --- | --- |
| `AGENT_TEAMS_WEB_UI_TOKEN_SHA256` | unset (web UI off) | SHA-256 of the access token |
| `AGENT_TEAMS_WEB_UI_PORT` | `3470` | Port |
| `AGENT_TEAMS_WEB_UI_HOST` | `127.0.0.1` | Listen address |
| `AGENT_TEAMS_WEB_UI_ALLOWED_HOSTS` | none | Comma-separated host names the server answers to, besides loopback. Required if the listen address is not loopback. |

## From another machine

An SSH tunnel needs no extra configuration:

```bash
ssh -L 3470:127.0.0.1:3470 your-host
```

A reverse proxy must terminate TLS, pass the original `Host` header through, not
buffer `/web-remote/events`, and its public host name must be in the allowed host
names (in the app, or `AGENT_TEAMS_WEB_UI_ALLOWED_HOSTS`). Publishing it is a deployment decision for
the owner; nothing here does it.

## What works remotely

Teams, tasks, messages, tool approvals, reviews, schedules, organizations,
session history and app settings.

The terminal, file editor, native file pickers, API keys, provider sign-in,
installers, updates, SSH and window controls stay on the desktop. The list is in
`src/features/web-remote/core/domain/channelPolicy.ts` and denies by default.

## Limits

- The desktop app must be running (its window may be minimized to the tray):
  events reach browsers through what the app sends its own window.
- Browser roles and user tokens apply across the app. Machine tokens can be limited to one named team on supported routes. Department-level grants remain open.
- Named users can list, create and revoke their own API tokens. Administrators can manage all tokens. The browser uses the authenticated HTTP token routes. Allowed origins are managed on the desktop.
- Sessions end when the app restarts, when sign-in settings change, or after 12
  hours idle. Removing someone from a directory or provider does not end a
  session they already have.

See [decision 0003](decisions/0003-web-ui.md) for the design.

## Standalone server access

The standalone server (`pnpm standalone:start`, or Docker) is separate from the
web UI above: it is a limited, mostly read-only dashboard.

It listens on `127.0.0.1`. To listen anywhere else it needs a password
(`AGENT_TEAMS_SERVER_PASSWORD`, 12 characters or more), which the browser asks
for; any user name will do. It also refuses requests that other websites make
from your browser. The password travels unencrypted over plain HTTP, so put a
TLS reverse proxy in front for access from other machines.

`AGENT_TEAMS_ALLOW_UNAUTHENTICATED_NETWORK=1` restores the old open behaviour,
for setups where something else already controls access.

## Team planner

Open **Team planner** on Dashboard or Teams. The web bridge accepts a named operator session, an unbound machine key with `teams:operate`, or full local access. Shared sign-in and user API tokens cannot run planner turns. Choose the planner provider and model before sending. The provider default can incur charges. The planner's own model selection is independent of the team you design.

Try asking “Which teams should share a reviewer?” or “How should engineering hand off a release to operations?” Follow up with constraints such as “Keep worker inference local” or “Draft the review team.” Advice can stand alone. **Review team draft** opens the editable creation page. You can select an existing parent unit first. **Open organization map** takes you to the editor for reporting lines and relationships. The planner cannot create teams, apply connections, grant permissions or launch work.

Each request sends the message, up to eight previous exchanges and the latest team draft. Organization labels and links and the cached model catalog are opt-in. Preview the inventory before sending. Turning sharing off does not remove earlier references in the chat. Use **New chat** to clear context and change provider. History is local to the mounted planner and is lost on reload.

The prompt lives in [buildDraftPrompt](../../src/features/team-setup/core/index.ts). Model output is parsed in [TeamDraftService](../../src/features/team-setup/main/TeamDraftService.ts).
