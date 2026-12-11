# Development

## Where things run

**Builds and test suites run in GitHub Actions, not on the maintainer's
workstation.** Push to `testing`, then start a build:

```bash
gh workflow run ci.yml --repo Onii-Mediaworks/agent-teams-ai --ref testing
```

After the build passes, merge backend fixes into `main`. Ask the owner before
merging anything user-facing, and keep backend commits ahead of user-facing ones
on `testing` so they can be merged separately.

`ci.yml` is upstream's workflow: source guards,
typecheck, lint, the Vitest suite in four shards, MCP and controller tests, and a
workspace build. It uses GitHub-hosted runners, which are free for public
repositories.

## Local sandbox

For small checks on a machine that also runs a real Agent Teams installation,
use `scripts/fork/sandbox.sh` (Linux, needs bubblewrap). It hides the home
directory, `/tmp`, other processes and the network, so nothing can reach the
real installation's data or its control port.

One-time setup, from the directory that contains the checkout:

1. Unpack the Node version in `.nvmrc` into `.toolchain/`, verifying it against
   `SHASUMS256.txt` from nodejs.org.
2. Install pnpm and dependencies:

```bash
scripts/fork/sandbox.sh --net npm install -g --prefix ../.toolchain/global pnpm@11.22.0
```

```bash
scripts/fork/sandbox.sh --net pnpm install --frozen-lockfile
```

Then, for example:

```bash
scripts/fork/sandbox.sh pnpm exec vitest run test/main/utils/toolApprovalRules.test.ts
```

Never run `pnpm dev`, launch teams, or run smoke tests outside the sandbox on a
machine with a real installation, and never point them at real projects.

## Workbench: developing the app with the app

`scripts/fork/workbench.sh` runs a build of this app with its own home folder
and its own checkout, apart from any real installation. Teams created in it can
work on this repository using whatever model providers you connect there.

1. Start the "fork preview" workflow (`git push origin HEAD:preview/<name>`),
   download its artifact and unpack it into `<workspace>/.workbench/build`.
2. Run the script. Connect providers in the app; sign in to command-line tools
   with `scripts/fork/workbench.sh --shell`.
3. Create a team whose project is `.workbench/home/agent-teams-ai`.

The rules above apply to those teams too: they push to `testing` and builds run
on GitHub. The workbench cannot open a browser, so copy sign-in links into one
yourself.

## Baseline

At the fork point, on Linux with Node 26.12.1: controller build, MCP build and
`pnpm typecheck:workspace` passed. The full local test run was stopped before
completion; the authoritative baseline is the CI run on `main`.

## Release and install

Not yet established (backlog ENG-3). Upstream's process is in
[docs/RELEASE.md](../RELEASE.md); its publishing workflows depend on upstream
signing credentials and must not be run here. Until ENG-3 lands, nothing from
this fork is installed over an existing deployment.

Before any future install: stop all teams, quit the app, and back up
`~/.claude` and the application's user data directory.

## Operator settings added by the fork

| Variable | Effect |
| --- | --- |
| `AGENT_TEAMS_PROVIDER_TIMEOUT_MS` | How long a provider's startup check may take. Default 20000 (upstream: 8000). |
| `AGENT_TEAMS_ALLOW_REMOTE_UNATTENDED_LAUNCH=1` | Lets HTTP/MCP callers launch teams with approvals disabled. Leave unset. See [decision 0001](decisions/0001-agent-originated-launches.md). |
