import { describe, expect, it, vi } from 'vitest';

import { readOpenRouterUsage } from './readOpenRouterUsage';

const fixtureKey = (): Promise<string> => Promise.resolve('fixture-inference-key');

describe('readOpenRouterUsage', () => {
  it('loads spend and exact free request quota from the fixed endpoint without leaking metadata', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        data: {
          usage_monthly: 0.42,
          limit_remaining: 4.58,
          free_model_daily_requests: { used: 32, limit: 1000, remaining: 968 },
          label: 'sensitive-label',
        },
      })
    );
    const result = await readOpenRouterUsage(fixtureKey, request);
    expect(request).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith(
      'https://openrouter.ai/api/v1/key',
      expect.objectContaining({
        headers: { Authorization: 'Bearer fixture-inference-key' },
        redirect: 'error',
      })
    );
    expect(result).toEqual({
      status: 'ok',
      monthlySpendUsd: 0.42,
      keyBudgetRemainingUsd: 4.58,
      freeRequests: { used: 32, limit: 1000, remaining: 968 },
      checkedAt: expect.any(String),
    });
  });

  it('reports unknown metrics rather than estimating them from deprecated limits', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        data: {
          limit_remaining: null,
          rate_limit: { requests: 1000 },
          free_model_daily_requests: { remaining: -1, limit: 1000 },
        },
      })
    );
    expect(await readOpenRouterUsage(fixtureKey, request)).toMatchObject({
      status: 'ok',
      monthlySpendUsd: null,
      keyBudgetRemainingUsd: null,
      freeRequests: null,
    });
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'unauthorized'],
    [429, 'rate-limited'],
    [500, 'unavailable'],
  ])('handles HTTP %i without returning the error body', async (status, expected) => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('private provider response', { status }));
    expect(await readOpenRouterUsage(fixtureKey, request)).toEqual({ status: expected });
  });

  it('makes no request when there is no managed key', async () => {
    const request = vi.fn<typeof fetch>();
    expect(await readOpenRouterUsage(() => Promise.resolve(''), request)).toEqual({
      status: 'missing-key',
    });
    expect(request).not.toHaveBeenCalled();
  });
});
