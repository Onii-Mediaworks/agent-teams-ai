import { useAppTranslation } from '@features/localization/renderer';
import { confirm } from '@renderer/components/common/ConfirmDialog';
import { DropdownMenuItem } from '@renderer/components/ui/dropdown-menu';
import { Archive, ArchiveRestore, Copy } from 'lucide-react';

import { setTeamArchived, useArchivedTeams } from './archivedTeamsStore';
import { useDuplicateTeam } from './useDuplicateTeam';

/** Duplicate and archive entries for a team's header menu. */
export function TeamLifecycleMenuItems({
  teamName,
}: Readonly<{ teamName: string }>): React.JSX.Element {
  const { t } = useAppTranslation('team');
  const duplicate = useDuplicateTeam();
  const { archived } = useArchivedTeams();
  const isArchived = archived.has(teamName);
  const toggleArchived = async (): Promise<void> => {
    const error = await setTeamArchived(teamName, !isArchived);
    if (error) {
      await confirm({
        title: t('archive.failedTitle', { defaultValue: 'Could not archive' }),
        message: error,
        confirmLabel: t('archive.ok', { defaultValue: 'OK' }),
      });
    }
  };
  return (
    <>
      <DropdownMenuItem onSelect={() => void duplicate(teamName)}>
        <Copy size={12} />
        {t('list.actions.copyTeam')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void toggleArchived()}>
        {isArchived ? <ArchiveRestore size={12} /> : <Archive size={12} />}
        {isArchived
          ? t('archive.restore', { defaultValue: 'Unarchive team' })
          : t('archive.archive', { defaultValue: 'Archive team' })}
      </DropdownMenuItem>
    </>
  );
}
