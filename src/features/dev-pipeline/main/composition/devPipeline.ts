import { join } from 'node:path';

import { type PipelinePorts, runPipelineAction } from '../../core/application/runPipelineAction';
import { githubConnector } from '../infrastructure/githubConnector';
import { installedConnectors } from '../infrastructure/manifestConnector';
import { pipelineFiles, type SecretBox } from '../infrastructure/pipelineFiles';

import type { PipelineRequest, PipelineResponse } from '../../contracts';
import type { Connector } from '../../core/domain/connector';

export interface DevPipelineOptions {
  directory: string;
  secrets: SecretBox;
  approve: PipelinePorts['approve'];
  /** Connectors added by code, besides the ones that come with the app. */
  connectors?: readonly Connector[];
}

export function createDevPipeline(options: DevPipelineOptions) {
  const { directory, secrets, approve } = options;
  const files = pipelineFiles(directory, secrets);
  const builtIn = [githubConnector(), ...(options.connectors ?? [])];
  // Read each time, so adding a connector file needs no restart.
  const installed = () => installedConnectors(join(directory, 'connectors'), builtIn);
  const ports: PipelinePorts = {
    settings: files.settings,
    credential: files.credential,
    record: files.record,
    connectors: async () => (await installed()).connectors,
    approve,
  };

  return {
    files,
    installed,
    run(teamName: string, request: PipelineRequest): Promise<PipelineResponse> {
      return runPipelineAction(ports, teamName, request);
    },
    /** What a team has been given, so its agents know what they can ask for. */
    async accessFor(teamName: string) {
      const { connections, grants } = await files.settings();
      const { connectors } = await installed();
      return {
        connections: grants
          .filter((grant) => grant.teamName === teamName)
          .flatMap((grant) => {
            const connection = connections.find((item) => item.id === grant.connectionId);
            const connector = connection && connectors.get(connection.kind);
            if (!connection || !connector) return [];
            return [
              {
                connection: connection.id,
                name: connection.name,
                kind: connection.kind,
                repositories: grant.repositories,
                access: grant.access,
                actions: Object.entries(connector.actions).map(([action, spec]) => ({
                  action,
                  description: spec.description,
                  needs: spec.risk,
                  params: Object.entries(spec.params).map(([name, rule]) =>
                    rule.required ? name : `${name}?`
                  ),
                })),
              },
            ];
          }),
      };
    },
  };
}

export type DevPipeline = ReturnType<typeof createDevPipeline>;
