import { commandArgEquals } from '@main/services/team/TeamRuntimeLivenessResolver';

import type { LeftoverRun, StopLeftoverRunResult } from '../contracts';

export interface LeftoverRunsPorts {
  listTeamNames(): Promise<string[]>;
  /** Teams this app profile owns. Others share the same folder and are never touched. */
  isManagedByThisProfile(teamName: string): Promise<boolean>;
  hasActiveRun(teamName: string): boolean;
  readRecordedPids(teamName: string): readonly number[];
  isProcessAlive(pid: number): boolean;
  /** The command line of a process, or null when it cannot be read. */
  readCommand(pid: number): Promise<string | null>;
  terminate(pid: number): void;
}

/**
 * Finds runtime processes that an earlier app run left behind, and stops them on request.
 * A recorded pid can have been reused by an unrelated process, so a pid is only ever
 * reported or stopped when its own command line names this team. Anything that cannot
 * be verified is left alone.
 */
export class LeftoverRunsService {
  constructor(private readonly ports: LeftoverRunsPorts) {}

  async list(): Promise<LeftoverRun[]> {
    const runs: LeftoverRun[] = [];
    for (const teamName of await this.ports.listTeamNames()) {
      const pids = await this.verifiedPids(teamName);
      if (pids.length > 0) runs.push({ teamName, pids });
    }
    return runs;
  }

  async stop(teamName: string): Promise<StopLeftoverRunResult> {
    const stopped: number[] = [];
    // Verified again now: the list the user saw may be minutes old.
    for (const pid of await this.verifiedPids(teamName)) {
      try {
        this.ports.terminate(pid);
        stopped.push(pid);
      } catch {
        // already gone, or not ours to signal
      }
    }
    return { stopped };
  }

  private async verifiedPids(teamName: string): Promise<number[]> {
    if (this.ports.hasActiveRun(teamName)) return [];
    if (!(await this.ports.isManagedByThisProfile(teamName))) return [];
    const candidates = [...new Set(this.ports.readRecordedPids(teamName))].filter(
      (pid) => Number.isInteger(pid) && pid > 0 && pid !== process.pid
    );
    const verified: number[] = [];
    for (const pid of candidates) {
      if (!this.ports.isProcessAlive(pid)) continue;
      const command = await this.ports.readCommand(pid);
      if (command && commandArgEquals(command, '--team-name', teamName)) verified.push(pid);
    }
    return verified;
  }
}
