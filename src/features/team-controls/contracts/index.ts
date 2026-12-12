// Channels carry no `team:` prefix on purpose: the browser client cannot reach them.
export const TEAM_CONTROLS_STATUS_CHANNEL = 'teamControls:status';
export const TEAM_CONTROLS_PAUSE_CHANNEL = 'teamControls:pause';
export const TEAM_CONTROLS_RESUME_CHANNEL = 'teamControls:resume';
export const TEAM_CONTROLS_STOP_CHANNEL = 'teamControls:stop';
export const TEAM_CONTROLS_SET_LIMIT_CHANNEL = 'teamControls:setLimit';

export const MIN_RUN_LIMIT_MINUTES = 5;
export const MAX_RUN_LIMIT_MINUTES = 1440;

export interface TeamControlsStatus {
  running: boolean;
  paused: boolean;
  /** Auto-stop after this many minutes of running (paused time not counted); null = no limit. */
  maxRunMinutes: number | null;
  /** Minutes this run has counted toward the limit. */
  runMinutes: number;
  /** Pause needs a system that can suspend processes (not Windows). */
  pauseSupported: boolean;
}

export type TeamControlsActionResult = { ok: true } | { ok: false; error: string };

export interface TeamControlsApi {
  /** Desktop only; absent in the browser client. */
  getTeamControls?: (teamName: string) => Promise<TeamControlsStatus>;
  pauseTeam?: (teamName: string) => Promise<TeamControlsActionResult>;
  resumeTeam?: (teamName: string) => Promise<TeamControlsActionResult>;
  stopTeamRun?: (teamName: string) => Promise<TeamControlsActionResult>;
  setTeamRunLimit?: (
    teamName: string,
    maxRunMinutes: number | null
  ) => Promise<TeamControlsActionResult>;
}
