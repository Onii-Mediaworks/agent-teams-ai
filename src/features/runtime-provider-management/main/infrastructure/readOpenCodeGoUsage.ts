import { readManagedOpenCodeGoApiKey } from './openCodeConnectApiKeyFallback';

import type {
  OpenCodeGoUsage,
  OpenCodeGoUsageWindow,
} from '@features/runtime-provider-management/contracts';

function object(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function meter(value: unknown): OpenCodeGoUsageWindow | null {
  const data = object(value);
  const percent = data?.percent;
  if (typeof percent !== 'number' || !Number.isFinite(percent) || percent < 0 || percent > 100) {
    return null;
  }
  const reset = data?.resetsAt;
  return {
    usedPercent: percent,
    resetsAt: typeof reset === 'string' && Number.isFinite(Date.parse(reset)) ? reset : null,
    rateLimited: data?.status === 'rate-limited',
  };
}

export async function readOpenCodeGoUsage(
  readKey: () => Promise<string> = readManagedOpenCodeGoApiKey,
  request: typeof fetch = globalThis.fetch
): Promise<OpenCodeGoUsage> {
  try {
    const key = await readKey();
    if (!key) return { status: 'missing-key' };
    const response = await request('https://opencode.ai/inference/go/v1/usage', {
      headers: { Authorization: `Bearer ${key}` },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 401 || response.status === 403) return { status: 'unauthorized' };
    if (response.status === 429) return { status: 'rate-limited' };
    if (!response.ok) return { status: 'unavailable' };
    const usage = object(object(await response.json())?.usage);
    if (!usage) return { status: 'unavailable' };
    return {
      status: 'ok',
      rolling: meter(usage.rolling),
      weekly: meter(usage.weekly),
      monthly: meter(usage.monthly),
      checkedAt: new Date().toISOString(),
    };
  } catch {
    return { status: 'unavailable' };
  }
}
