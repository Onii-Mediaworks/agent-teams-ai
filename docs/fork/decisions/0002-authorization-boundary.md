# 0002: Where authorization is enforced

Status: **proposed**, needs the owner's decision before SEC-3 and SEC-8.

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
