# 0005: Development pipeline toolkit

Status: proposed.

## Goal

Teams can run the whole development pipeline on whatever source host and CI/CD
system a user has, hosted or self-hosted:

issue → task → branch → pull request → CI → review → merge → release → deploy

People can do all of it from the app too, and see which agent did what. Nothing
is built around one organization's setup: every system is a connection the user
adds.

## Shape

**Connections.** A person adds a connection: a type, an address (so self-hosted
works the same as hosted), and a credential. Several of the same type are fine.

**One set of actions.** Each kind of system has one interface, and each product
has an adapter for it. Agents and the UI use the interface, so a team can move
from GitHub to Forgejo without new instructions. An adapter declares what it
supports; features only one product has stay available as extra actions.

**A broker in the app.** The app holds the credentials and makes the calls.
Agents get the actions as tools through the Agent Teams MCP server. They never
receive a token. Each team is granted specific connections, repositories and
actions; anything not granted is refused.

**Events in.** Webhooks (or polling, where a host cannot reach the app) turn a
new issue, review comment, failed build or alert into a task for a chosen team.

## What "full management" covers

| Area | Actions |
| --- | --- |
| Repositories | create, fork, archive, delete, settings, branches, tags, branch protection |
| Issues and planning | issues, comments, labels, milestones, boards |
| Pull requests | open, update, review, comment, resolve, merge, revert |
| CI/CD | list and start runs, read logs, rerun, cancel, edit pipeline files, runners, variables |
| Releases and packages | releases, assets, container images and packages |
| Access | members, teams, permissions, deploy keys, webhooks |
| Secrets | set and delete; values can never be read back |
| Security | dependency, code and secret scanning alerts |
| Deployments | environments, deploy, roll back, status |

## Risk levels

| Level | Examples | Default |
| --- | --- | --- |
| Read | view code, issues, logs | allowed once the connection is granted |
| Change | open a pull request, comment, rerun a build | allowed per team, recorded |
| Dangerous | merge to a protected branch, delete, force-push, change access or secrets, deploy to production | a person approves each time |

Users can tighten or loosen these per team. Every call is recorded with the team,
agent, target and result. A team's agents cannot change its rules.

## Systems, in build order

| Wave | Source hosts | CI/CD |
| --- | --- | --- |
| 1 | GitHub and GitHub Enterprise | GitHub Actions |
| 2 | Forgejo (including Codeberg), Gitea | Forgejo Actions, Gitea Actions, Woodpecker |
| 3 | GitLab, hosted and self-managed | GitLab CI, Jenkins |
| 4 | Bitbucket, Azure DevOps | Bitbucket Pipelines, Azure Pipelines, Drone, Buildkite, CircleCI, TeamCity |
| 5 | Gerrit, SourceHut | Argo CD, Flux, Tekton, container registries |

## Anything without an adapter

- Any Git server: clone, branch and push over SSH or HTTPS.
- Any tool with an MCP server, a UTCP manual or an OpenAPI description: add it as
  a connection and grant its actions the same way. Actions of unknown risk count
  as dangerous until a person says otherwise.
- Generic incoming and outgoing webhooks, including to private network addresses
  the user allows.
- A documented adapter interface, so anyone can add a system as a plugin.

## Build order

1. Connections, credential storage, per-team grants, approvals and history.
2. GitHub: read, then change, then dangerous actions. The existing pull request
   monitor already handles GitHub sign-in and keychain storage; reuse it.
3. Generic connections (MCP, UTCP, OpenAPI, webhooks), so everything has a way
   in before it has a dedicated adapter.
4. Waves 2 to 5.
5. The pipeline view: each task with its branch, pull request, build and
   deployment in one place.

## Consequences

- This is the largest addition to the fork. It lives in its own feature folder to
  keep upstream merges manageable.
- An agent with a shell can still use any credential it can reach. The team
  sandbox removes these from agents' environments, so grants are only a real
  boundary for teams that run sandboxed.
- No paid services are required.
