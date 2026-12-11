# Team sandbox

Runs a team's runtime, and everything it starts, inside the
[Fibrewall](https://github.com/bi0shacker001/fibrewall) sandbox. See
[docs/fork/SANDBOX.md](../../../docs/fork/SANDBOX.md).

- `core/domain/sandboxPolicy.ts`: what a team may read and write.
- `main/confineTeamRuntime.ts`: turns a launch into a confined one.
- `native/team-sandbox/`: the launcher program.
