/**
 * Which IPC channels a remote browser session may use. Deny by default: a channel
 * added upstream stays desktop-only until someone lists it here.
 *
 * Deliberately not listed: terminal, file editor, shell and native dialogs, API
 * keys and provider sign-in, installers, updater, SSH and window control.
 */
const ALLOWED_NAMESPACES = [
  'appStartup:',
  'config:',
  'crossTeam:',
  'member-log-stream:',
  'member-work-sync:',
  'notifications:',
  'organizations:',
  'review:',
  'review-flow:',
  'schedule:',
  'team:',
  'team-group-chats:',
  'token-usage:',
  'user-attention:',
];

const ALLOWED_CHANNELS = new Set([
  'teamSetup:draft',
  // Sessions and projects (read only).
  'get-app-version',
  'get-projects',
  'get-repository-groups',
  'get-session-detail',
  'get-session-groups',
  'get-session-metrics',
  'get-sessions',
  'get-sessions-by-ids',
  'get-sessions-paginated',
  'get-subagent-detail',
  'get-waterfall-data',
  'get-worktree-sessions',
  'search-all-projects',
  'search-sessions',
  'validate-mentions',
  'validate-path',
  // Status the UI needs to render (read only).
  'cliInstaller:getProviderStatus',
  'cliInstaller:getStatus',
  'cliInstaller:progress',
  'codexRuntime:getStatus',
  'context:changed',
  'context:getActive',
  'context:list',
  'httpServer:getStatus',
  'openCodeRuntime:getStatus',
  'openCodeRuntime:progress',
  'skills:changed',
  'skills:getDetail',
  'skills:list',
  'updater:status',
  'workspace-trust:get-launch-status',
  'workspace-trust:get-project-status',
]);

/** Inside an allowed namespace, but they open dialogs or programs on the host. */
const HOST_ONLY_CHANNELS = new Set([
  'config:findWslClaudeRoots',
  'config:openInEditor',
  'config:selectClaudeRootFolder',
  'config:selectFolders',
]);

export function isRemoteChannelAllowed(channel: string): boolean {
  if (HOST_ONLY_CHANNELS.has(channel)) return false;
  return (
    ALLOWED_CHANNELS.has(channel) ||
    ALLOWED_NAMESPACES.some((namespace) => channel.startsWith(namespace))
  );
}
