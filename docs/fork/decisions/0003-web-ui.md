# 0003: The web UI is the desktop UI over an authenticated bridge

Status: accepted for development; merging to `main` awaits the owner.

## Context

The owner wants full remote management with one UI for desktop and browser. The
desktop renderer talks to the main process through about 200 IPC methods. The
upstream browser mode implements a small part of them over an unauthenticated
API, and upstream's hosted-web branch is an unfinished rewrite far behind main.

## Decision

Run the unchanged preload in the browser, with `electron` replaced by a shim that
carries `ipcRenderer` over HTTP and server-sent events. In the main process,
record `ipcMain` handlers and call them for authenticated browser requests,
through a separate server with a deny-by-default channel list.

## Alternatives

- **Extend the HTTP API method by method.** A second client implementation that
  drifts from the desktop one every time upstream adds a feature.
- **Remote desktop or exposed DevTools.** No authentication model and no way to
  restrict what a session can do.
- **Headless service first.** The better end state (MGMT-3), but it needs the
  main process split apart before anything is usable.

## Consequences

- New upstream UI features work remotely once their channels are allowed.
- The desktop app must be running; this is not headless operation.
- The web UI is a privileged surface. It is separate from the local control API
  that agents use, and agents are given only the token's hash.
