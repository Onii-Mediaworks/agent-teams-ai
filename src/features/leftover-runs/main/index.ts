import {
  LEFTOVER_RUNS_LIST_CHANNEL,
  LEFTOVER_RUNS_STOP_CHANNEL,
} from '@features/leftover-runs/contracts';
import { killProcessByPid } from '@main/utils/processKill';

import { type LeftoverRunsPorts, LeftoverRunsService } from './LeftoverRunsService';
import { readProcessCommand } from './readProcessCommand';

import type { IpcMain } from 'electron';

export type { LeftoverRunsPorts } from './LeftoverRunsService';
export { LeftoverRunsService } from './LeftoverRunsService';
export { readProcessCommand } from './readProcessCommand';

export function registerLeftoverRunsIpc(
  ipcMain: Pick<IpcMain, 'handle' | 'removeHandler'>,
  ports: Omit<LeftoverRunsPorts, 'readCommand' | 'terminate'>
): void {
  const service = new LeftoverRunsService({
    ...ports,
    readCommand: readProcessCommand,
    terminate: killProcessByPid,
  });
  ipcMain.removeHandler(LEFTOVER_RUNS_LIST_CHANNEL);
  ipcMain.removeHandler(LEFTOVER_RUNS_STOP_CHANNEL);
  ipcMain.handle(LEFTOVER_RUNS_LIST_CHANNEL, () => service.list());
  ipcMain.handle(LEFTOVER_RUNS_STOP_CHANNEL, (_event, teamName: unknown) => {
    if (typeof teamName !== 'string' || !teamName.trim()) {
      throw new Error('teamName is required');
    }
    return service.stop(teamName.trim());
  });
}
