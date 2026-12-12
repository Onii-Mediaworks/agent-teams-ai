import type { ToolApprovalSettings } from '@shared/types';

/** Named presets over the existing per-team approval switches. */
export type ApprovalMode = 'ask' | 'safe' | 'all' | 'custom';

export const SELECTABLE_APPROVAL_MODES = ['ask', 'safe', 'all'] as const;
export type SelectableApprovalMode = (typeof SELECTABLE_APPROVAL_MODES)[number];

export function approvalModeOf(
  settings: Pick<ToolApprovalSettings, 'autoAllowAll' | 'autoAllowFileEdits' | 'autoAllowSafeBash'>
): ApprovalMode {
  if (settings.autoAllowAll) return 'all';
  if (settings.autoAllowFileEdits && settings.autoAllowSafeBash) return 'safe';
  if (!settings.autoAllowFileEdits && !settings.autoAllowSafeBash) return 'ask';
  return 'custom';
}

/** Timeouts are left alone: a mode never makes an unanswered request allow by itself. */
export function settingsForMode(
  mode: SelectableApprovalMode
): Pick<ToolApprovalSettings, 'autoAllowAll' | 'autoAllowFileEdits' | 'autoAllowSafeBash'> {
  switch (mode) {
    case 'ask':
      return { autoAllowAll: false, autoAllowFileEdits: false, autoAllowSafeBash: false };
    case 'safe':
      return { autoAllowAll: false, autoAllowFileEdits: true, autoAllowSafeBash: true };
    case 'all':
      return { autoAllowAll: true, autoAllowFileEdits: true, autoAllowSafeBash: true };
  }
}

/** Only moving to a more permissive mode needs a confirmation. */
export function needsConfirmation(from: ApprovalMode, to: SelectableApprovalMode): boolean {
  return to === 'all' && from !== 'all';
}
