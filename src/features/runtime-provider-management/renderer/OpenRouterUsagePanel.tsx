import { useState } from 'react';

import { api } from '@renderer/api';
import { Button } from '@renderer/components/ui/button';

import type { OpenRouterUsage } from '@features/runtime-provider-management/contracts';
import type { JSX } from 'react';

const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });

function displaySpend(value: number | null): string {
  return value === null ? 'Not reported' : money.format(value);
}

function describeUnavailable(status: Exclude<OpenRouterUsage, { status: 'ok' }>['status']): string {
  if (status === 'missing-key') return 'No OpenRouter API key saved through this desktop app.';
  if (status === 'unauthorized')
    return 'OpenRouter rejected the saved API key. Reconnect it to retry.';
  if (status === 'rate-limited')
    return 'OpenRouter is rate-limiting usage checks. Try again shortly.';
  return 'Could not load usage from OpenRouter.';
}

export const OpenRouterUsagePanel = (): JSX.Element => {
  const [snapshot, setSnapshot] = useState<OpenRouterUsage | null>(null);
  const [loading, setLoading] = useState(false);
  const refresh = async (): Promise<void> => {
    setLoading(true);
    setSnapshot(null);
    try {
      setSnapshot(await api.runtimeProviderManagement.getOpenRouterUsage());
    } catch {
      setSnapshot({ status: 'unavailable' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <section aria-label="OpenRouter usage" className="mt-3 rounded-md border p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold text-[var(--color-text)]">OpenRouter usage</h3>
          <p className="text-[var(--color-text-muted)]">
            Uses the API key saved in Agent Teams, not a project override.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={loading}
          onClick={() => void refresh()}
        >
          {loading ? 'Checking…' : 'Check usage'}
        </Button>
      </div>
      <div role="status" aria-live="polite">
        {snapshot?.status === 'ok' ? (
          <>
            <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <dt>Key spend this month</dt>
                <dd>{displaySpend(snapshot.monthlySpendUsd)}</dd>
              </div>
              <div>
                <dt>Key budget remaining</dt>
                <dd>{displaySpend(snapshot.keyBudgetRemainingUsd)}</dd>
              </div>
              <div>
                <dt>Free requests remaining today</dt>
                <dd>
                  {snapshot.freeRequests
                    ? `${snapshot.freeRequests.remaining.toLocaleString()} / ${snapshot.freeRequests.limit.toLocaleString()}`
                    : 'Not reported'}
                </dd>
              </div>
            </dl>
            <p className="mt-1 text-[var(--color-text-muted)]">
              Checked {new Date(snapshot.checkedAt).toLocaleTimeString()}
            </p>
          </>
        ) : snapshot ? (
          <p className="mt-2">{describeUnavailable(snapshot.status)}</p>
        ) : null}
      </div>
    </section>
  );
};
