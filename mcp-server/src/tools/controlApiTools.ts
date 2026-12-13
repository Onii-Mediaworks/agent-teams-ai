import type { FastMCP } from 'fastmcp';
import { z } from 'zod';

import { getController } from '../controller';
import { jsonTextContent } from '../utils/format';

/** Read-only discovery of the control API: no model call, no runtime start, no change. */
export function registerControlApiTools(server: Pick<FastMCP, 'addTool'>) {
  server.addTool({
    name: 'app_capabilities',
    description:
      'List the operations this build serves and the surfaces each is on. Read-only: no model call, no runtime start, no change.',
    parameters: z.object({}).strict(),
    execute: async () =>
      jsonTextContent(await getController('agent-teams-control').runtime.getCapabilities()),
  });
  server.addTool({
    name: 'app_schema_get',
    description:
      'Return one operation’s input schema, required authority and side effects. Read-only.',
    parameters: z.object({ operation: z.string().trim().min(1).max(120) }).strict(),
    execute: async ({ operation }) =>
      jsonTextContent(
        await getController('agent-teams-control').runtime.getOperationSchema({ operation })
      ),
  });
  server.addTool({
    name: 'app_health_get',
    description:
      'Report the health of the control API, MCP, persistence, event delivery and runtime, with a reason for anything degraded or not monitored. Read-only.',
    parameters: z.object({}).strict(),
    execute: async () =>
      jsonTextContent(await getController('agent-teams-control').runtime.getHealth()),
  });
  server.addTool({
    name: 'app_actor_get',
    description:
      'Identify the caller and the permissions it has on this surface. Approvals and credentials are never available here. Read-only.',
    parameters: z.object({}).strict(),
    execute: async () =>
      jsonTextContent(await getController('agent-teams-control').runtime.getActor()),
  });
}
