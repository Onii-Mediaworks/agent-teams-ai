# UI cleanup plan

Based on an outside review of `testing-ui` (2026-12-11), checked against the code.
The Phase 1 quick wins are built on `testing-ui`.

## Design workflow

Use the locally installed Penpot for Agent Teams UI design. Start with the
[control API goal](BACKLOG.md) workflows for monitoring an operation,
requesting cancellation and checking the audit receipt. Use synthetic data.
Show pending, denied, failed, cancelled and already-completed states, including
the case where work finishes while cancellation is pending. Link each design
to the corresponding API behavior and accessibility checks before UI handoff.

## The idea

1. One **Needs me** view for everything waiting on a person: permission requests,
   blocked agents, questions, reviews, and the history of what was decided.
2. A quieter team page: one main button, labeled navigation, the board on one row.
3. Settings grouped into App, Agents, Access and System.
4. A step-by-step setup for remote access, with a role table instead of free text.

## Corrections to the review

| Review says | The code says | Effect |
| --- | --- | --- |
| The board needs work to stay on one row | A one-row layout already exists; the board just defaults to the grid (`KanbanBoard.tsx:350`) and forgets the choice | Becomes a quick win |
| Turning the web UI off from a shell is already covered | No variable turns it off. Today you use the desktop app, or delete `web-ui/settings.json` | Add one with the lockout work |
| History can show which person decided, and from where | History records only that a person did | Record the signed-in user before building the History tab |
| Redirect address ends in `/auth/callback` | It is `/login/oidc/callback` | Use the real one in the wizard |
| New text can be English only and fall back | Translation files must have matching keys | Add each key to all of them |

Also: `TeamDetailView.tsx` is at its frozen size limit (3,737 lines), so any change
there must first move code out, even a small one. Session length is not a setting
today; it is fixed at 12 hours.

Confirmed as described: the five native tooltips, the floating button being the
workspace switcher, the four stacked team sections, and the existing Attention
inbox to build on (it is mounted only on the dashboard so far).

## Phase 1: quick wins

In this order. Each is small and low risk.

1. Board on one row by default, and remember the chosen layout.
2. Replace the five native tooltips.
3. Move the team header into its own component; label its icon buttons; put Edit
   and Delete under "More".
4. Move GitHub, Discord and updates into the app menu.
5. Move the workspace switcher into the top bar.
6. Group the Settings tabs, and give Remote access its own page.
7. Rename the permission buttons: "Allow once", "Deny", "Always allow…".
   "Approve" then only means accepting a review.
8. Quieter unread badges; archived chats collapsed.

## Phase 2: Needs me

1. Add permission requests and blocked agents to the Attention inbox, with Allow
   and Deny in the row. Answering in either place must clear both.
2. One "Needs me" count in the top bar.
3. Record who decided, then add the History tab and take history out of Settings.
4. Role table and "check a person", reading and writing the same settings as now.
5. Compact agent strip above the board; hideable columns.

## Phase 3: larger changes

1. Remote access wizard, with settings checks and a test sign-in.
2. Lockout protection: refuse a setup nobody can administer, optional backup
   owner, and a shell switch to turn remote access off.
3. Team page tabs. This is the likeliest to conflict with upstream merges, so
   decide on it after Phases 1 and 2 show how much clutter is left.

## Rules for every change

- A permission request is never hidden by a filter or a collapsed section.
- Turning off prompts or exposing the app always says what will happen.
- Keyboard reachable, visible labels, works at narrow widths and with long
  translations.
