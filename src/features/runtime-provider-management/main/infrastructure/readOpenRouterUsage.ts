import { readManagedOpenCodeApiKey } from './openCodeConnectApiKeyFallback';

import type { OpenRouterUsage } from '@features/runtime-provider-management/contracts';

function object(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function amount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function count(value: unknown): number | null {
  const number = amount(value);
  return number !== null && Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function captureUsage(payload: unknown): OpenRouterUsage {
  const data = object(object(payload)?.data);
  if (!data) return { status: 'unavailable' };
  const free = object(data.free_model_daily_requests);
  const used = count(free?.used);
  const limit = count(free?.limit);
  const remaining = count(free?.remaining);
  return {
    status: 'ok',
    monthlySpendUsd: amount(data.usage_monthly),
    keyBudgetRemainingUsd: amount(data.limit_remaining),
    freeRequests:
      used !== null && limit !== null && remaining !== null ? { used, limit, remaining } : null,
    checkedAt: new Date().toISOString(),
  };
}

/** Read only the built-in OpenRouter inference key's metrics. Never use a project URL or key. */
export async function readOpenRouterUsage(
  readKey: () => Promise<string> = readManagedOpenCodeApiKey,
  request: typeof fetch = globalThis.fetch
): Promise<OpenRouterUsage> {
  try {
    const key = await readKey();
    if (!key) return { status: 'missing-key' };
    const response = await request('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: `Bearer ${key}` },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 401 || response.status === 403) return { status: 'unauthorized' };
    if (response.status === 429) return { status: 'rate-limited' };
    if (!response.ok) return { status: 'unavailable' };
    return captureUsage(await response.json());
  } catch {
    return { status: 'unavailable' };
  }
}
