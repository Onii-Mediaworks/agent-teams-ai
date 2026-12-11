# 0001: Agent-originated requests cannot widen permissions

Status: accepted

## Context

Agents reach the app through MCP, which calls the HTTP API. The same API is
reachable by any local process. Before this change a caller could:

- launch a team with `skipPermissions: true`, or simply omit the field, which
  also meant "skip permissions";
- pass `extraCliArgs` such as `--allowedTools Bash` that pre-approve tools even
  in manual mode.

Separately, the optional "auto-allow safe commands" setting matched command
prefixes, so interpreters, package managers, `env <program>`, command chaining
and redirects were approved without a prompt.

## Decision

1. HTTP is treated as an untrusted surface. Launch and create requests over it:
   - are refused (403) if they ask for `skipPermissions: true`;
   - are refused if they carry `extraCliArgs` other than `--max-turns N` or
     `--max-budget-usd N`, which only restrict a run;
   - otherwise run in manual approval mode, whatever the saved team settings say.
2. The desktop UI (IPC) is unchanged.
3. An operator can restore the old behaviour by starting the app with
   `AGENT_TEAMS_ALLOW_REMOTE_UNATTENDED_LAUNCH=1`. It is read from the app's
   environment, which an API caller cannot change.
4. "Safe commands" accepts only a single, simple invocation of a short list of
   read-only programs. Anything it cannot parse needs approval.

## Consequences

- Teams launched by another team or by an external agent now wait for approval
  at the desktop. Until PERM-1 to PERM-3 land, those requests can be lost on a
  renderer reload.
- Package manager and test commands now prompt even with "safe commands" on.

## What this does not do

This is application-level policy, not a sandbox. An agent running with
permissions skipped, or granted a shell, can still edit files under `~/.claude`,
start a runtime directly, or read credentials. Read-only commands can still read
any file the user can, and `git` honours repository configuration, which an agent
allowed to edit files could change. Containment is SEC-6 and SEC-7.
