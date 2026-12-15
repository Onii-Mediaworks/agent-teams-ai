/**
 * The HTTP routes a team's own tools call. A team's credential opens these and
 * nothing else: no configuration, launching, stopping or other teams.
 * Routes are matched on the pattern the server routed to, never on the raw URL.
 */
const OWN_TEAM_ROUTES: readonly (readonly [method: 'GET' | 'POST', route: string])[] = [
  ['POST', '/api/teams/:teamName/memory'],
  ['GET', '/api/teams/:teamName'],
  ['GET', '/api/teams/:teamName/runtime'],
  ['GET', '/api/teams/:teamName/board-target'],
  ['GET', '/api/teams/:teamName/cross-team/recipient'],
  ['GET', '/api/teams/:teamName/cross-team/targets'],
  ['GET', '/api/teams/:teamName/member-work-sync/:memberName'],
  ['GET', '/api/teams/:teamName/pipeline'],
  ['POST', '/api/teams/:teamName/pipeline'],
  ['POST', '/api/teams/:teamName/member-work-sync/:memberName/refresh'],
  ['POST', '/api/teams/:teamName/member-work-sync/report'],
  ['POST', '/api/teams/:teamName/opencode/runtime/bootstrap-checkin'],
  ['POST', '/api/teams/:teamName/opencode/runtime/deliver-message'],
  ['POST', '/api/teams/:teamName/opencode/runtime/heartbeat'],
  ['POST', '/api/teams/:teamName/opencode/runtime/task-event'],
];

const GROUP_CHATS = '/api/teams/:teamName/group-chats/';

/** Progress of a launch, addressed by its unguessable run id. */
const LAUNCH_PROGRESS = '/api/teams/provisioning/:runId';

export function isOpenToTeam(
  team: string,
  request: { method: string; route: string | undefined; teamParam: unknown }
): boolean {
  const { method, route, teamParam } = request;
  if (!route) return false;
  if (method === 'GET' && route === LAUNCH_PROGRESS) return true;
  if (teamParam !== team) return false;
  if (method === 'POST' && route.startsWith(GROUP_CHATS)) return true;
  return OWN_TEAM_ROUTES.some(([allowed, pattern]) => allowed === method && pattern === route);
}
