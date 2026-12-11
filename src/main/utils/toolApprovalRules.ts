import { isSafeReadOnlyShellCommand } from './safeShellCommand';

import type { ToolApprovalSettings } from '@shared/types/team';

// ---------------------------------------------------------------------------
// File edit tools that can be auto-allowed
// ---------------------------------------------------------------------------

const FILE_EDIT_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit']);

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface AutoAllowResult {
  autoAllow: boolean;
  reason?: string;
}

/**
 * Determines whether a tool call should be auto-allowed based on user settings.
 *
 * Logic:
 * 1. File edit tools — auto-allow if `autoAllowFileEdits` is enabled
 * 2. Bash commands — auto-allow only a single read-only command (see
 *    `isSafeReadOnlyShellCommand`) if `autoAllowSafeBash` is enabled
 * 3. Everything else — requires manual approval
 */
export function shouldAutoAllow(
  settings: ToolApprovalSettings,
  toolName: string,
  toolInput: Record<string, unknown>
): AutoAllowResult {
  // Auto-allow ALL tools (overrides everything)
  if (settings.autoAllowAll) {
    return { autoAllow: true, reason: 'auto_allow_all' };
  }

  // File edit auto-allow
  if (settings.autoAllowFileEdits && FILE_EDIT_TOOLS.has(toolName)) {
    return { autoAllow: true, reason: 'auto_allow_category' };
  }

  // Safe bash auto-allow
  if (
    settings.autoAllowSafeBash &&
    toolName === 'Bash' &&
    typeof toolInput.command === 'string' &&
    isSafeReadOnlyShellCommand(toolInput.command)
  ) {
    return { autoAllow: true, reason: 'auto_allow_category' };
  }

  return { autoAllow: false };
}
