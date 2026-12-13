import { useCallback } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { api } from '@renderer/api';
import { confirm } from '@renderer/components/common/ConfirmDialog';
import { buildCopiedTeamMembers, generateUniqueName } from '@renderer/components/team/teamCopyData';
import { hasUnfinishedCreateTeamDraft } from '@renderer/hooks/useCreateTeamDraftAvailability';
import { resetCreateTeamDraft } from '@renderer/services/resetCreateTeamDraft';
import { useStore } from '@renderer/store';

import type { TeamCopyData } from '@renderer/components/team/dialogs/CreateTeamDialog.types';

/** Opens the creation page filled in from an existing team. Nothing is created until the user confirms there. */
export function useDuplicateTeam(): (teamName: string) => Promise<void> {
  const { t } = useAppTranslation('team');
  const openTeamsCreationPage = useStore((s) => s.openTeamsCreationPage);

  const openCopiedTeam = useCallback(
    async (copy: TeamCopyData) => {
      const hasSavedDraft = await hasUnfinishedCreateTeamDraft();
      const hasOpenEditor = useStore
        .getState()
        .getAllPaneTabs()
        .some((tab) => tab.type === 'teams' && tab.teamsCreationPage);
      if (hasOpenEditor || hasSavedDraft) {
        const accepted = await confirm({
          title: t('create.title.copy'),
          message: t('create.draft.replaceConfirmation', {
            defaultValue: 'Copying this team will replace your unfinished draft. Continue?',
          }),
          confirmLabel: t('create.draft.replace', { defaultValue: 'Replace draft' }),
          variant: 'danger',
        });
        if (!accepted) return;
      }
      await resetCreateTeamDraft();
      openTeamsCreationPage({ copyData: copy }, true);
    },
    [openTeamsCreationPage, t]
  );

  return useCallback(
    async (teamName: string) => {
      try {
        const existingNames = useStore.getState().teams.map((team) => team.teamName);
        const uniqueName = generateUniqueName(teamName, existingNames);
        const savedRequest = await api.teams.getSavedRequest(teamName);
        if (savedRequest) {
          // Older teams can keep their description in config.json only; keep it when duplicating.
          const legacyDescription =
            savedRequest.description == null
              ? (
                  await api.teams
                    .getData(teamName, { includeMemberBranches: false })
                    .catch(() => null)
                )?.config.description
              : undefined;
          await openCopiedTeam({
            teamName: uniqueName,
            runtimeSelectionVersion: savedRequest.runtimeSelectionVersion,
            description: savedRequest.description ?? legacyDescription,
            color: savedRequest.color,
            cwd: savedRequest.cwd,
            prompt: savedRequest.prompt,
            providerId: savedRequest.providerId,
            model: savedRequest.model,
            effort: savedRequest.effort,
            fastMode: savedRequest.fastMode,
            syncModelsWithLead: savedRequest.syncModelsWithLead,
            limitContext: savedRequest.limitContext,
            skipPermissions: savedRequest.skipPermissions,
            members: buildCopiedTeamMembers(savedRequest.members),
          });
          return;
        }
        const data = await api.teams.getData(teamName, { includeMemberBranches: false });
        await openCopiedTeam({
          teamName: uniqueName,
          description: data.config.description,
          color: data.config.color,
          cwd: data.config.projectPath,
          members: buildCopiedTeamMembers(data.config.members, data.members),
        });
      } catch {
        // team data may be unavailable
      }
    },
    [openCopiedTeam]
  );
}
