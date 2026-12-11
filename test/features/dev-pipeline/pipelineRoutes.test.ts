// @vitest-environment node
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { approvalDialog } from '../../../src/features/dev-pipeline/main/composition/approvalDialog';
import { createDevPipeline } from '../../../src/features/dev-pipeline/main/composition/devPipeline';
import {
  installDevPipeline,
  registerPipelineRoutes,
} from '../../../src/features/dev-pipeline/main/composition/pipelineRoutes';
import { issueTeamToken } from '../../../src/features/team-sandbox/main/apiCredentials';

const secrets = {
  available: () => true,
  encrypt: (value: string) => Buffer.from([...value].reverse().join('')),
  decrypt: (value: Buffer) => [...value.toString()].reverse().join(''),
};

let directory: string;
let app: ReturnType<typeof Fastify>;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'pipeline-'));
  const pipeline = createDevPipeline({ directory, secrets, approve: async () => false });
  await pipeline.files.saveSettings({
    connections: [{ id: 'gh', name: 'GitHub', kind: 'github', apiUrl: 'https://api.github.com' }],
    grants: [
      { teamName: 'builders', connectionId: 'gh', repositories: ['acme/app'], access: 'read' },
    ],
  });
  await pipeline.files.saveCredential('gh', 'test-credential-value');
  installDevPipeline(pipeline);
  app = Fastify();
  registerPipelineRoutes(app);
});

afterEach(async () => {
  installDevPipeline(null);
  await app.close();
  await rm(directory, { recursive: true, force: true });
});

const read = (team: string, token?: string) =>
  app.inject({
    url: `/api/teams/${team}/pipeline`,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });

describe('the team-facing pipeline API', () => {
  it('answers a team only when it proves it is that team', async () => {
    expect((await read('builders')).statusCode).toBe(403);
    expect((await read('builders', issueTeamToken('others'))).statusCode).toBe(403);
    const response = await read('builders', issueTeamToken('builders'));
    expect(response.json().connections).toEqual([
      expect.objectContaining({ connection: 'gh', access: 'read' }),
    ]);
    expect(response.body).not.toContain('test-credential-value');
  });

  it('stores the credential encrypted and records refusals', async () => {
    const stored = await readFile(join(directory, 'credentials.json'), 'utf8');
    expect(stored).not.toContain('test-credential-value');

    const response = await app.inject({
      method: 'POST',
      url: '/api/teams/builders/pipeline',
      headers: { authorization: `Bearer ${issueTeamToken('builders')}` },
      payload: {
        connection: 'gh',
        action: 'pr.merge',
        repository: 'acme/app',
        params: { number: 1 },
      },
    });
    expect(response.json()).toMatchObject({ ok: false });
    expect(await readFile(join(directory, 'history.jsonl'), 'utf8')).toContain('"refused"');
  });
});

describe('asking a person', () => {
  const question = {
    teamName: 'builders',
    connectionName: 'GitHub',
    action: 'pr.merge' as const,
    description: 'Merge a pull request',
    repository: 'acme/app',
    params: { number: 4 },
  };

  it.each([
    [0, false],
    [1, true],
  ])('takes button %i as %s', async (response, approved) => {
    const showMessageBox = vi.fn().mockResolvedValue({ response });
    await expect(approvalDialog({ showMessageBox })(question)).resolves.toBe(approved);
    expect(showMessageBox).toHaveBeenCalledWith(
      expect.objectContaining({ defaultId: 0, cancelId: 0 })
    );
  });

  it('refuses when the question cannot be shown', async () => {
    const showMessageBox = vi.fn().mockRejectedValue(new Error('no window'));
    await expect(approvalDialog({ showMessageBox })(question)).resolves.toBe(false);
  });
});
