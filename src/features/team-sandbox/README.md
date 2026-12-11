# Team sandbox

Runs a team's runtime, and everything it starts, inside the
[Fibrewall](https://github.com/bi0shacker001/fibrewall) sandbox. See
[docs/fork/SANDBOX.md](../../../docs/fork/SANDBOX.md).

- `core/domain/sandboxPolicy.ts`: what a team may read and write.
- `core/domain/sandboxMode.ts`: disabled, idle or active, and when it can change.
- `core/domain/switchPolicy.ts`: what idle and active mean for a team.
- `main/confineTeamRuntime.ts`: turns a launch into a confined one.
- `renderer/SandboxModeButton.tsx`: the three-way switch in a team's header.
- `native/team-sandbox/`: the launcher program.
