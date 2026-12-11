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
its project folder. That holds for every setting here, and will for any less
restricted mode added later.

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

A confined team can still reach the app's HTTP API on this machine, so while the
sandbox is on that API requires a credential. Each team runtime gets one that
opens only its own team's task, messaging and status routes.

To use the whole API yourself, start the app with `AGENT_TEAMS_API_TOKEN` set to
at least 32 random characters and send it as `Authorization: Bearer <token>`.
Without it, nothing outside a team can use the API, including the browser
interface on that port. The desktop app and the [web UI](WEB_UI.md) are not
affected.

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
