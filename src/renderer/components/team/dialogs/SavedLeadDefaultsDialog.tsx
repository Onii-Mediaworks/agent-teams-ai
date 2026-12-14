import { useEffect, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import {
  EditTeamMemberDialog,
  isCanonicalSettingsLead,
  memberSettingsTargetToMember,
} from '@features/team-provisioning/renderer';
import { api } from '@renderer/api';

import { DefinitionLoadErrorDialog } from '../definitionEdit/DefinitionLoadErrorDialog';

import type { ResolvedTeamMember } from '@shared/types';

interface Props {
  teamName: string;
  memberName: string;
  isTeamAlive: boolean;
  isTeamProvisioning: boolean;
  projectPath?: string | null;
  onClose: () => void;
  onRefresh?: () => Promise<void> | void;
  onRelaunch: () => void;
}

/** Load the persisted lead, not the provider/model snapshot of an active run. */
export const SavedLeadDefaultsDialog = ({
  teamName,
  memberName,
  isTeamAlive,
  isTeamProvisioning,
  projectPath,
  onClose,
  onRefresh,
  onRelaunch,
}: Readonly<Props>): React.JSX.Element | null => {
  const { t } = useAppTranslation('team');
  const [member, setMember] = useState<ResolvedTeamMember | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void api.teams
      .getMemberSettingsTarget({ teamName, memberName, defaultsOnly: true })
      .then((target) => {
        if (!current) return;
        const saved = target ? memberSettingsTargetToMember(target) : null;
        if (!saved || !isCanonicalSettingsLead(saved)) {
          setError(t('detail.editDefinition.memberNotFound'));
          return;
        }
        setMember(saved);
      })
      .catch((failure: unknown) => {
        if (current)
          setError(
            failure instanceof Error ? failure.message : t('detail.editDefinition.loadFailed')
          );
      });
    return () => {
      current = false;
    };
  }, [teamName, memberName, t]);

  if (error) return <DefinitionLoadErrorDialog message={error} onClose={onClose} />;
  if (!member) return null;
  return (
    <EditTeamMemberDialog
      open
      teamName={teamName}
      member={member}
      isLead
      isMixedTeam={false}
      isTeamAlive={isTeamAlive}
      isTeamProvisioning={isTeamProvisioning}
      leadProviderId={member.providerId}
      projectPath={projectPath}
      onClose={onClose}
      onRefresh={() => onRefresh?.()}
      onRelaunchRequired={onRelaunch}
      savedDefaults={{ onRelaunch }}
    />
  );
};
