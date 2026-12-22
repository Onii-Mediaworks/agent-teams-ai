# Tracker draft: Correlate adapter observations with native tasks

Native tasks already own history, attachments and review. Add an opt-in,
read-only controller SDK observer instead of a second task store or event bus.
The caller links a native task to an external run; the observer reads one
snapshot with an exact-team, read-only machine credential. It projects bounded
progress, board completion and opaque attachment references. Board completion
is not approval or proof of external execution.

V1 UI: no new control or change to existing cards. Future UI can show these
facts under the existing task's Activity view, with linked run ID and unavailable
state. No commands, scheduler, credentials management, or network beyond the
explicit caller-provided web client. IDs are repeatable snapshot identifiers;
transport/cursor/retry persistence is the caller's responsibility.

Acceptance: one fixture follows a native task from in progress to completed
with attachment metadata; repeated observations have stable IDs, no prompts,
description, attachment filename/path, or raw result are exported. Wrong-team,
overpowered credentials and malformed snapshots fail closed. Existing controller
calls have no new behavior unless the observer is explicitly created.
