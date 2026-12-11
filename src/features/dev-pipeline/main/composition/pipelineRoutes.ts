import { teamOfToken } from '@features/team-sandbox/main';

import type { PipelineRequest } from '../../contracts';
import type { DevPipeline } from './devPipeline';
import type { FastifyInstance, FastifyRequest } from 'fastify';

const ROUTE = '/api/teams/:teamName/pipeline';

let installed: DevPipeline | null = null;

/** Makes the pipeline available to the local API. */
export function installDevPipeline(pipeline: DevPipeline | null): void {
  installed = pipeline;
}

/** The team that proved who it is, if it is the one the address names. */
function provenTeam(request: FastifyRequest): string | null {
  const token = /^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1];
  const team = token ? teamOfToken(token) : null;
  return team && team === (request.params as { teamName?: string }).teamName ? team : null;
}

const UNPROVEN = {
  code: 'pipeline_needs_sandbox',
  error:
    'Connected systems are only available to teams that run in the sandbox, because the app has to know which team is asking.',
};
const UNAVAILABLE = {
  code: 'pipeline_unavailable',
  error: 'Connected systems are only available in the desktop app.',
};

export function registerPipelineRoutes(app: FastifyInstance): void {
  app.get(ROUTE, async (request, reply) => {
    const team = provenTeam(request);
    if (!team) return reply.status(403).send(UNPROVEN);
    if (!installed) return reply.status(501).send(UNAVAILABLE);
    return installed.accessFor(team);
  });

  app.post(ROUTE, async (request, reply) => {
    const team = provenTeam(request);
    if (!team) return reply.status(403).send(UNPROVEN);
    if (!installed) return reply.status(501).send(UNAVAILABLE);
    return installed.run(team, (request.body ?? {}) as PipelineRequest);
  });
}
