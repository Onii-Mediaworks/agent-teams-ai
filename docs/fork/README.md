# Onii Mediaworks fork of Agent Teams

An independently maintained fork of
[777genius/agent-teams-ai](https://github.com/777genius/agent-teams-ai), used as
Onii Mediaworks' agent workforce management platform. Licensed AGPL-3.0, like
upstream; upstream history, copyright and notices are preserved.

| Document | Contents |
| --- | --- |
| [Web UI](WEB_UI.md) | Desktop-hosted browser interface, named sign-in, roles and Team planner |
| [API guide](API.md) | Machine and user tokens, schedule routes, discovery and OpenAPI status |
| [Route reference](CONTROL-API-DELIVERY.md) | Authenticated commands, replay, restrictions and outstanding work |
| [Target API scope](CONTROL-API-SCOPE.md) | Acceptance criteria across eleven capability areas |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Isolated dev environment, build, test, release, install |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Original architecture and historical trust boundaries |
| [Active control API goal](BACKLOG.md) | Implementation milestones and completion criteria |
| [Control API audit](CONTROL-API-AUDIT.md) | Capability gaps, contract and synthetic acceptance scenario |
| [UI plan](UI_PLAN.md) | Local Penpot design workflow and operator screens |
| [BACKLOG.md](BACKLOG.md) | Engineering backlog with stable IDs |
| [ROADMAP.md](ROADMAP.md) | Dependency-ordered remediation plan |
| [decisions/](decisions/) | Architecture decision records |

This repository is public. Never commit credentials, operational
configuration, or anything describing the organization's private data.

## Remotes and upstream tracking

| Remote | Repository | Use |
| --- | --- | --- |
| `origin` | `Onii-Mediaworks/agent-teams-ai` | all pushes |
| `upstream` | `777genius/agent-teams-ai` | fetch only; set its push URL to a dummy value |

```bash
git remote add upstream https://github.com/777genius/agent-teams-ai.git
```

```bash
git remote set-url --push upstream DISABLED
```

Strategy:

1. All work is committed to the `testing` branch and built there. After a
   successful build, backend fixes are merged into `main` directly; user-facing
   changes need the owner's approval first. The fork does not use pull requests.
2. Merge `upstream/main` into `testing` every two weeks, and sooner for
   upstream security fixes. Merge, do not rebase, so published history stays
   stable.
3. Keep fork changes small and in new files where possible. Edits to upstream
   files should be a few lines that call into a new module.
4. Write generic defect fixes so they apply to upstream unchanged, in their own
   commits, separate from fork-specific policy.
5. Fork-only documentation lives under `docs/fork/`; fork-only scripts under
   `scripts/fork/`.

Upstream's [Git delivery policy](../GIT_DELIVERY_POLICY.md) contains an
exception tied to the upstream owner's identity. Neither it nor the pull request
process there applies to this fork.

## Version baseline

| | Commit | Date |
| --- | --- | --- |
| Release `v2.19.0` (the deployed version at fork time) | `2a4e1c2938` | 2026-11-24 |
| Fork point (`upstream/main`) | `314f7affc9` | 2026-12-10 |

`upstream/main` was 379 commits ahead of `v2.19.0` at fork time, including
Attention Inbox and budget integration and OpenCode lifecycle fixes. The fork
is based on `main`, so a build from the fork is **not** a drop-in patch release of
2.19.0. Treat the first deployment as an upgrade: back up application data and
`~/.claude` first.
