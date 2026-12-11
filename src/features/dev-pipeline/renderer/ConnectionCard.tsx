import { useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@renderer/components/ui/alert-dialog';
import { Button } from '@renderer/components/ui/button';

import type { PipelineGrant, PipelineManagementView } from '../contracts';

interface ConnectionCardProps {
  connection: PipelineManagementView['connections'][number];
  grants: PipelineGrant[];
  onEdit: () => void;
  onRemove: () => void;
  onAccess: (grant?: PipelineGrant) => void;
  onRemoveAccess: (grant: PipelineGrant) => void;
}

export const ConnectionCard = ({
  connection,
  grants,
  onEdit,
  onRemove,
  onAccess,
  onRemoveAccess,
}: ConnectionCardProps): React.JSX.Element => {
  const { t } = useAppTranslation('settings');
  const [removing, setRemoving] = useState(false);

  return (
    <li className="rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-text">{connection.name}</p>
          <p className="break-all text-xs text-text-muted">{connection.apiUrl}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onEdit}>
            {t('integrations.edit')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setRemoving(true)}>
            {t('integrations.remove')}
          </Button>
        </div>
      </div>
      {!connection.hasCredential && (
        <p className="mt-2 text-sm text-red-400">{t('integrations.noToken')}</p>
      )}
      <ul className="mt-2 flex flex-col gap-1">
        {grants.map((grant) => (
          <li key={grant.teamName} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-text">{grant.teamName}</span>
            <span className="min-w-0 flex-1 break-all text-text-muted">
              {grant.repositories.join(', ')} · {t(`integrations.levels.${grant.access}`)}
            </span>
            <Button variant="ghost" size="sm" onClick={() => onAccess(grant)}>
              {t('integrations.edit')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onRemoveAccess(grant)}>
              {t('integrations.remove')}
            </Button>
          </li>
        ))}
      </ul>
      <Button className="mt-2" variant="outline" size="sm" onClick={() => onAccess()}>
        {t('integrations.addTeam')}
      </Button>
      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('integrations.removeTitle', { name: connection.name })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('integrations.removeHelp')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('integrations.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={onRemove}>{t('integrations.remove')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
};
