/**
 * What a signed-in person needs to call the local control API through the web server, or whether
 * they may not call it at all. Anything not listed needs `admin` to change and `view` to read,
 * so a route added later is not open to lesser roles by accident. `approve` is never granted here.
 */
import type { Permission } from './roles';

export type ApiAccess = Permission | 'deny';

/** Only the desktop (or the runtime on this computer) may use these. */
const DENIED = [
  /^\/api\/app\/connection\/(confirmation|retry)$/,
  /^\/api\/teams\/[^/]+\/opencode\/runtime\//,
  /^\/api\/teams\/[^/]+\/member-work-sync\/report$/,
  /^\/api\/ssh\//,
  /^\/api\/updater\//,
  /^\/api\/open-(path|external)$/,
  /^\/api\/config\/(select-folders|open-in-editor)$/,
];

/** POST calls that only read. */
const READ_POSTS = new Set([
  '/api/search',
  '/api/read-agent-configs',
  '/api/read-claude-md',
  '/api/read-directory-claude-md',
  '/api/read-mentioned-file',
  '/api/validate/mentions',
  '/api/validate/path',
]);

/** Starting, stopping and changing teams. */
const TEAM_OPERATIONS = [
  /^\/api\/teams$/,
  /^\/api\/teams\/[^/]+\/(launch|stop|force-stop|update|trash)$/,
];

export function apiAccessFor(method: string, rawPath: string): ApiAccess {
  const raw = rawPath.split('?', 1)[0];
  if (raw.includes('\\') || /%(?:2f|5c|25|3f|23)/i.test(raw)) return 'deny';
  let path: string;
  try {
    path = decodeURIComponent(raw).replace(/\/+$/, '') || '/';
  } catch {
    return 'deny';
  }
  if (!path.startsWith('/api/') || path.includes('..') || path.includes('//')) return 'deny';
  if (DENIED.some((pattern) => pattern.test(path))) return 'deny';
  const verb = method.toUpperCase();
  if (verb === 'GET' || verb === 'HEAD') return 'view';
  if (READ_POSTS.has(path)) return 'view';
  if (TEAM_OPERATIONS.some((pattern) => pattern.test(path))) return 'operate';
  return 'admin';
}

/** What an API token can be allowed to do. A token has exactly the scopes it was given. */
export const API_SCOPES = [
  'read',
  'work',
  'teams:operate',
  'admin:config',
  'admin:notifications',
  'admin:other',
] as const;
export type ApiScope = (typeof API_SCOPES)[number];

/** The scope a call needs, or `deny` when no token may make it. `approve` is not a scope. */
export function apiScopeFor(method: string, rawPath: string): ApiScope | 'deny' {
  const access = apiAccessFor(method, rawPath);
  if (access === 'deny') return 'deny';
  if (access === 'view') return 'read';
  if (access === 'operate') return 'teams:operate';
  const path = decodeURIComponent(rawPath.split('?', 1)[0]).replace(/\/+$/, '');
  if (path === '/api/config' || path.startsWith('/api/config/')) return 'admin:config';
  if (path === '/api/notifications' || path.startsWith('/api/notifications/')) {
    return 'admin:notifications';
  }
  return 'admin:other';
}

/** The permissions a set of scopes amounts to, for code that asks about permissions. */
export function permissionsForScopes(scopes: ReadonlySet<string>): ReadonlySet<Permission> {
  const permissions = new Set<Permission>();
  if (scopes.has('read')) permissions.add('view');
  if (scopes.has('work')) permissions.add('work');
  if (scopes.has('teams:operate')) permissions.add('operate');
  if ([...scopes].some((scope) => scope.startsWith('admin:'))) permissions.add('admin');
  return permissions;
}
