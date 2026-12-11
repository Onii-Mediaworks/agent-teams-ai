# 0004: Users, roles and sign-in

Status: accepted. The owner's decision, 2026-12-11.

## Decision

- Users and roles are configurable.
- Sign-in backends: OAuth (OpenID Connect), LDAP, or authentication by a reverse
  proxy. A local user database exists but is the least preferred.
- The application requires no sign-in by default. Turning on the web UI prompts
  the owner to set up some form of authentication.

## How we apply it

- "No sign-in" can be chosen for the web UI only while it listens on this
  machine. Anything reachable from the network needs authentication.
- A role is a set of permissions: view, work, approve, operate, admin. Four
  roles ship (owner, operator, member, viewer) and the owner can define others.
- Roles are given to users or to groups the backend reports.
- Anything not granted is refused. An action nobody has classified needs admin.
- Agents are not users. A sandboxed team keeps its own credential.

## Not decided yet

Department boundaries: limiting a role to some teams, and which teams may
message each other.
