import { useAppTranslation } from '@features/localization/renderer';
import { Button } from '@renderer/components/ui/button';

import { setShowArchived, useArchivedTeams } from './archivedTeamsStore';

/** Shown only while some team is archived. */
export function ArchivedToggle(): React.JSX.Element | null {
  const { t } = useAppTranslation('team');
  const { archived, showArchived } = useArchivedTeams();
  if (archived.size === 0) return null;
  return (
    <Button variant="outline" size="sm" onClick={() => setShowArchived(!showArchived)}>
      {showArchived
        ? t('archive.hide', { defaultValue: 'Hide archived' })
        : t('archive.show', { defaultValue: 'Show archived ({{count}})', count: archived.size })}
    </Button>
  );
}
