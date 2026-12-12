import { randomUUID } from 'node:crypto';
import os from 'node:os';

import { ScheduledTaskExecutor } from '@main/services/schedule/ScheduledTaskExecutor';

import { TEAM_SETUP_DRAFT_CHANNEL, type TeamDraftRequest } from '../contracts';

import { TeamDraftService } from './TeamDraftService';

import type { IpcMain } from 'electron';

export { TeamDraftService } from './TeamDraftService';

export function registerTeamSetupIpc(ipcMain: Pick<IpcMain, 'handle' | 'removeHandler'>): void {
  const executor = new ScheduledTaskExecutor();
  const service = new TeamDraftService({
    async runModel(prompt, request) {
      // One turn, no tools, never skips permissions (SEC-5): a tool attempt just fails.
      const result = await executor.execute({
        runId: `team-setup-${randomUUID()}`,
        maxTurns: 1,
        config: {
          cwd: os.tmpdir(),
          prompt,
          providerId: request.providerId,
          model: request.model,
          skipPermissions: false,
        },
      });
      if (result.exitCode !== 0) {
        throw new Error(result.stderr.trim().slice(0, 300) || 'The model source did not answer.');
      }
      return result.summary;
    },
  });
  ipcMain.removeHandler(TEAM_SETUP_DRAFT_CHANNEL);
  ipcMain.handle(TEAM_SETUP_DRAFT_CHANNEL, (_event, request: unknown) =>
    service.draft(request as TeamDraftRequest)
  );
}
