import { TEAM_SANDBOX_CHANNELS } from '@features/team-sandbox/contracts';
import { teamSandboxControl } from '@features/team-sandbox/main';
import { ipcMain } from 'electron';

export function setUpTeamSandbox(isRunning: (teamName: string) => boolean): void {
  const control = teamSandboxControl(isRunning);
  ipcMain.handle(TEAM_SANDBOX_CHANNELS.get, (_event, teamName) => control.get(teamName));
  ipcMain.handle(TEAM_SANDBOX_CHANNELS.set, (_event, teamName, mode) =>
    control.set(teamName, mode)
  );
}
