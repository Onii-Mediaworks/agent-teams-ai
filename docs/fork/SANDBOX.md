# Team sandbox

Linux only, off by default, and not yet tried with a real agent session.

## What it does

With the sandbox on, a team's lead and members run confined. They can:

- write their project folder, their own team and task state, and a private
  temporary folder;
- read system folders, installed programs, and your Claude settings;
- use the internet.

They cannot read your home folder, other projects, other teams or the app's own
data; change Claude settings, including the project's `.claude/settings*.json`
and hooks; or reach local services such as D-Bus.

A team can never change the sandbox's own programs, even when they are inside
its project folder. That holds in every sandbox mode.

If the sandbox is on and cannot be applied, the team does not start.

## Turning it on

Build the launcher (needs CMake and a C compiler):

```bash
cmake -S native/team-sandbox -B build/team-sandbox
cmake --build build/team-sandbox -j
```

Then start the app with:

```bash
AGENT_TEAMS_SANDBOX=1 AGENT_TEAMS_SANDBOX_LAUNCHER="$PWD/build/team-sandbox/bin/team-sandbox" pnpm dev
```

What was kept from a team is logged to `data/sandbox/<team>.log` in the app's
data folder.

## Disabled, idle or active, per team

When the launcher is set, each team's header has a **Sandbox** button with the
three choices. They are saved in `data/sandbox/modes.json` in the app's data
folder, which can also be edited by hand:

```json
{ "teams": { "backend": "idle", "research": "active", "scratch": "disabled" } }
```

| Mode | What the team can do | While it runs |
| --- | --- | --- |
| `disabled` | No sandbox. | Cannot be given one. |
| `idle` | Everything you can, except the list below. | Can be made active. |
| `active` | What is described under "What it does". | Can be made idle. |

A team listed here follows its mode whatever `AGENT_TEAMS_SANDBOX` says; the
launcher variable is still needed. A running team switches as soon as you pick
the other mode.

Even idle, a team cannot:

- change the sandbox's programs, the app's data or your Claude settings;
- change your shell startup files, autostart entries or user services, where
  they already exist;
- read the credentials the app stores for connections;
- reach D-Bus, systemd, Docker or Podman, which would run programs for it
  outside the sandbox.

On Linux systems that allow unprivileged user namespaces, a switchable sandbox
runs at nearly full speed. Elsewhere it still works, with every file operation
checked by the sandbox, which is much slower. The team's log says which is in
use.

A switchable sandbox is not as tight as the fixed one when active: where it uses
namespaces, a team can still signal your other processes. A file the team had
already opened stays open after switching to active. A team with a network limit
cannot be idle, and uses the fixed sandbox when active.

Starting a switchable team creates empty `.claude/settings.json`,
`.claude/settings.local.json` and `.claude/hooks` in its project if they are
missing, because only what exists can be protected.

## Allowing more folders

Create `data/sandbox/folders.json` in the app's data folder:

```json
{
  "allTeams": { "read": ["~/reference"] },
  "teams": {
    "backend": { "read": ["/srv/datasets"], "write": ["~/work/shared-library"] }
  }
}
```

It is read each time a team starts, so restart the team, not the app. If the
file has a mistake, teams do not start and the error says what to fix.

Any folder can be added except ones that would let a team lift its own limits:
the app's data, your Claude settings and hooks, and the sandbox program. That
also rules out your whole home folder; add the folders inside it that you need.

`AGENT_TEAMS_SANDBOX_READ` and `AGENT_TEAMS_SANDBOX_WRITE` still add folders to
every team, separated by `:`.

## Credentials

A team does not inherit other credentials from the app's environment: tokens,
passwords and keys for anything but the model providers are removed, as are the
SSH agent and D-Bus addresses. To pass some through:

```bash
AGENT_TEAMS_SANDBOX_KEEP_ENV=GH_TOKEN,NPM_TOKEN
```

## The local API

The desktop HTTP API requires credentials even with sandboxing disabled.
Provisioned runtimes receive a team credential for the permitted runtime routes.
The signed-in web server passes a short-lived, single-use ticket for authorized proxy calls.

To use the whole API yourself, start the app with `AGENT_TEAMS_API_TOKEN` set to
at least 32 random characters and send it as `Authorization: Bearer <token>`.
Keep this operator credential out of team environments. For scoped access,
use the [web API](CONTROL-API-DELIVERY.md) on the web server port.

## Limiting the network

By default a team can reach anything on the internet. To allow only some hosts,
also set:

```bash
AGENT_TEAMS_SANDBOX_ALLOW_HOSTS=api.anthropic.com,.openai.com,chatgpt.com,registry.npmjs.org
```

`example.com` allows that host; `.example.com` allows every host under it. The
team can then connect only to a proxy in the app, which passes HTTPS through to
those hosts, and to the app's own API. Names are looked up by the proxy, so
statically linked programs such as Codex work too.

Programs that ignore `HTTPS_PROXY` have no network at all, nor does anything
that is not HTTPS, including servers the team starts on this machine itself.

## Known gaps

- OpenCode's server is started by the runtime's own orchestration, not through
  this path. It is not confined, gets no API credential, and so its teams do not
  work with the sandbox on.
- The app's MCP server over HTTP, where it is running, still accepts any local
  caller.
- Teammates in tmux mode cannot reach a tmux server outside the sandbox.
- Cross-team messages need another team's folder, which is not granted unless
  you add it.
- A project that is a Git worktree needs its main repository added as a
  writable folder.
- Without a host list the network is open, including services on this machine.
