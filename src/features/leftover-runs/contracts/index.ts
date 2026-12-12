// Desktop only: no "team:" prefix, so the web UI cannot reach these channels.
export const LEFTOVER_RUNS_LIST_CHANNEL = 'leftoverRuns:list';
export const LEFTOVER_RUNS_STOP_CHANNEL = 'leftoverRuns:stop';

/** A team that has no live run in this app but still has processes from an earlier one. */
export interface LeftoverRun {
  teamName: string;
  pids: number[];
}

export interface StopLeftoverRunResult {
  stopped: number[];
}

export interface LeftoverRunsApi {
  getLeftoverRuns: () => Promise<LeftoverRun[]>;
  stopLeftoverRun: (teamName: string) => Promise<StopLeftoverRunResult>;
}
