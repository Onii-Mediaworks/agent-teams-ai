import { useAppTranslation } from '@features/localization/renderer';
import { confirm } from '@renderer/components/common/ConfirmDialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@renderer/components/ui/select';
import { useStore } from '@renderer/store';
import { resolveToolApprovalSettingsForTeam } from '@renderer/store/team/teamToolApprovalSettings';
import { useShallow } from 'zustand/react/shallow';

import {
  approvalModeOf,
  needsConfirmation,
  type SelectableApprovalMode,
  settingsForMode,
} from '../core';

export function ApprovalModeControl({
  teamName,
}: Readonly<{ teamName: string }>): React.JSX.Element {
  const { t } = useAppTranslation('team');
  const settings = useStore(
    useShallow((s) =>
      resolveToolApprovalSettingsForTeam(
        s.toolApprovalSettingsByTeam,
        s.toolApprovalSettings,
        teamName
      )
    )
  );
  const update = useStore((s) => s.updateToolApprovalSettings);
  const current = approvalModeOf(settings);

  const choose = async (value: string): Promise<void> => {
    const mode = value as SelectableApprovalMode;
    if (needsConfirmation(current, mode)) {
      const accepted = await confirm({
        title: t('toolApproval.allowAllConfirm.title'),
        message: t('toolApproval.allowAllConfirm.message', { team: teamName }),
        confirmLabel: t('toolApproval.allowAllConfirm.confirm'),
        variant: 'danger',
      });
      if (!accepted) return;
    }
    await update(settingsForMode(mode), teamName);
  };

  return (
    <Select value={current} onValueChange={(v) => void choose(v)}>
      <SelectTrigger
        className="h-7 w-auto gap-1 px-2 text-xs"
        aria-label={t('approvalMode.label', { defaultValue: 'Approval mode' })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="ask">
          {t('approvalMode.ask', { defaultValue: 'Ask for everything' })}
        </SelectItem>
        <SelectItem value="safe">
          {t('approvalMode.safe', { defaultValue: 'Auto-approve safe actions' })}
        </SelectItem>
        <SelectItem value="all">
          {t('approvalMode.all', { defaultValue: 'Approve everything' })}
        </SelectItem>
        {current === 'custom' ? (
          <SelectItem value="custom" disabled>
            {t('approvalMode.custom', { defaultValue: 'Custom (see approval settings)' })}
          </SelectItem>
        ) : null}
      </SelectContent>
    </Select>
  );
}
