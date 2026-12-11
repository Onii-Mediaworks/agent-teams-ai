import { describe, expect, it, vi } from 'vitest';

import {
  type PipelinePorts,
  runPipelineAction,
} from '../../../src/features/dev-pipeline/core/application/runPipelineAction';
import { ACTIONS } from '../../../src/features/dev-pipeline/core/domain/actions';

function setup(access: 'read' | 'change' | 'manage' = 'manage') {
  const connector = vi.fn().mockResolvedValue({ done: true });
  const approve = vi.fn().mockResolvedValue(false);
  const record = vi.fn().mockResolvedValue(undefined);
  const ports: PipelinePorts = {
    settings: async () => ({
      connections: [{ id: 'gh', name: 'GitHub', kind: 'github', apiUrl: 'https://api.github.com' }],
      grants: [{ teamName: 'builders', connectionId: 'gh', repositories: ['acme/app'], access }],
    }),
    credential: async () => 'test-credential-value',
    connectors: async () =>
      new Map([['github', { kind: 'github', label: 'GitHub', actions: ACTIONS, run: connector }]]),
    approve,
    record,
  };
  return { ports, connector, approve, record };
}

const merge = {
  connection: 'gh',
  action: 'pr.merge',
  repository: 'acme/app',
  params: { number: 4 },
};

describe('running an action', () => {
  it('does not run a dangerous action that was not approved', async () => {
    const { ports, connector } = setup();
    await expect(runPipelineAction(ports, 'builders', merge)).resolves.toMatchObject({
      ok: false,
    });
    expect(connector).not.toHaveBeenCalled();
  });

  it('runs it once a person approves', async () => {
    const { ports, connector, approve } = setup();
    approve.mockResolvedValue(true);
    await expect(runPipelineAction(ports, 'builders', merge)).resolves.toEqual({
      ok: true,
      result: { done: true },
    });
    expect(connector).toHaveBeenCalledOnce();
  });

  it('records a refusal and never touches the connected system', async () => {
    const { ports, connector, approve, record } = setup('read');
    await runPipelineAction(ports, 'builders', merge);
    expect(connector).not.toHaveBeenCalled();
    expect(approve).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'refused' }));
  });

  it('runs nothing when history cannot be written', async () => {
    const { ports, connector, record } = setup();
    record.mockRejectedValue(new Error('disk full'));
    await expect(
      runPipelineAction(ports, 'builders', {
        connection: 'gh',
        action: 'repo.view',
        repository: 'acme/app',
      })
    ).rejects.toThrow('disk full');
    expect(connector).not.toHaveBeenCalled();
  });

  it('keeps the credential out of error messages', async () => {
    const { ports, connector } = setup();
    connector.mockRejectedValue(new Error('bad header test-credential-value'));
    const response = await runPipelineAction(ports, 'builders', {
      connection: 'gh',
      action: 'repo.view',
      repository: 'acme/app',
    });
    expect(JSON.stringify(response)).not.toContain('test-credential-value');
  });
});
