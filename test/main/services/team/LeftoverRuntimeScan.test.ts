import {
  findLeftoverRuntimes,
  isProcessAliveBySignalZero,
  scanTeamAtStartup,
} from '@main/services/team/LeftoverRuntimeScan';
import { describe, expect, it, vi } from 'vitest';

describe('findLeftoverRuntimes', () => {
  const alive = new Set([101, 102]);
  const recorded: Record<string, number[]> = {
    a: [101, 999],
    b: [102],
    c: [101, 101, -4, 0],
    d: [],
  };
  const ports = (active: string[]) => ({
    readRecordedPids: (team: string) => recorded[team] ?? [],
    hasActiveRun: (team: string) => active.includes(team),
    isProcessAlive: (pid: number) => alive.has(pid),
  });

  it('reports only recorded pids that are still alive', () => {
    expect(findLeftoverRuntimes(['a', 'd'], ports([]))).toEqual([{ teamName: 'a', pids: [101] }]);
  });

  it('skips teams that have an active run in this app', () => {
    expect(findLeftoverRuntimes(['a', 'b'], ports(['a']))).toEqual([
      { teamName: 'b', pids: [102] },
    ]);
  });

  it('dedupes and ignores invalid pids', () => {
    expect(findLeftoverRuntimes(['c'], ports([]))).toEqual([{ teamName: 'c', pids: [101] }]);
  });

  it('never reports this process', () => {
    expect(
      findLeftoverRuntimes(['a'], {
        readRecordedPids: () => [process.pid],
        hasActiveRun: () => false,
        isProcessAlive: () => true,
      })
    ).toEqual([]);
  });

  it('checks existence without signalling', () => {
    expect(isProcessAliveBySignalZero(process.pid)).toBe(true);
    expect(isProcessAliveBySignalZero(2 ** 22 + 12345)).toBe(false);
  });
});

describe('scanTeamAtStartup', () => {
  it('skips teams this profile does not manage, without running the watchdog', async () => {
    const watchdog = vi.fn(async () => undefined);
    const warn = vi.fn();
    await scanTeamAtStartup(
      {
        isTeamManagedByThisProfile: async () => false,
        isTeamAlive: () => false,
        scanOpenCodePromptDeliveryWatchdog: watchdog,
      },
      'other-team',
      warn
    );
    expect(watchdog).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('always runs the watchdog for a managed team and does not warn without leftovers', async () => {
    const watchdog = vi.fn(async () => undefined);
    const warn = vi.fn();
    await scanTeamAtStartup(
      {
        isTeamManagedByThisProfile: async () => true,
        isTeamAlive: () => false,
        scanOpenCodePromptDeliveryWatchdog: watchdog,
      },
      'no-such-team-for-scan-test',
      warn
    );
    expect(watchdog).toHaveBeenCalledWith('no-such-team-for-scan-test');
    expect(warn).not.toHaveBeenCalled();
  });
});
