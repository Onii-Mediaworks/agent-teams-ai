import { TEAM_SETUP_DRAFT_CHANNEL, type TeamSetupApi } from '@features/team-setup/contracts';
import { ipcRenderer } from 'electron';

export function createTeamSetupBridge(): TeamSetupApi {
  return {
    draftTeamWithModel: (request) => ipcRenderer.invoke(TEAM_SETUP_DRAFT_CHANNEL, request),
  };
}
