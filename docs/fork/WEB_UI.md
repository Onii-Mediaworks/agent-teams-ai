# Web UI

Manage a running Agent Teams from a browser. The browser shows the same UI as the
desktop app. It is **off unless you configure it**.

## Turn it on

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
buffer `/web-remote/events`, and its public host name must be in
`AGENT_TEAMS_WEB_UI_ALLOWED_HOSTS`. Publishing it is a deployment decision for
the owner; nothing here does it.

## What works remotely

Teams, tasks, messages, tool approvals, reviews, schedules, organizations,
session history and app settings.

The terminal, file editor, native file pickers, API keys, provider sign-in,
installers, updates, SSH and window controls stay on the desktop. The list is in
`src/features/web-remote/core/domain/channelPolicy.ts` and denies by default.

## Limits

- The desktop app must be running (its window may be minimized to the tray): events reach browsers
  through what the app sends its own window.
- One shared token, one role. Anyone signed in can do everything listed above,
  including approving tool calls and launching teams. Named users and OIDC are
  backlog items MGMT-5 and ORG-1.
- Sessions end when the app restarts or after 12 hours idle.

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
