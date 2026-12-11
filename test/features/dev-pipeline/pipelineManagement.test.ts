// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DEV_PIPELINE_CHANNELS } from '../../../src/features/dev-pipeline/contracts';
import { createDevPipeline } from '../../../src/features/dev-pipeline/main/composition/devPipeline';
import { pipelineManagement } from '../../../src/features/dev-pipeline/main/composition/pipelineManagement';
import { isRemoteChannelAllowed } from '../../../src/features/web-remote/core/domain/channelPolicy';

const secrets = {
  available: () => true,
  encrypt: (value: string) => Buffer.from([...value].reverse().join('')),
  decrypt: (value: Buffer) => [...value.toString()].reverse().join(''),
};

const github = {
  name: 'My GitHub',
  kind: 'github',
  apiUrl: 'https://api.github.com',
  credential: 'test-credential-value',
};

let directory: string;
let pipeline: ReturnType<typeof createDevPipeline>;
let manage: ReturnType<typeof pipelineManagement>;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'manage-'));
  pipeline = createDevPipeline({ directory, secrets, approve: async () => false });
  manage = pipelineManagement(pipeline, () => true);
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe('managing connections', () => {
  it('saves a connection without ever sending its token back', async () => {
    const view = await manage.saveConnection(github);
    expect(view.connections).toEqual([
      expect.objectContaining({ id: 'my-github', hasCredential: true }),
    ]);
    expect(JSON.stringify(view)).not.toContain('test-credential-value');
  });

  it('keeps the token on rename, but not when the address changes', async () => {
    await manage.saveConnection(github);
    const same = { ...github, id: 'my-github', credential: '' };
    const renamed = await manage.saveConnection({ ...same, name: 'Work' });
    expect(renamed.connections[0].hasCredential).toBe(true);
    const moved = await manage.saveConnection({ ...same, apiUrl: 'https://other.example.com' });
    expect(moved.connections[0].hasCredential).toBe(false);
    await expect(pipeline.files.credential('my-github')).resolves.toBeNull();
  });

  it('removes the token and every grant with the connection', async () => {
    await manage.saveConnection(github);
    await manage.saveGrant({
      teamName: 'builders',
      connectionId: 'my-github',
      repositories: ['acme/*'],
      access: 'read',
    });
    const view = await manage.removeConnection('my-github');
    expect(view.grants).toEqual([]);
    await expect(pipeline.files.credential('my-github')).resolves.toBeNull();
  });

  it('refuses a grant that names no repository or an unknown connection', async () => {
    await manage.saveConnection(github);
    const grant = { teamName: 'builders', connectionId: 'my-github', access: 'read' as const };
    await expect(manage.saveGrant({ ...grant, repositories: [] })).rejects.toThrow();
    await expect(
      manage.saveGrant({ ...grant, connectionId: 'nope', repositories: ['*'] })
    ).rejects.toThrow();
  });

  it('cannot be managed from a web browser', () => {
    for (const channel of Object.values(DEV_PIPELINE_CHANNELS))
      expect(isRemoteChannelAllowed(channel)).toBe(false);
  });
});
