import {
  TEAM_LIFECYCLE_LIST_ARCHIVED_CHANNEL,
  TEAM_LIFECYCLE_SET_ARCHIVED_CHANNEL,
} from '../contracts';

import { ArchivedTeamsStore } from './ArchivedTeamsStore';
import { TeamArchiveService } from './TeamArchiveService';

import type { IpcMain } from 'electron';

export { ArchivedTeamsStore } from './ArchivedTeamsStore';
export { TeamArchiveService } from './TeamArchiveService';

export function registerTeamLifecycleIpc(
  ipcMain: Pick<IpcMain, 'handle' | 'removeHandler'>,
  wiring: {
    store: ArchivedTeamsStore;
    isTeamAlive(teamName: string): boolean;
    teamExists(teamName: string): Promise<boolean>;
  }
): void {
  const service = new TeamArchiveService({
    list: () => wiring.store.list(),
    save: (team, archived) => wiring.store.set(team, archived),
    isTeamAlive: wiring.isTeamAlive,
    teamExists: wiring.teamExists,
  });
  ipcMain.removeHandler(TEAM_LIFECYCLE_LIST_ARCHIVED_CHANNEL);
  ipcMain.removeHandler(TEAM_LIFECYCLE_SET_ARCHIVED_CHANNEL);
  ipcMain.handle(TEAM_LIFECYCLE_LIST_ARCHIVED_CHANNEL, () => service.list());
  ipcMain.handle(TEAM_LIFECYCLE_SET_ARCHIVED_CHANNEL, (_e, team: unknown, archived: unknown) => {
    if (typeof team !== 'string' || !team.trim() || typeof archived !== 'boolean') {
      throw new Error('teamName and archived are required');
    }
    return service.setArchived(team.trim(), archived);
  });
}
