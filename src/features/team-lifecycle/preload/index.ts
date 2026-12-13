import {
  TEAM_LIFECYCLE_LIST_ARCHIVED_CHANNEL,
  TEAM_LIFECYCLE_SET_ARCHIVED_CHANNEL,
  type TeamLifecycleApi,
} from '@features/team-lifecycle/contracts';
import { ipcRenderer } from 'electron';

export function createTeamLifecycleBridge(): TeamLifecycleApi {
  return {
    getArchivedTeams: () => ipcRenderer.invoke(TEAM_LIFECYCLE_LIST_ARCHIVED_CHANNEL),
    setTeamArchived: (team, archived) =>
      ipcRenderer.invoke(TEAM_LIFECYCLE_SET_ARCHIVED_CHANNEL, team, archived),
  };
}
