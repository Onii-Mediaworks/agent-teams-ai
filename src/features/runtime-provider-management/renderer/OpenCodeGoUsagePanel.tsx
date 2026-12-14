import { api } from '@renderer/api';
import { Button } from '@renderer/components/ui/button';

import { useProviderUsageRefresh } from './hooks/useProviderUsageRefresh';

import type { OpenCodeGoUsage } from '@features/runtime-provider-management/contracts';
import type { JSX } from 'react';

const checkUsage = (): Promise<OpenCodeGoUsage> =>
  api.runtimeProviderManagement.getOpenCodeGoUsage().catch(() => ({ status: 'unavailable' }));

const unavailableCopy = {
  'missing-key': 'No OpenCode Go API key is available to the desktop app.',
  unauthorized: 'The saved key was rejected or does not have an active Go plan.',
  'rate-limited': 'OpenCode Go is rate-limiting usage checks. Retrying shortly.',
  unavailable: 'Could not load usage from OpenCode Go.',
} as const;

export const OpenCodeGoUsagePanel = ({ revision }: { revision: number }): JSX.Element => {
  const { snapshot, loading, refresh } = useProviderUsageRefresh(checkUsage, revision);

  return (
    <section aria-label="OpenCode Go usage" className="mt-3 rounded-md border p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold text-[var(--color-text)]">OpenCode Go usage</h3>
          <p className="text-[var(--color-text-muted)]">
            Refreshes every minute while visible. Requires a Go API key.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={loading} onClick={refresh}>
          {loading ? 'Checking…' : 'Check usage'}
        </Button>
      </div>
      <div role="status" aria-live="polite">
        {snapshot?.status === 'ok' ? (
          <>
            <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(
                [
                  ['5-hour window', snapshot.rolling],
                  ['Weekly window', snapshot.weekly],
                  ['Billing month', snapshot.monthly],
                ] as const
              ).map(([label, meter]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {meter
                      ? `${100 - meter.usedPercent}% left${meter.rateLimited ? ' · Limit reached' : ''}`
                      : 'Not reported'}
                  </dd>
                  {meter?.resetsAt ? (
                    <dd className="text-[var(--color-text-muted)]">
                      Resets {new Date(meter.resetsAt).toLocaleString()}
                    </dd>
                  ) : null}
                </div>
              ))}
            </dl>
            <p className="mt-1 text-[var(--color-text-muted)]">
              Checked {new Date(snapshot.checkedAt).toLocaleTimeString()}
            </p>
          </>
        ) : snapshot ? (
          <p className="mt-2">{unavailableCopy[snapshot.status]}</p>
        ) : null}
      </div>
    </section>
  );
};
