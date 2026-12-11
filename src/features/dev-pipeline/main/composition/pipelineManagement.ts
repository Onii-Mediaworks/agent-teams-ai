import { apiUrlProblem } from '../../core/domain/settings';
import {
  newConnectionId,
  withConnection,
  withGrant,
  withoutConnection,
  withoutGrant,
} from '../../core/domain/settingsChanges';

import type {
  PipelineConnectionUpdate,
  PipelineGrant,
  PipelineManagementView,
} from '../../contracts';
import type { DevPipeline } from './devPipeline';

const HISTORY_SHOWN = 100;

/** What the person at the desktop can do. Agents have no way to reach this. */
export function pipelineManagement(pipeline: DevPipeline, sandboxOn: () => boolean) {
  const { files } = pipeline;

  async function get(): Promise<PipelineManagementView> {
    const [{ connections, grants }, { connectors, problems }, history, saved] = await Promise.all([
      files.settings(),
      pipeline.installed(),
      files.history(HISTORY_SHOWN),
      files.credentialIds(),
    ]);
    return {
      connectors: [...connectors.values()].map(({ kind, label, defaultApiUrl }) => ({
        kind,
        label,
        defaultApiUrl,
      })),
      connectorProblems: problems,
      connections: connections.map((item) => ({ ...item, hasCredential: saved.includes(item.id) })),
      grants,
      history,
      sandboxOn: sandboxOn(),
    };
  }

  return {
    get,
    async saveConnection(update: PipelineConnectionUpdate): Promise<PipelineManagementView> {
      const name = update.name.trim();
      const apiUrl = update.apiUrl.trim();
      const credential = update.credential.trim();
      if (!name) throw new Error('Give the connection a name.');
      const problem = apiUrlProblem(apiUrl);
      if (problem) throw new Error(problem);

      const { connections } = await files.settings();
      const existing = connections.find((item) => item.id === update.id);
      const id = existing?.id ?? newConnectionId(name, connections);
      // A saved credential belongs to the address it was entered for.
      if (existing && existing.apiUrl !== apiUrl && !credential) await files.saveCredential(id, '');
      if (credential) await files.saveCredential(id, credential);
      await files.updateSettings((settings) =>
        withConnection(settings, { id, name, kind: update.kind, apiUrl })
      );
      return get();
    },
    async removeConnection(id: string): Promise<PipelineManagementView> {
      await files.updateSettings((settings) => withoutConnection(settings, id));
      await files.saveCredential(id, '');
      return get();
    },
    async saveGrant(grant: PipelineGrant): Promise<PipelineManagementView> {
      await files.updateSettings((settings) => withGrant(settings, grant));
      return get();
    },
    async removeGrant(teamName: string, connectionId: string): Promise<PipelineManagementView> {
      await files.updateSettings((settings) => withoutGrant(settings, teamName, connectionId));
      return get();
    },
  };
}
