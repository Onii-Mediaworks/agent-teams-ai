import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';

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
      const cwd = await mkdtemp(join(os.tmpdir(), 'team-setup-'));
      try {
        const result = await executor.execute({
          recommendation: true,
          runId: `team-setup-${randomUUID()}`,
          maxTurns: 1,
          config: {
            cwd,
            prompt,
            providerId: request.providerId,
            model: request.model,
            skipPermissions: false,
          },
        });
        if (result.exitCode !== 0) {
          throw new Error('The selected model did not answer. Check the provider connection.');
        }
        return result.summary;
      } catch {
        throw new Error(
          'The planner could not finish. Check the selected provider and model, then retry.'
        );
      } finally {
        await rm(cwd, { recursive: true, force: true });
      }
    },
  });
  ipcMain.removeHandler(TEAM_SETUP_DRAFT_CHANNEL);
  ipcMain.handle(TEAM_SETUP_DRAFT_CHANNEL, (_event, request: unknown) =>
    service.draft(request as TeamDraftRequest)
  );
}
