# Connectors

A connector teaches the app about one kind of system. The app does the rest for
it: keeping the credential, deciding what each team may do, asking a person
before risky actions, and recording every call.

## Connect a system

In **Settings → Agents → Integrations**, add a connection with its access token,
then give a team access to the repositories it should work on. Teams can only use
connections while the team sandbox is on (see [SANDBOX.md](SANDBOX.md)).

## Add one without code

Put a JSON file in the `pipeline/connectors` folder inside the app's data folder.
It is read the next time it is needed; no restart. This one is a start for
Forgejo or Gitea:

```json
{
  "kind": "forgejo",
  "label": "Forgejo",
  "auth": { "header": "authorization", "prefix": "token " },
  "actions": {
    "repo.view": {
      "description": "Show a repository",
      "method": "GET",
      "path": "/repos/{owner}/{repo}",
      "risk": "read"
    },
    "issue.create": {
      "description": "Open an issue",
      "method": "POST",
      "path": "/repos/{owner}/{repo}/issues",
      "risk": "change",
      "params": {
        "title": { "type": "name", "required": true },
        "body": { "type": "text" }
      }
    },
    "pr.merge": {
      "description": "Merge a pull request",
      "method": "POST",
      "path": "/repos/{owner}/{repo}/pulls/{number}/merge",
      "risk": "dangerous",
      "params": {
        "number": { "type": "number", "required": true },
        "Do": { "type": "name", "required": true, "choices": ["merge", "squash", "rebase"] }
      }
    }
  }
}
```

The connection's address would be `https://your-server/api/v1`.

- `{owner}` and `{repo}` come from the repository the team asks about. Other
  `{names}` must be required parameters.
- Parameters not used in the path become the query (`GET`) or the JSON body.
- `risk` is `read`, `change` or `dangerous`. Left out, it is `dangerous`.
  A `DELETE` is always dangerous, and anything but `GET` is at least a change.
- An action whose path lacks `{owner}` and `{repo}` only works for teams that
  were given every repository.

A file is only data; it cannot run code. It does decide where the credential is
sent on the connection's server, so only install files you trust.

## Add one in code

For anything a file cannot describe, implement `Connector`
(`src/features/dev-pipeline/core/domain/connector.ts`) and pass it to
`createDevPipeline`. The GitHub connector is the example to follow.
