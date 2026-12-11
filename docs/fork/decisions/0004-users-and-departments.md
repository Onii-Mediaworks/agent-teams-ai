# 0004: Users, roles and department boundaries

Status: proposed. Needs the owner's decision.

## Problem

Everyone who can open the app or the web UI can do everything. The organization
map groups teams for display and restricts nothing. We need to know who is
acting, what they may do, and which teams may reach each other.

## What each option needs from you

**A. Sign in through Authentik at the reverse proxy (recommended).** The proxy
authenticates the person and tells the web UI who they are. Roles and department
membership live in one file only the operator can edit.
No passwords stored here. Needs a working Authentik and reverse proxy, and the
web UI must accept identity only from that proxy.

**B. Accounts built into the app.** The app stores users and passwords.
Works without other services, but we would own password storage, resets and
lockout, and would likely replace it with Authentik later.

**C. A separate management service first.** Users, policy and teams move into a
server of their own.
The strongest result and much the largest change; it moves far from upstream.

## Proposed rules (for A or B)

| Role | May |
| --- | --- |
| Owner | Everything, including roles and policy |
| Department lead | Launch, stop, approve and assign within their departments |
| Member | See their departments, comment, assign tasks |
| Viewer | Read only |

- A department is a unit in the organization map. A team belongs to one.
- Anything not granted is refused.
- A lower level can narrow what a higher level allows, never widen it.
- Agents are not users. A team keeps its own credential, which opens only its
  own team, plus messaging to teams its department is allowed to reach.
- Every approval, launch and role change records who did it.
- Any agent can record an objection or escalate to a person, whatever its role.

## Order of work

1. Department boundaries between teams, for sandboxed teams. They already have
   their own credentials, so this needs no user accounts.
2. Identity from the proxy, and the owner and viewer roles.
3. Department leads and members, and who-did-what in the history.
