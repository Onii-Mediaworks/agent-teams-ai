// No `team:` prefix on purpose: the browser client cannot reach these channels.
export const TEAM_LIFECYCLE_LIST_ARCHIVED_CHANNEL = 'teamLifecycle:listArchived';
export const TEAM_LIFECYCLE_SET_ARCHIVED_CHANNEL = 'teamLifecycle:setArchived';

export type SetArchivedResult = { ok: true } | { ok: false; error: string };

export interface TeamLifecycleApi {
  /** Desktop only; absent in the browser client. */
  getArchivedTeams?: () => Promise<string[]>;
  setTeamArchived?: (teamName: string, archived: boolean) => Promise<SetArchivedResult>;
}
