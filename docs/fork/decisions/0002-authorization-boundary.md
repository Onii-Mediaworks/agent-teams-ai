# 0002: Where authorization is enforced

Status: accepted: option B, with Fibrewall as the sandbox.

## Problem

The application has no identities. Agents run as the same OS user as the app and
can edit its files, so any check inside the app can be bypassed by an agent with
a shell. Organization, department and agent restrictions need an enforcement
point agents cannot modify.

## Options

**A. Checks inside the Electron app only.** Add tokens and policy to the existing
HTTP API and MCP tools.
Cheapest. Stops accidental and API-level escalation. Does not stop a shell.

**B. A: plus an OS sandbox per team (recommended).** Each runtime runs in a
container or bubblewrap sandbox that mounts only its project and its own team
state, gets its own API token, and has limited network egress. The app is the
single policy point; the sandbox makes it unavoidable.
Moderate effort. Fits the current process model. Requires moving task and inbox
file access behind the API or mounting per-team directories.

**C. Separate policy and execution service.** A standalone daemon owns state in a
database; runtimes are remote workers holding scoped credentials.
Strongest, and the natural end state for remote and multi-user operation. Large
rewrite that diverges substantially from upstream.

## Recommendation

B now, shaped so it can grow into C: put the policy decision behind one
interface with a transport-neutral request (principal, action, resource, scope),
so moving it into a daemon later does not change callers.

## Sandbox: Fibrewall

The owner chose [Fibrewall](https://github.com/bi0shacker001/fibrewall) (GPL-3.0-or-later)
for the per-team sandbox. It needs no root or user namespaces, confines a whole
process tree to granted paths, asks a broker about each access (so refusals can
be audited, or put to a person), and can filter network destinations.

### Trial results (2026-12-11)

`native/team-sandbox` is a small launcher around Fibrewall, and
`.github/workflows/fork-sandbox.yml` runs `probe.sh` against it with synthetic
data on an Ubuntu 24.04 runner. All checks pass:

- Shell work, child processes, Git, and an `npm install` work inside it.
- Claude Code, Codex and OpenCode start. No model was called.
- Reads and writes outside the granted folders fail, including from
  grandchildren, through symlinks, and from statically linked programs.
- With network rules, an allowed host is reachable and another is not.
- File-heavy work is about four to six times slower (5,000 small files written,
  read and removed: 0.3 s outside, 1.3 s inside).

Getting there took fixes in Fibrewall (branch `fix/program-trees`): programs
could not be started under network filtering; Node could not spawn processes;
statically linked programs could not create files or run anything; its internal
descriptors collided with ones programs choose; and npm crashed on start.

The launcher also makes anything a team may not read look absent rather than
refused, because tools search parent folders for settings and stop on a refusal.

Since then the app can start team runtimes through the launcher, off by default
(see [the team sandbox](../SANDBOX.md)). Two holes found while doing it are
closed: local sockets are limited to granted paths, so D-Bus and systemd cannot
be used to run something outside; and a read-only file inside a writable project
can no longer be replaced by renaming the folder above it (a Fibrewall fix).

Still to show before SEC-6 is done:

1. A real agent session, with a model, completing a task inside the sandbox.
2. Network filtering for statically linked programs. Their DNS lookups use UDP,
   which Fibrewall's filtered network does not answer, so Codex cannot run with
   network rules. A filtering proxy is the likely route.
3. The app's MCP server over HTTP, where it runs, accepts any local caller.
   The HTTP API itself now needs a credential while the sandbox is on, and a
   team's credential opens only its own team's routes.
