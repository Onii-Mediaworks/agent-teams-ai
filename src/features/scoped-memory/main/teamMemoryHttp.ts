import { teamOfToken } from '@features/team-sandbox/main';

import { ScopedMemoryStore } from './infrastructure/ScopedMemoryStore';

import type { MemoryKind } from './infrastructure/ScopedMemoryStore';
import type { FastifyInstance } from 'fastify';

export const TEAM_MEMORY_ROUTE = '/api/teams/:teamName/memory';

export function registerTeamMemoryHttp(
  app: FastifyInstance,
  root: string,
  organizationFor: (team: string) => Promise<string | null>
) {
  const memory = new ScopedMemoryStore(root);
  app.post<{ Params: { teamName: string }; Body: Record<string, unknown> }>(
    TEAM_MEMORY_ROUTE,
    async (request, reply) => {
      // eslint-disable-next-line sonarjs/no-hardcoded-ip -- exact loopback peers, including IPv4-mapped IPv6
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '')) {
        return reply.code(403).send();
      }
      const token = /^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1];
      const team = token && teamOfToken(token);
      if (!team || team !== request.params.teamName) return reply.code(403).send();
      const body = request.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) return reply.code(400).send();
      const { operation } = body;
      const accepted = operation === 'save' ? ['operation', 'kind', 'text'] : ['operation', 'text'];
      if (
        (operation !== 'save' && operation !== 'find') ||
        Object.keys(body).some((key) => !accepted.includes(key)) ||
        typeof body.text !== 'string' ||
        body.text.length > 32000 ||
        (operation === 'save' &&
          (!body.text.trim() ||
            !['note', 'decision', 'evidence', 'handoff'].includes(String(body.kind))))
      ) {
        return reply.code(400).send();
      }
      const organization = await organizationFor(team);
      if (!organization) return reply.code(403).send();
      const actor = { organization, team, agent: 'team credential', mayPublish: false };
      const scope = { organization, team, visibility: 'team' } as const;
      return operation === 'save'
        ? {
            id: memory.append(
              actor,
              scope,
              body.kind as MemoryKind,
              body.text,
              'Authenticated team API'
            ),
          }
        : { records: memory.search(actor, scope, body.text) };
    }
  );
}
