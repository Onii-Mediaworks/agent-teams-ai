import { LeftoverRunsService } from '@features/leftover-runs/main';
import { describe, expect, it, vi } from 'vitest';

function make(overrides: Partial<ConstructorParameters<typeof LeftoverRunsService>[0]> = {}) {
  const terminate = vi.fn();
  const commands: Record<number, string | null> = {
    101: 'claude --team-name alpha --agent-name lead',
    102: 'python3 unrelated.py',
    103: 'claude --team-name beta --agent-name lead',
  };
  const service = new LeftoverRunsService({
    listTeamNames: async () => ['alpha', 'beta'],
    isManagedByThisProfile: async () => true,
    hasActiveRun: () => false,
    readRecordedPids: (team) => (team === 'alpha' ? [101, 102, 101] : [103]),
    isProcessAlive: () => true,
    readCommand: async (pid) => commands[pid] ?? null,
    terminate,
    ...overrides,
  });
  return { service, terminate };
}

describe('LeftoverRunsService', () => {
  it('lists only processes whose command line names the team', async () => {
    const { service } = make();
    expect(await service.list()).toEqual([
      { teamName: 'alpha', pids: [101] },
      { teamName: 'beta', pids: [103] },
    ]);
  });

  it('does not report a pid that belongs to another team', async () => {
    const { service } = make({ readRecordedPids: () => [103] });
    expect(await service.list()).toEqual([{ teamName: 'beta', pids: [103] }]);
  });

  it('skips teams with a live run, teams of another profile and dead pids', async () => {
    expect(await make({ hasActiveRun: () => true }).service.list()).toEqual([]);
    expect(await make({ isManagedByThisProfile: async () => false }).service.list()).toEqual([]);
    expect(await make({ isProcessAlive: () => false }).service.list()).toEqual([]);
  });

  it('fails closed when the command line cannot be read', async () => {
    expect(await make({ readCommand: async () => null }).service.list()).toEqual([]);
  });

  it('stops only the verified pids of the named team', async () => {
    const { service, terminate } = make();
    expect(await service.stop('alpha')).toEqual({ stopped: [101] });
    expect(terminate).toHaveBeenCalledTimes(1);
    expect(terminate).toHaveBeenCalledWith(101);
  });

  it('stops nothing when the team started a live run in the meantime', async () => {
    const { service, terminate } = make({ hasActiveRun: () => true });
    expect(await service.stop('alpha')).toEqual({ stopped: [] });
    expect(terminate).not.toHaveBeenCalled();
  });

  it('reports a pid as stopped only when terminating it did not throw', async () => {
    const { service } = make({
      terminate: () => {
        throw new Error('EPERM');
      },
    });
    expect(await service.stop('alpha')).toEqual({ stopped: [] });
  });
});
