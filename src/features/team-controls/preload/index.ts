import {
  TEAM_CONTROLS_PAUSE_CHANNEL,
  TEAM_CONTROLS_RESUME_CHANNEL,
  TEAM_CONTROLS_SET_LIMIT_CHANNEL,
  TEAM_CONTROLS_STATUS_CHANNEL,
  TEAM_CONTROLS_STOP_CHANNEL,
  type TeamControlsApi,
} from '@features/team-controls/contracts';
import { ipcRenderer } from 'electron';

export function createTeamControlsBridge(): TeamControlsApi {
  return {
    getTeamControls: (team) => ipcRenderer.invoke(TEAM_CONTROLS_STATUS_CHANNEL, team),
    pauseTeam: (team) => ipcRenderer.invoke(TEAM_CONTROLS_PAUSE_CHANNEL, team),
    resumeTeam: (team) => ipcRenderer.invoke(TEAM_CONTROLS_RESUME_CHANNEL, team),
    stopTeamRun: (team) => ipcRenderer.invoke(TEAM_CONTROLS_STOP_CHANNEL, team),
    setTeamRunLimit: (team, minutes) =>
      ipcRenderer.invoke(TEAM_CONTROLS_SET_LIMIT_CHANNEL, team, minutes),
  };
}
