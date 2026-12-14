import { describe, expect, it, vi } from 'vitest';

import { readOpenCodeGoUsage } from './readOpenCodeGoUsage';

describe('readOpenCodeGoUsage', () => {
  it('reports documented usage windows and omits malformed limits', async () => {
    const resetsAt = '2026-12-14T18:00:00Z';
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        usage: {
          rolling: { status: 'ok', percent: 30, resetsAt },
          weekly: { status: 'rate-limited', percent: 100 },
          monthly: { status: 'ok', percent: 150 },
        },
      })
    );
    expect(
      await readOpenCodeGoUsage(() => Promise.resolve('fake-go-api-key'), request)
    ).toMatchObject({
      status: 'ok',
      rolling: { usedPercent: 30, rateLimited: false, resetsAt },
      weekly: { usedPercent: 100, rateLimited: true, resetsAt: null },
      monthly: null,
    });
    expect(request).toHaveBeenCalledWith(
      'https://opencode.ai/inference/go/v1/usage',
      expect.objectContaining({
        redirect: 'error',
        headers: { Authorization: 'Bearer fake-go-api-key' },
      })
    );
  });

  it('does not retry a key that lacks access to Go', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 403 }));
    expect(await readOpenCodeGoUsage(() => Promise.resolve('fake-console-key'), request)).toEqual({
      status: 'unauthorized',
    });
    expect(request).toHaveBeenCalledOnce();
  });
});
