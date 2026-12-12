import { commandArgEquals } from '@main/services/team/TeamRuntimeLivenessResolver';

import {
  MAX_RUN_LIMIT_MINUTES,
  MIN_RUN_LIMIT_MINUTES,
  type TeamControlsActionResult,
  type TeamControlsStatus,
} from '../contracts';

export interface TeamControlsPorts {
  isTeamAlive(teamName: string): boolean;
  isManagedByThisProfile(teamName: string): Promise<boolean>;
  readRecordedPids(teamName: string): readonly number[];
  isProcessAlive(pid: number): boolean;
  readCommand(pid: number): Promise<string | null>;
  signal(pid: number, signal: 'SIGSTOP' | 'SIGCONT'): void;
  stopTeam(teamName: string): Promise<void>;
  getLimit(teamName: string): number | null;
  saveLimit(teamName: string, minutes: number | null): boolean;
  now(): number;
  pauseSupported: boolean;
  log(message: string): void;
}

interface RunClock {
  countedMs: number;
  lastTick: number;
}

/**
 * Pause, resume, stop and run-time limits for one team at a time. Everything here is enforced
 * by the app, outside the agents. Signals only ever go to processes whose own command line names
 * the team, so a reused pid is never touched, and anything unverifiable is left alone.
 */
export class TeamControlsService {
  private readonly paused = new Map<string, number[]>();
  private readonly clocks = new Map<string, RunClock>();

  constructor(private readonly ports: TeamControlsPorts) {}

  status(teamName: string): TeamControlsStatus {
    const clock = this.clocks.get(teamName);
    return {
      running: this.ports.isTeamAlive(teamName),
      paused: this.paused.has(teamName),
      maxRunMinutes: this.ports.getLimit(teamName),
      runMinutes: clock ? Math.floor(clock.countedMs / 60_000) : 0,
      pauseSupported: this.ports.pauseSupported,
    };
  }

  async pause(teamName: string): Promise<TeamControlsActionResult> {
    if (!this.ports.pauseSupported) return fail('Pausing is not supported on this system.');
    if (this.paused.has(teamName)) return { ok: true };
    if (!this.ports.isTeamAlive(teamName)) return fail('The team is not running.');
    const pids = await this.verifiedPids(teamName);
    if (pids.length === 0)
      return fail('The team’s processes could not be confirmed, so it was not paused.');
    const done: number[] = [];
    for (const pid of pids) {
      try {
        this.ports.signal(pid, 'SIGSTOP');
        done.push(pid);
      } catch {
        // gone already
      }
    }
    if (done.length === 0) return fail('The team could not be paused.');
    this.paused.set(teamName, done);
    this.ports.log(`Paused team ${teamName} (${done.length} processes)`);
    return { ok: true };
  }

  async resume(teamName: string): Promise<TeamControlsActionResult> {
    const pids = this.paused.get(teamName);
    if (!pids) return { ok: true };
    // Only processes still alive and still this team's; a pid may have been reused meanwhile.
    for (const pid of pids) {
      if (!this.ports.isProcessAlive(pid)) continue;
      const command = await this.ports.readCommand(pid);
      if (!command || !commandArgEquals(command, '--team-name', teamName)) continue;
      try {
        this.ports.signal(pid, 'SIGCONT');
      } catch {
        // gone already
      }
    }
    this.paused.delete(teamName);
    this.ports.log(`Resumed team ${teamName}`);
    return { ok: true };
  }

  async stop(teamName: string): Promise<TeamControlsActionResult> {
    // A paused process cannot act on a stop request, so it is resumed first.
    await this.resume(teamName);
    try {
      await this.ports.stopTeam(teamName);
      this.clocks.delete(teamName);
      return { ok: true };
    } catch (error) {
      return fail(error instanceof Error ? error.message : 'The team could not be stopped.');
    }
  }

  setLimit(teamName: string, minutes: number | null): TeamControlsActionResult {
    if (
      minutes !== null &&
      (!Number.isInteger(minutes) ||
        minutes < MIN_RUN_LIMIT_MINUTES ||
        minutes > MAX_RUN_LIMIT_MINUTES)
    ) {
      return fail(`Choose between ${MIN_RUN_LIMIT_MINUTES} and ${MAX_RUN_LIMIT_MINUTES} minutes.`);
    }
    return this.ports.saveLimit(teamName, minutes)
      ? { ok: true }
      : fail('The limit could not be saved.');
  }

  /** Called on a timer. Counts running time (not paused time) and stops teams past their limit. */
  async tick(teamNames: readonly string[]): Promise<void> {
    const now = this.ports.now();
    const live = new Set(teamNames.filter((name) => this.ports.isTeamAlive(name)));
    for (const name of [...this.clocks.keys()]) {
      if (!live.has(name)) {
        this.clocks.delete(name);
        this.paused.delete(name);
      }
    }
    for (const name of live) {
      const clock = this.clocks.get(name) ?? { countedMs: 0, lastTick: now };
      if (!this.paused.has(name)) clock.countedMs += Math.max(0, now - clock.lastTick);
      clock.lastTick = now;
      this.clocks.set(name, clock);
      const limit = this.ports.getLimit(name);
      if (limit !== null && clock.countedMs >= limit * 60_000) {
        this.ports.log(`Team ${name} reached its ${limit} minute limit; stopping it`);
        await this.stop(name);
      }
    }
  }

  private async verifiedPids(teamName: string): Promise<number[]> {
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

function fail(error: string): TeamControlsActionResult {
  return { ok: false, error };
}
