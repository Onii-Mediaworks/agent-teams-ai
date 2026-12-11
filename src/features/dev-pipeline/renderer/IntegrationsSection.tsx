import { useCallback, useEffect, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { api } from '@renderer/api';
import { Button } from '@renderer/components/ui/button';

import { AccessDialog } from './AccessDialog';
import { ConnectionCard } from './ConnectionCard';
import { ConnectionDialog } from './ConnectionDialog';

import type { PipelineGrant, PipelineManagementView } from '../contracts';

type Open =
  | { dialog: 'connection'; connectionId?: string }
  | { dialog: 'access'; connectionId: string; grant?: PipelineGrant }
  | null;

const HISTORY_ROWS = 20;

export const IntegrationsSection = (): React.JSX.Element => {
  const { t } = useAppTranslation('settings');
  const [view, setView] = useState<PipelineManagementView | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [error, setError] = useState('');

  const apply = useCallback(async (change: Promise<PipelineManagementView>): Promise<void> => {
    setView(await change);
    setError('');
  }, []);

  const report = useCallback(
    (change: Promise<PipelineManagementView>): void => {
      apply(change).catch((failure: unknown) =>
        setError(failure instanceof Error ? failure.message : String(failure))
      );
    },
    [apply]
  );

  useEffect(() => {
    report(api.devPipeline.get());
  }, [report]);

  const editing =
    open?.dialog === 'connection'
      ? view?.connections.find((item) => item.id === open.connectionId)
      : undefined;
  const name = (id: string): string => view?.connections.find((item) => item.id === id)?.name ?? id;

  return (
    <section>
      <h3 className="text-sm font-semibold text-text">{t('integrations.title')}</h3>
      <p className="mt-1 text-sm text-text-muted">{t('integrations.description')}</p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {error}
        </p>
      )}
      {view && (
        <>
          {!view.sandboxOn && (
            <p role="status" className="mt-3 rounded-md border border-border p-3 text-sm text-text">
              {t('integrations.sandboxOff')}
            </p>
          )}
          {view.connectorProblems.map((problem) => (
            <p key={problem} className="mt-2 text-sm text-red-400">
              {problem}
            </p>
          ))}
          <ul className="mt-3 flex flex-col gap-3">
            {view.connections.map((connection) => (
              <ConnectionCard
                key={connection.id}
                connection={connection}
                grants={view.grants.filter((grant) => grant.connectionId === connection.id)}
                onEdit={() => setOpen({ dialog: 'connection', connectionId: connection.id })}
                onRemove={() => report(api.devPipeline.removeConnection(connection.id))}
                onAccess={(grant) =>
                  setOpen({ dialog: 'access', connectionId: connection.id, grant })
                }
                onRemoveAccess={(grant) =>
                  report(api.devPipeline.removeGrant(grant.teamName, grant.connectionId))
                }
              />
            ))}
          </ul>
          <Button className="mt-3" size="sm" onClick={() => setOpen({ dialog: 'connection' })}>
            {t('integrations.addConnection')}
          </Button>

          <h4 className="mt-6 text-sm font-semibold text-text">{t('integrations.history')}</h4>
          {view.history.length === 0 ? (
            <p className="mt-1 text-sm text-text-muted">{t('integrations.noHistory')}</p>
          ) : (
            <ul className="mt-1 flex flex-col gap-1 text-sm">
              {view.history.slice(0, HISTORY_ROWS).map((entry, index) => (
                <li key={`${entry.at}-${index}`} className="text-text-muted">
                  <span className="text-text">{entry.teamName}</span> · {entry.action} ·{' '}
                  {entry.repository} · {name(entry.connectionId)} ·{' '}
                  {t(`integrations.outcomes.${entry.outcome}`)} ·{' '}
                  {new Date(entry.at).toLocaleString()}
                  {entry.detail && <span className="block text-xs">{entry.detail}</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {view && open?.dialog === 'connection' && (
        <ConnectionDialog
          connectors={view.connectors}
          saved={editing}
          onClose={() => setOpen(null)}
          onSave={(update) => apply(api.devPipeline.saveConnection(update))}
        />
      )}
      {open?.dialog === 'access' && (
        <AccessDialog
          connectionId={open.connectionId}
          saved={open.grant}
          onClose={() => setOpen(null)}
          onSave={(grant) => apply(api.devPipeline.saveGrant(grant))}
        />
      )}
    </section>
  );
};
