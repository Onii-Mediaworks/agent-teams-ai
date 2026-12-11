import { useEffect, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { api } from '@renderer/api';
import { Label } from '@renderer/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@renderer/components/ui/select';
import { Textarea } from '@renderer/components/ui/textarea';

import { FormDialog } from './FormDialog';

import type { PipelineAccess, PipelineGrant } from '../contracts';

const LEVELS: readonly PipelineAccess[] = ['read', 'change', 'manage'];

interface AccessDialogProps {
  connectionId: string;
  saved?: PipelineGrant;
  onClose: () => void;
  onSave: (grant: PipelineGrant) => Promise<void>;
}

export const AccessDialog = ({
  connectionId,
  saved,
  onClose,
  onSave,
}: AccessDialogProps): React.JSX.Element => {
  const { t } = useAppTranslation('settings');
  const [teams, setTeams] = useState<{ teamName: string; displayName: string }[]>([]);
  const [teamName, setTeamName] = useState(saved?.teamName ?? '');
  const [repositories, setRepositories] = useState(saved?.repositories.join('\n') ?? '');
  const [access, setAccess] = useState<PipelineAccess>(saved?.access ?? 'read');

  useEffect(() => {
    void api.teams
      .list()
      .then(setTeams)
      .catch(() => setTeams([]));
  }, []);

  const submit = (): Promise<void> => {
    if (!teamName) return Promise.reject(new Error(t('integrations.chooseTeam')));
    return onSave({
      teamName,
      connectionId,
      access,
      repositories: repositories.split(/[\s,]+/).filter(Boolean),
    });
  };

  return (
    <FormDialog
      title={t('integrations.teamAccess')}
      description={t('integrations.accessHelp')}
      onClose={onClose}
      onSave={submit}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor="integration-team">{t('integrations.team')}</Label>
        <Select value={teamName} onValueChange={setTeamName} disabled={Boolean(saved)}>
          <SelectTrigger id="integration-team">
            <SelectValue placeholder={t('integrations.chooseTeam')} />
          </SelectTrigger>
          <SelectContent>
            {saved && !teams.some((team) => team.teamName === saved.teamName) && (
              <SelectItem value={saved.teamName}>{saved.teamName}</SelectItem>
            )}
            {teams.map((team) => (
              <SelectItem key={team.teamName} value={team.teamName}>
                {team.displayName || team.teamName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="integration-repositories">{t('integrations.repositories')}</Label>
        <Textarea
          id="integration-repositories"
          rows={3}
          placeholder="owner/name"
          value={repositories}
          onChange={(event) => setRepositories(event.target.value)}
        />
        <p className="text-xs text-text-muted">{t('integrations.repositoriesHelp')}</p>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="integration-level">{t('integrations.level')}</Label>
        <Select value={access} onValueChange={(value) => setAccess(value as PipelineAccess)}>
          <SelectTrigger id="integration-level">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LEVELS.map((level) => (
              <SelectItem key={level} value={level}>
                {t(`integrations.levels.${level}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </FormDialog>
  );
};
