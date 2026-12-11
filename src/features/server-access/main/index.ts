import { refusal, resolveServerAccess, type ServerAccess } from '../core/domain/serverAccess';

import type { FastifyInstance } from 'fastify';

export { refusal, resolveServerAccess } from '../core/domain/serverAccess';
export type { ServerAccess } from '../core/domain/serverAccess';

let access: ServerAccess | null = null;

/** The standalone server calls this before starting. The desktop app does not. */
export function configureServerAccess(env: NodeJS.ProcessEnv = process.env): ServerAccess {
  access = resolveServerAccess(env);
  return access;
}

export function registerServerAccessGuard(app: FastifyInstance): void {
  const policy = access;
  if (!policy) return;
  app.addHook('onRequest', async (request, reply) => {
    // Browsers send preflights without credentials, and they change nothing.
    if (request.method === 'OPTIONS') return;
    const refused = refusal(policy, request.headers);
    if (!refused) return;
    if (refused.status === 401) {
      void reply.header('WWW-Authenticate', 'Basic realm="Agent Teams", charset="UTF-8"');
    }
    return reply.status(refused.status).send({ error: refused.error });
  });
}
