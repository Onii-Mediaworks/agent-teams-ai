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
  const path = rawPath.split('?', 1)[0].replace(/\/+$/, '') || '/';
  if (!path.startsWith('/api/') || path.includes('..') || path.includes('//')) return 'deny';
  if (DENIED.some((pattern) => pattern.test(path))) return 'deny';
  const verb = method.toUpperCase();
  if (verb === 'GET' || verb === 'HEAD') return 'view';
  if (READ_POSTS.has(path)) return 'view';
  if (TEAM_OPERATIONS.some((pattern) => pattern.test(path))) return 'operate';
  return 'admin';
}
