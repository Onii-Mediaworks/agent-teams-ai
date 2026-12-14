# Contributing

Thanks for contributing to Agent Teams!

## Before You Start

For large changes, open an issue on the [Onii Mediaworks fork](https://github.com/Onii-Mediaworks/agent-teams-ai/issues) first. Small fixes, bug reports, and improvements are welcome as pull requests to this fork.

## Contribution terms

No CLA or copyright assignment is required for contributions to this fork. You keep copyright
in your contribution and submit it under the license applicable to the code you are changing.
For the AGPL-covered portions of this fork, that means the [repository's AGPL-3.0 license](../LICENSE),
without a separate grant to relicense the contribution or offer it under additional terms.
Separately licensed files and components retain their terms and notices.

Only submit code you have the right to contribute. Identify third-party code and its license in
the pull request. These terms apply to submissions to this fork, not independently made
submissions to upstream.

## Prerequisites
- Node.js 26.12.1 Current (recommended for source builds) or Node.js 24.22.1 LTS
- pnpm 11.22.0
- macOS, Windows, or Linux

On macOS, official Node.js 24 prebuilt binaries require macOS 13.5+ for source development.
Node.js 26 does not bundle Corepack; install the pinned pnpm version separately if needed.

## Setup
```bash
pnpm install
pnpm dev
```

## Quality Gates
Before opening a PR, run:
```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

Or all at once:
```bash
pnpm check
```

## Pull Request Guidelines
- Keep changes focused and small - one purpose per PR.
- Add/adjust tests for behavior changes.
- Update docs when changing public behavior or setup.
- Use clear PR titles and include a short validation checklist.
- Avoid committing large hardcoded data blobs. If data can be fetched at runtime or generated at build time, prefer that approach.

## AI-Assisted Contributions

AI coding tools are welcome, but **you are responsible for what you submit**:

- **Review before submitting.** Read every line of AI-generated code and understand what it does. Do not submit raw, unreviewed AI output.
- **Do not commit AI workflow artifacts.** Planning documents, session logs, step-by-step plans, or other outputs from AI tools do not belong in the repository.
- **Test it yourself.** AI-generated code must be manually verified - run the app, confirm the feature works, check edge cases.
- **Keep it intentional.** Every line in your PR should exist for a reason you can explain. If you can't explain why a piece of code is there, remove it.

## What Does NOT Belong in the Repo
- Personal planning/workflow artifacts (AI session plans, task lists, etc.)
- Large static data that could be fetched at runtime
- Generated files that aren't part of the build output

## Commit Style
- Prefer conventional commits (`feat:`, `fix:`, `chore:`, `docs:`).
- Include rationale in commit body for non-trivial changes.

## Reporting Bugs
Please include:
- OS version
- App version / commit hash
- Repro steps
- Expected vs actual behavior
- Logs/screenshots when possible
