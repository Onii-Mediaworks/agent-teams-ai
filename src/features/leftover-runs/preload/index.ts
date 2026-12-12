import {
  LEFTOVER_RUNS_LIST_CHANNEL,
  LEFTOVER_RUNS_STOP_CHANNEL,
  type LeftoverRunsApi,
} from '@features/leftover-runs/contracts';
import { ipcRenderer } from 'electron';

export function createLeftoverRunsBridge(): LeftoverRunsApi {
  return {
    getLeftoverRuns: () => ipcRenderer.invoke(LEFTOVER_RUNS_LIST_CHANNEL),
    stopLeftoverRun: (teamName) => ipcRenderer.invoke(LEFTOVER_RUNS_STOP_CHANNEL, teamName),
  };
}
