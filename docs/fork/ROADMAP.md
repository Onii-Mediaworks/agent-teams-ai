# Remediation roadmap

Ordered by dependency, then risk. Item IDs refer to [BACKLOG.md](BACKLOG.md).

## M1: Close the obvious self-escalation paths (done)

SEC-1, SEC-2, ENG-1. Small, reversible, no architectural commitment.

## M2: Approvals that cannot get lost

PERM-1 → PERM-2 → PERM-3, then PERM-4, PERM-9, SEC-12.

Exit criteria: reloading or restarting the app never loses a request; every
request ends in a recorded terminal state; tests cover reload, restart, runtime
death and double answers.

This comes before changing launch defaults (SEC-5): making manual mode the
default while requests can vanish would stall teams.

## M3: Failures are visible

REL-1, REL-2, REL-5, REL-8, PERM-6, then PERM-5.

## M4: Containment

SEC-6, SEC-10, SEC-7, SEC-9, REL-4, REL-6. Then SEC-5.

This is the first point at which running unattended teams again is reasonably
safe, because limits no longer depend on agents following instructions.

## M5: Identity and authorization

ADR 0002 decision → SEC-3, SEC-4, SEC-8, SEC-11, PERM-8.

## M6: Remote management

MGMT-1 → MGMT-2 → MGMT-3 → MGMT-4, MGMT-5.

## M7: Humans in the organization

ORG-1 → ORG-2, ORG-3, ORG-4.

## Bringing the workforce back

| Level | Needs | What it allows |
| --- | --- | --- |
| Supervised pilot | M1–M3 | One team, synthetic or low-value project, operator present |
| Unattended, contained | M4 | Departments in sandboxes with spend limits |
| Multi-department, remote | M5, M6 | Remote approval and enforced boundaries |
