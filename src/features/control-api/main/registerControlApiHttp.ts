import { issueProxyTicket } from '@features/team-sandbox/main';

import {
  CONTROL_API_ACTOR_ROUTE,
  CONTROL_API_CAPABILITIES_ROUTE,
  CONTROL_API_HEALTH_ROUTE,
  CONTROL_API_SCHEMA_ROUTE,
  CONTROL_API_UTCP_ROUTE,
} from '../contracts';
import {
  buildCapabilities,
  buildHealth,
  buildUtcpManual,
  CONTROL_API_OPERATIONS,
  describeExistingMcpTools,
  findOperation,
  type HealthProbes,
  localControlActor,
} from '../core';

import type { FastifyInstance } from 'fastify';

export interface ControlApiHttpDeps {
  /** Names of the tools the MCP server registers. */
  mcpToolIds: readonly string[];
  probes: HealthProbes;
}

async function readAppVersion(app: FastifyInstance): Promise<string | null> {
  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/version',
      headers: { 'x-agent-teams-ticket': issueProxyTicket('GET', '/api/version') },
    });
    const text = response.body.trim();
    if (response.statusCode !== 200 || !text) return null;
    // /api/version sends the version as plain text; accept a JSON string too
    return text.startsWith('"') ? String(JSON.parse(text)) : text;
  } catch {
    return null;
  }
}

/** Read-only: these routes never call a model, start a runtime or change any state. */
export function registerControlApiHttp(app: FastifyInstance, deps: ControlApiHttpDeps): void {
  const all = () => [...CONTROL_API_OPERATIONS, ...describeExistingMcpTools(deps.mcpToolIds)];
  app.get(CONTROL_API_CAPABILITIES_ROUTE, async () =>
    buildCapabilities(await readAppVersion(app), deps.mcpToolIds)
  );
  app.get(CONTROL_API_SCHEMA_ROUTE, async (request, reply) => {
    const { operation } = request.params as { operation: string };
    const found = findOperation(all(), operation);
    if (!found) return reply.code(404).send({ error: 'Unknown operation.', operation });
    return found;
  });
  app.get(CONTROL_API_HEALTH_ROUTE, () => buildHealth(deps.probes));
  app.get(CONTROL_API_ACTOR_ROUTE, () => localControlActor());
  app.get(CONTROL_API_UTCP_ROUTE, (request) =>
    // The host was already checked to be a loopback address by the control hook
    buildUtcpManual(`http://${request.headers.host ?? 'localhost'}`, all())
  );
}
