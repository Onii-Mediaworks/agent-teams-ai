import { type PipelinePorts, runPipelineAction } from '../../core/application/runPipelineAction';
import { ACTIONS } from '../../core/domain/actions';
import { githubConnector } from '../infrastructure/githubConnector';
import { pipelineFiles, type SecretBox } from '../infrastructure/pipelineFiles';

import type { PipelineRequest, PipelineResponse } from '../../contracts';

export interface DevPipelineOptions {
  directory: string;
  secrets: SecretBox;
  approve: PipelinePorts['approve'];
}

export function createDevPipeline({ directory, secrets, approve }: DevPipelineOptions) {
  const files = pipelineFiles(directory, secrets);
  const ports: PipelinePorts = {
    settings: files.settings,
    credential: files.credential,
    record: files.record,
    connectors: { github: githubConnector() },
    approve,
  };

  return {
    files,
    run(teamName: string, request: PipelineRequest): Promise<PipelineResponse> {
      return runPipelineAction(ports, teamName, request);
    },
    /** What a team has been given, so its agents know what they can ask for. */
    async accessFor(teamName: string) {
      const { connections, grants } = await files.settings();
      return {
        connections: grants
          .filter((grant) => grant.teamName === teamName)
          .flatMap((grant) => {
            const connection = connections.find((item) => item.id === grant.connectionId);
            return connection
              ? [
                  {
                    connection: connection.id,
                    name: connection.name,
                    kind: connection.kind,
                    repositories: grant.repositories,
                    access: grant.access,
                  },
                ]
              : [];
          }),
        actions: Object.entries(ACTIONS).map(([action, spec]) => ({
          action,
          description: spec.description,
          needs: spec.risk,
          params: Object.entries(spec.params).map(([name, rule]) =>
            'required' in rule && rule.required ? name : `${name}?`
          ),
        })),
      };
    },
  };
}

export type DevPipeline = ReturnType<typeof createDevPipeline>;
