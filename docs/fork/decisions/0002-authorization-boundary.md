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

To prove with a synthetic team before SEC-6 is committed to:

1. Each runtime starts and works under it. Its design notes that statically
   linked programs get only a minimal handler, which matters for any runtime or
   tool shipped as a static binary.
2. Network filtering works for a process tree, not only a single process.
3. Overhead is acceptable for file-heavy work such as dependency installs.
4. The app can host the broker: the library is C and the app is Node, so it
   needs a small native launcher.
