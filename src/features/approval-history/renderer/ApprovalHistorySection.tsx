import { useCallback, useEffect, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { api } from '@renderer/api';
import { Button } from '@renderer/components/ui/button';

import type { ApprovalHistoryEntry } from '../contracts';

export const ApprovalHistorySection = (): React.JSX.Element => {
  const { t } = useAppTranslation('settings');
  const [entries, setEntries] = useState<ApprovalHistoryEntry[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setEntries(await api.getApprovalHistory());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="mt-8">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text">{t('approvalHistory.title')}</h3>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          {t('approvalHistory.refresh')}
        </Button>
      </div>
      <p className="mb-3 text-sm text-text-muted">{t('approvalHistory.description')}</p>

      {failed && <p className="text-sm text-red-400">{t('approvalHistory.failed')}</p>}
      {!failed && entries?.length === 0 && (
        <p className="text-sm text-text-muted">{t('approvalHistory.empty')}</p>
      )}

      <ul className="max-h-96 space-y-2 overflow-auto">
        {entries?.map((entry) => (
          <li
            key={`${entry.teamName}/${entry.runId}/${entry.requestId}`}
            className="rounded-md border border-border px-3 py-2 text-sm"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-medium text-text">
                {[
                  entry.teamName,
                  entry.source,
                  entry.kind === 'message' ? t('approvalHistory.message') : entry.toolName,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <span className="text-text-secondary">
                {t(`approvalHistory.state.${entry.state}`, {
                  defaultValue: t('approvalHistory.state.unknown'),
                })}
                {entry.decidedBy ? ` (${t(`approvalHistory.by.${entry.decidedBy}`)})` : ''}
              </span>
            </div>
            {entry.summary && (
              <p className="mt-1 whitespace-pre-wrap text-xs text-text-muted">{entry.summary}</p>
            )}
            {entry.toolInput && (
              <code className="mt-1 block truncate text-xs text-text-muted">{entry.toolInput}</code>
            )}
            {entry.requestedAt && (
              <time className="text-xs text-text-muted" dateTime={entry.requestedAt}>
                {new Date(entry.requestedAt).toLocaleString()}
              </time>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};
