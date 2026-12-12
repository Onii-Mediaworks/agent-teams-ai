import { useCallback, useEffect, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { api } from '@renderer/api';
import { Button } from '@renderer/components/ui/button';

import type { LeftoverRun } from '../contracts';

/**
 * Shown once at startup when an earlier run left team processes behind. Nothing is stopped
 * unless the user presses Stop, and the app only offers it for processes whose own command
 * line names the team.
 */
export const LeftoverRunsNotice = (): React.JSX.Element | null => {
  const { t } = useAppTranslation('team');
  const [runs, setRuns] = useState<LeftoverRun[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // Wait for startup work so the check does not compete with it.
    const timer = setTimeout(() => {
      // Not offered in the browser UI, where the method does not exist.
      void Promise.resolve()
        .then(() => api.getLeftoverRuns())
        .then(setRuns)
        .catch(() => undefined);
    }, 20_000);
    return () => clearTimeout(timer);
  }, []);

  const stop = useCallback(async (teamName: string) => {
    setBusy(teamName);
    setFailed(false);
    try {
      await api.stopLeftoverRun(teamName);
      setRuns((current) => current.filter((run) => run.teamName !== teamName));
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }, []);

  if (runs.length === 0) return null;

  return (
    <div
      role="alert"
      className="fixed bottom-4 left-4 z-50 max-w-sm rounded-md border border-border bg-surface p-3 text-sm shadow-lg"
    >
      <p className="font-medium text-text">{t('leftoverRuns.title')}</p>
      <p className="mt-1 text-text-muted">{t('leftoverRuns.description')}</p>
      <ul className="mt-2 space-y-1">
        {runs.map((run) => (
          <li key={run.teamName} className="flex items-center justify-between gap-2">
            <span className="text-text">{run.teamName}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => void stop(run.teamName)}
            >
              {t('leftoverRuns.stop')}
            </Button>
          </li>
        ))}
      </ul>
      {failed && <p className="mt-2 text-red-400">{t('leftoverRuns.failed')}</p>}
      <div className="mt-2 flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => setRuns([])}>
          {t('leftoverRuns.dismiss')}
        </Button>
      </div>
    </div>
  );
};
