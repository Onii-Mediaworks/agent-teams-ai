import type { FastMCP } from 'fastmcp';
import { z } from 'zod';

import { getController } from '../controller';
import { jsonTextContent } from '../utils/format';
import { assertConfiguredTeam } from '../utils/teamConfig';

const toolContextSchema = {
  teamName: z.string().min(1),
  claudeDir: z.string().min(1).optional(),
};

export function registerPipelineTools(server: Pick<FastMCP, 'addTool'>) {
  server.addTool({
    name: 'pipeline_access',
    description:
      'List the source hosts and CI systems your team has been given, the repositories you may use, and the available actions with their parameters.',
    parameters: z.object({
      ...toolContextSchema,
    }),
    execute: async ({ teamName, claudeDir }) => {
      assertConfiguredTeam(teamName, claudeDir);
      return jsonTextContent(await getController(teamName, claudeDir).pipeline.getAccess());
    },
  });

  server.addTool({
    name: 'pipeline_run',
    description:
      'Do one action on a connected source host or CI system, such as opening a pull request or reading a build log. Call pipeline_access first. Some actions wait for a person to approve them. You never need a token.',
    parameters: z.object({
      ...toolContextSchema,
      connection: z.string().min(1),
      action: z.string().min(1),
      repository: z.string().min(1),
      params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
    }),
    execute: async ({ teamName, claudeDir, connection, action, repository, params }) => {
      assertConfiguredTeam(teamName, claudeDir);
      return jsonTextContent(
        await getController(teamName, claudeDir).pipeline.runAction({
          connection,
          action,
          repository,
          ...(params ? { params } : {}),
        })
      );
    },
  });
}
