# Task and memory chat

Open Organizations in the local desktop window, select a team assigned to exactly one organization, and use Task and memory chat. The host resolves membership from the configured organization map. A generated map grants no membership. Use the existing task detail panel for assignment, dependencies, progress comments, evidence, and handoff. Chat creates and lists tasks through the same task service and does not migrate the board.

Sandboxed teams can submit a JSON POST to their own loopback control route, `/api/teams/:teamName/memory`, with their existing team bearer token. The request accepts `{"operation":"save","kind":"evidence","text":"..."}` or `{"operation":"find","text":"..."}`. Scope and provenance are assigned by the host. Records live under the host application data directory, outside the team sandbox's filesystem grants.

## Private scratchspace

The control credential identifies only a team. Runtime member directories resolve named delivery destinations. Neither mechanism authenticates the individual making a scratchspace request. The SQLite store supports host-only private records keyed by organization, team, and agent. External team credentials and desktop chat cannot select a member's scratchspace.

A worker integration needs a host-owned channel bound to one launched run, its organization, its team, and its agent before worker input is received. Revoke it when the run ends, and reject stale identities after restart or membership changes. The operations on that channel should derive scratchspace scope from the binding and accept only record contents or a search term. No public issuance endpoint is needed.
