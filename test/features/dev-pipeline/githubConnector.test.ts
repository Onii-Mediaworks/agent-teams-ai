import { describe, expect, it, vi } from 'vitest';

import { githubConnector } from '../../../src/features/dev-pipeline/main/infrastructure/githubConnector';

const connection = {
  id: 'gh',
  name: 'GitHub',
  kind: 'github' as const,
  apiUrl: 'https://github.example.com/api/v3',
};
const json = (value: unknown, status = 200): Response =>
  new Response(JSON.stringify(value), { status });

function run(
  fetcher: typeof fetch,
  action: Parameters<ReturnType<typeof githubConnector>>[0]['action'],
  params: Record<string, string | number> = {}
) {
  return githubConnector(fetcher)({
    connection,
    credential: 'test-credential-value',
    action,
    repository: 'acme/app',
    params,
  });
}

describe('GitHub connector', () => {
  it('merges through the configured server and keeps only useful fields', async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ merged: true, sha: 'abc', noise: 'x' }));
    await expect(run(fetcher, 'pr.merge', { number: 4, method: 'squash' })).resolves.toEqual({
      merged: true,
      sha: 'abc',
    });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://github.example.com/api/v3/repos/acme/app/pulls/4/merge');
    expect(init).toMatchObject({ method: 'PUT', redirect: 'manual' });
    expect(JSON.parse(init.body)).toEqual({ merge_method: 'squash' });
  });

  it('does not send the credential to where a log is stored', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: 'https://logs.example.net/signed' },
        })
      )
      .mockResolvedValueOnce(new Response('build failed'));
    await expect(run(fetcher, 'ci.job.log', { job: 9 })).resolves.toEqual({ log: 'build failed' });
    expect(JSON.stringify(fetcher.mock.calls[1][1].headers ?? {})).not.toContain(
      'test-credential-value'
    );
  });

  it('refuses a path that climbs out of the repository', async () => {
    const fetcher = vi.fn();
    await expect(run(fetcher, 'file.read', { path: '../../other/secret' })).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('says why GitHub refused', async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ message: 'Not Found' }, 404));
    await expect(run(fetcher, 'repo.view')).rejects.toThrow('404: Not Found');
  });
});
