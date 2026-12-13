import { isOpenToTeam } from '../core/domain/teamApiAccess';

import { consumeProxyTicket, sameSecret, teamOfToken } from './apiCredentials';

import type { FastifyInstance } from 'fastify';

/** Lets the operator use the whole API on the desktop. */
export const OPERATOR_TOKEN_ENV = 'AGENT_TEAMS_API_TOKEN';
const MIN_OPERATOR_TOKEN_LENGTH = 32;

const remembered = new WeakMap<NodeJS.ProcessEnv, string>();

/** Read once and removed, so no program the app starts inherits it. */
function takeOperatorToken(env: NodeJS.ProcessEnv): string | null {
  const given = env[OPERATOR_TOKEN_ENV];
  delete env[OPERATOR_TOKEN_ENV];
  if (given !== undefined) {
    if (given.length >= MIN_OPERATOR_TOKEN_LENGTH) remembered.set(env, given);
    else remembered.delete(env);
  }
  return remembered.get(env) ?? null;
}

/**
 * The desktop API requires credentials independently of sandbox mode.
 * A confined team can reach the loopback port, so being local proves nothing.
 * Register before the routes.
 */
export function registerTeamApiGuard(
  app: FastifyInstance,
  env: NodeJS.ProcessEnv = process.env,
  desktop = true
): void {
  if (
    !desktop &&
    env.AGENT_TEAMS_SANDBOX !== '1' &&
    env[OPERATOR_TOKEN_ENV] === undefined &&
    !remembered.has(env)
  )
    return;
  const operatorToken = takeOperatorToken(env);

  app.addHook('onRequest', async (request, reply) => {
    const route = request.routeOptions.url;
    const reading = request.method === 'GET' || request.method === 'HEAD';
    // The interface's own files, and the browser's preflight, carry no data.
    if (request.method === 'OPTIONS' || (reading && !route?.startsWith('/api/'))) return;

    const token = /^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1];
    const ticket = request.headers['x-agent-teams-ticket'];
    if (typeof ticket === 'string' && consumeProxyTicket(ticket, request.method, request.url))
      return;
    if (token && operatorToken && sameSecret(token, operatorToken)) return;

    const team = token ? teamOfToken(token) : null;
    if (!team) {
      return reply.status(401).send({ error: 'This API requires a credential' });
    }
    const teamParam = (request.params as { teamName?: unknown } | undefined)?.teamName;
    if (!isOpenToTeam(team, { method: request.method, route, teamParam })) {
      return reply.status(403).send({ error: 'A team cannot use this API' });
    }
  });
}
