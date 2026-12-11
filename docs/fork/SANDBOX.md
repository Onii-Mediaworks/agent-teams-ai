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

`AGENT_TEAMS_SANDBOX_READ` and `AGENT_TEAMS_SANDBOX_WRITE` add folders, separated
by `:`. What was kept from a team is logged to `data/sandbox/<team>.log` in the
app's data folder.

## Known gaps

- OpenCode's server is started by the runtime's own orchestration, not through
  this path, and is not confined.
- Teammates in tmux mode cannot reach a tmux server outside the sandbox.
- Cross-team messages need another team's folder, which is not granted.
- A project that is a Git worktree needs its main repository added to
  `AGENT_TEAMS_SANDBOX_WRITE`.
- The network is open. Filtering by destination works in the launcher but not
  yet for statically linked programs such as Codex.
