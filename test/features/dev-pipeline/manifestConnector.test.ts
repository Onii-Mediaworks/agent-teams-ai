// @vitest-environment node
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { parseManifest } from '../../../src/features/dev-pipeline/core/domain/manifest';
import { githubConnector } from '../../../src/features/dev-pipeline/main/infrastructure/githubConnector';
import {
  installedConnectors,
  manifestConnector,
} from '../../../src/features/dev-pipeline/main/infrastructure/manifestConnector';

const manifest = (actions: Record<string, unknown>, kind = 'forge') => ({
  kind,
  label: 'Forge',
  auth: { prefix: 'token ' },
  actions,
});

const view = {
  method: 'GET',
  path: '/repos/{owner}/{repo}/issues/{number}',
  risk: 'read',
  description: 'Show an issue',
  params: { number: { type: 'number', required: true } },
};

let folder: string | null = null;
afterEach(async () => {
  if (folder) await rm(folder, { recursive: true, force: true });
  folder = null;
});

describe('drop-in connectors', () => {
  it('treats an action with no stated risk as dangerous', () => {
    const parsed = parseManifest(manifest({ x: { ...view, risk: undefined } }));
    expect(parsed.actions.x.risk).toBe('dangerous');
  });

  it('does not believe that a change is harmless', () => {
    const parsed = parseManifest(
      manifest({
        post: { ...view, method: 'POST', risk: 'read' },
        remove: { ...view, method: 'DELETE', risk: 'read' },
      })
    );
    expect(parsed.actions.post.risk).toBe('change');
    expect(parsed.actions.remove.risk).toBe('dangerous');
  });

  it('marks an action outside a repository as needing access to everything', () => {
    const parsed = parseManifest(
      manifest({ inside: view, outside: { ...view, path: '/admin/users', params: {} } })
    );
    expect(parsed.actions.inside.wholeConnection).toBe(false);
    expect(parsed.actions.outside.wholeConnection).toBe(true);
  });

  it.each(['//evil.example.com/x', '/a/../b', 'https://evil.example.com', '/a?token=1'])(
    'rejects the path %s',
    (path) => {
      expect(() => parseManifest(manifest({ x: { ...view, path, params: {} } }))).toThrow();
    }
  );

  it('calls the described API with the credential', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{"title":"Broken"}'));
    const connector = manifestConnector(parseManifest(manifest({ view })), fetcher);
    await expect(
      connector.run({
        connection: {
          id: 'f',
          name: 'Forge',
          kind: 'forge',
          apiUrl: 'https://forge.example.com/api/v1',
        },
        credential: 'test-credential-value',
        action: 'view',
        repository: 'acme/app',
        params: { number: 7 },
      })
    ).resolves.toEqual({ title: 'Broken' });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://forge.example.com/api/v1/repos/acme/app/issues/7');
    expect(init.headers.authorization).toBe('token test-credential-value');
    expect(init.redirect).toBe('manual');
  });

  it('loads good files, reports bad ones, and cannot replace a built-in', async () => {
    folder = await mkdtemp(join(tmpdir(), 'connectors-'));
    await writeFile(join(folder, 'good.json'), JSON.stringify(manifest({ view })));
    await writeFile(join(folder, 'bad.json'), '{');
    await writeFile(join(folder, 'imposter.json'), JSON.stringify(manifest({ view }, 'github')));
    const github = githubConnector();
    const { connectors, problems } = await installedConnectors(folder, [github]);
    expect([...connectors.keys()]).toEqual(['github', 'forge']);
    expect(connectors.get('github')).toBe(github);
    expect(problems).toHaveLength(2);
  });
});
