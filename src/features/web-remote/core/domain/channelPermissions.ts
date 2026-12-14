/**
 * The permission each allowed channel needs. A channel not listed here needs
 * `admin`, so one added upstream is not open to lesser roles by accident.
 */
import type { ApiScope } from './apiPermissions';
import type { Permission } from './roles';

/** Reading, and the subscriptions that keep a screen up to date. */
const VIEW_VERBS = /^(get|list|load)([A-Z-]|$)/;
const VIEW = new Set([
  'config:get',
  'config:getClaudeRootInfo',
  'config:getTriggers',
  'review:checkConflict',
  'review:previewReject',
  'review:watchFiles',
  'review:unwatchFiles',
  'review-flow:get-overview',
  'team:aliveList',
  'team:approvalHistory',
  'team:launchFailureDiagnostics',
  'team:leadActivity',
  'team:leadContext',
  'team:memberSpawnStatuses',
  'team:processAlive',
  'team:projectContextView',
  'team:provisioningStatus',
  'team:setChangePresenceTracking',
  'team:setProjectBranchTracking',
  'team:setTaskLogStreamTracking',
  'team:setToolActivityTracking',
  'team:toolApprovalReplay',
  'member-log-stream:setTracking',
  'token-usage:refresh-snapshot',
  // Outside the namespaces: sessions, projects and status, all read only.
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
  'cliInstaller:getProviderStatus',
  'cliInstaller:getStatus',
  'codexRuntime:getStatus',
  'context:getActive',
  'context:list',
  'httpServer:getStatus',
  'openCodeRuntime:getStatus',
  'skills:getDetail',
  'skills:list',
  'workspace-trust:get-launch-status',
  'workspace-trust:get-project-status',
]);

/** Taking part: tasks and messages. */
const WORK = new Set([
  'crossTeam:send',
  'team:addTaskComment',
  'team:addTaskRelationship',
  'team:createTask',
  'team:deleteTaskAttachment',
  'team:removeTaskRelationship',
  'team:requestReview',
  'team:restoreTask',
  'team:saveTaskAttachment',
  'team:sendMessage',
  'team:setTaskClarification',
  'team:softDeleteTask',
  'team:startTask',
  'team:startTaskByUser',
  'team:updateKanban',
  'team:updateKanbanColumnOrder',
  'team:updateTaskFields',
  'team:updateTaskOwner',
  'team:updateTaskStatus',
  'team-group-chats:create',
  'team-group-chats:send',
  'team-group-chats:set-archived',
  'team-group-chats:set-reaction',
]);

const APPROVE = new Set(['team:toolApprovalReadFile', 'team:toolApprovalRespond']);

/** Needs admin even though its namespace is otherwise for operators. */
const ADMIN = new Set(['team:deleteTeam', 'team:permanentlyDeleteTeam']);

/** Running teams and handling their output. */
const OPERATOR_NAMESPACES = [
  'member-work-sync:',
  'organizations:',
  'review:',
  'schedule:',
  'team:',
];

export function permissionFor(channel: string): Permission {
  if (channel === 'teamSetup:draft') return 'operate';
  if (ADMIN.has(channel)) return 'admin';
  const namespace = channel.slice(0, channel.indexOf(':') + 1);
  const action = channel.slice(namespace.length);
  if (VIEW.has(channel) || (namespace && namespace !== 'config:' && VIEW_VERBS.test(action))) {
    return 'view';
  }
  if (WORK.has(channel)) return 'work';
  if (APPROVE.has(channel)) return 'approve';
  return OPERATOR_NAMESPACES.includes(namespace) ? 'operate' : 'admin';
}

/**
 * The token scope a bridge call needs, or `deny` when no token may make it. Approving is for a
 * signed-in person only, so a token never can.
 */
export function scopeForChannel(channel: string): ApiScope | 'deny' {
  if (channel === 'schedule:delete') return 'admin:other';
  switch (permissionFor(channel)) {
    case 'view':
      return 'read';
    case 'work':
      return 'work';
    case 'operate':
      return 'teams:operate';
    case 'approve':
      return 'deny';
    default:
      if (channel.startsWith('config:')) return 'admin:config';
      if (channel.startsWith('notifications:')) return 'admin:notifications';
      return 'admin:other';
  }
}
