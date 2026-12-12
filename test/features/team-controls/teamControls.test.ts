import {
  type TeamControlsPorts,
  TeamControlsService,
} from '@features/team-controls/main/TeamControlsService';
import { describe, expect, it, vi } from 'vitest';

function make(overrides: Partial<TeamControlsPorts> = {}) {
  let clock = 0;
  let limit: number | null = null;
  const signals: [number, string][] = [];
  const ports: TeamControlsPorts = {
    isTeamAlive: () => true,
    isManagedByThisProfile: async () => true,
    readRecordedPids: () => [10, 11],
    isProcessAlive: () => true,
    readCommand: async (pid) =>
      pid === 11 ? 'node other --team-name unrelated' : 'claude --team-name alpha',
    signal: (pid, signal) => void signals.push([pid, signal]),
    stopTeam: vi.fn(async () => undefined),
    getLimit: () => limit,
    saveLimit: (_t, m) => ((limit = m), true),
    now: () => clock,
    pauseSupported: true,
    log: vi.fn(),
    ...overrides,
  };
  return {
    service: new TeamControlsService(ports),
    ports,
    signals,
    advance: (ms: number) => (clock += ms),
  };
}

describe('TeamControlsService', () => {
  it('pauses only processes whose command names the team', async () => {
    const { service, signals } = make();
    expect(await service.pause('alpha')).toEqual({ ok: true });
    expect(signals).toEqual([[10, 'SIGSTOP']]);
    expect(service.status('alpha').paused).toBe(true);
  });

  it('refuses to pause when nothing can be confirmed', async () => {
    const { service, signals } = make({ readCommand: async () => null });
    expect((await service.pause('alpha')).ok).toBe(false);
    expect(signals).toEqual([]);
  });

  it('refuses when the team belongs to another profile or is not running', async () => {
    expect(
      (await make({ isManagedByThisProfile: async () => false }).service.pause('alpha')).ok
    ).toBe(false);
    expect((await make({ isTeamAlive: () => false }).service.pause('alpha')).ok).toBe(false);
  });

  it('does not pause where unsupported', async () => {
    const { service, signals } = make({ pauseSupported: false });
    expect((await service.pause('alpha')).ok).toBe(false);
    expect(signals).toEqual([]);
  });

  it('resumes only still-verified processes', async () => {
    const { service, signals } = make();
    await service.pause('alpha');
    signals.length = 0;
    await service.resume('alpha');
    expect(signals).toEqual([[10, 'SIGCONT']]);
    expect(service.status('alpha').paused).toBe(false);
  });

  it('resumes a paused team before stopping it', async () => {
    const { service, signals, ports } = make();
    await service.pause('alpha');
    await service.stop('alpha');
    expect(signals.at(-1)).toEqual([10, 'SIGCONT']);
    expect(ports.stopTeam).toHaveBeenCalledWith('alpha');
  });

  it('validates limits', () => {
    const { service } = make();
    expect(service.setLimit('alpha', 60).ok).toBe(true);
    expect(service.setLimit('alpha', 1).ok).toBe(false);
    expect(service.setLimit('alpha', 99999).ok).toBe(false);
    expect(service.setLimit('alpha', 1.5).ok).toBe(false);
    expect(service.setLimit('alpha', null).ok).toBe(true);
  });

  it('stops a team that reaches its limit, not counting paused time', async () => {
    const { service, ports, advance } = make();
    service.setLimit('alpha', 10);
    await service.tick(['alpha']);
    await service.pause('alpha');
    advance(30 * 60_000);
    await service.tick(['alpha']);
    expect(ports.stopTeam).not.toHaveBeenCalled();
    await service.resume('alpha');
    advance(5 * 60_000);
    await service.tick(['alpha']);
    expect(ports.stopTeam).not.toHaveBeenCalled();
    advance(6 * 60_000);
    await service.tick(['alpha']);
    expect(ports.stopTeam).toHaveBeenCalledWith('alpha');
  });

  it('leaves teams without a limit running', async () => {
    const { service, ports, advance } = make();
    await service.tick(['alpha']);
    advance(10 * 60 * 60_000);
    await service.tick(['alpha']);
    expect(ports.stopTeam).not.toHaveBeenCalled();
  });
});
