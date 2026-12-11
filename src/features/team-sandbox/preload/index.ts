import { ipcRenderer } from 'electron';

import { TEAM_SANDBOX_CHANNELS, type TeamSandboxApi } from '../contracts';

export function createTeamSandboxBridge(): TeamSandboxApi {
  return {
    get: (teamName) => ipcRenderer.invoke(TEAM_SANDBOX_CHANNELS.get, teamName),
    set: (teamName, mode) => ipcRenderer.invoke(TEAM_SANDBOX_CHANNELS.set, teamName, mode),
  };
}
