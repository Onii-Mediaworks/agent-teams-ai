import { readProcessCommand } from '@features/leftover-runs/main';

import {
  TEAM_CONTROLS_PAUSE_CHANNEL,
  TEAM_CONTROLS_RESUME_CHANNEL,
  TEAM_CONTROLS_SET_LIMIT_CHANNEL,
  TEAM_CONTROLS_STATUS_CHANNEL,
  TEAM_CONTROLS_STOP_CHANNEL,
} from '../contracts';

import { type TeamControlsPorts, TeamControlsService } from './TeamControlsService';
import { TeamControlsStore } from './TeamControlsStore';

import type { IpcMain } from 'electron';

export { TeamControlsService } from './TeamControlsService';
export { TeamControlsStore } from './TeamControlsStore';

const TICK_MS = 30_000;

export type TeamControlsWiring = Omit<
  TeamControlsPorts,
  'readCommand' | 'signal' | 'getLimit' | 'saveLimit' | 'now' | 'pauseSupported' | 'log'
> & {
  store: TeamControlsStore;
  listTeamNames(): Promise<string[]>;
  log(message: string): void;
};

function teamArg(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('teamName is required');
  return value.trim();
}

export function registerTeamControlsIpc(
  ipcMain: Pick<IpcMain, 'handle' | 'removeHandler'>,
  wiring: TeamControlsWiring
): () => void {
  const service = new TeamControlsService({
    ...wiring,
    readCommand: readProcessCommand,
    signal: (pid, signal) => process.kill(pid, signal),
    getLimit: (team) => wiring.store.getLimit(team),
    saveLimit: (team, minutes) => wiring.store.setLimit(team, minutes),
    now: () => Date.now(),
    pauseSupported: process.platform !== 'win32',
  });
  const channels = [
    TEAM_CONTROLS_STATUS_CHANNEL,
    TEAM_CONTROLS_PAUSE_CHANNEL,
    TEAM_CONTROLS_RESUME_CHANNEL,
    TEAM_CONTROLS_STOP_CHANNEL,
    TEAM_CONTROLS_SET_LIMIT_CHANNEL,
  ];
  for (const channel of channels) ipcMain.removeHandler(channel);
  ipcMain.handle(TEAM_CONTROLS_STATUS_CHANNEL, (_e, team: unknown) =>
    service.status(teamArg(team))
  );
  ipcMain.handle(TEAM_CONTROLS_PAUSE_CHANNEL, (_e, team: unknown) => service.pause(teamArg(team)));
  ipcMain.handle(TEAM_CONTROLS_RESUME_CHANNEL, (_e, team: unknown) =>
    service.resume(teamArg(team))
  );
  ipcMain.handle(TEAM_CONTROLS_STOP_CHANNEL, (_e, team: unknown) => service.stop(teamArg(team)));
  ipcMain.handle(TEAM_CONTROLS_SET_LIMIT_CHANNEL, (_e, team: unknown, minutes: unknown) =>
    service.setLimit(teamArg(team), minutes === null ? null : (minutes as number))
  );
  const timer = setInterval(() => {
    void wiring
      .listTeamNames()
      .then((names) => service.tick(names))
      .catch((error: unknown) => wiring.log(`Team limit check failed: ${String(error)}`));
  }, TICK_MS);
  timer.unref();
  return () => clearInterval(timer);
}
