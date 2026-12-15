import { useAppTranslation } from '@features/localization/renderer';
import { useStore } from '@renderer/store';

import { approvalTaskId } from '../approvalTaskId';

export const PendingTaskApproval = ({ teamName, taskId }: { teamName: string; taskId: string }) => {
  const { t } = useAppTranslation('team');
  const pending = useStore((state) =>
    state.pendingApprovals.some(
      (request) => request.teamName === teamName && approvalTaskId(request) === taskId
    )
  );
  return pending ? (
    <span className="text-xs font-medium" role="status">
      {t('toolApproval.taskPending', { defaultValue: 'Tool approval pending' })}
    </span>
  ) : null;
};
