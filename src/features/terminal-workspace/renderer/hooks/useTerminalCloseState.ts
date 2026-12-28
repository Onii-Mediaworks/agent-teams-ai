import { useLayoutEffect, useState } from 'react';

import type { WorkspaceKernel } from '@terminal-platform/workspace-core';
import type { RefObject } from 'react';

export interface TerminalCloseScope {
  kernel: WorkspaceKernel;
  sessionId: string;
  teamName: string;
  tabId: string;
}
export function useTerminalCloseState(input: {
  kernel: WorkspaceKernel;
  activeSessionId: string | null;
  teamName: string;
  ready: boolean;
  visibleTabIdsKey: string;
  activeVisibleTabId: string | null;
  settingsOpen: boolean;
  tabListElementRef: RefObject<HTMLDivElement | null>;
  tabElementRefs: RefObject<Map<string, HTMLDivElement>>;
}) {
  const {
    kernel,
    activeSessionId,
    teamName,
    ready,
    visibleTabIdsKey,
    activeVisibleTabId,
    settingsOpen,
    tabListElementRef,
    tabElementRefs,
  } = input;
  const [closeCandidate, setCloseCandidate] = useState<TerminalCloseScope | null>(null);
  const [closeFocus, setCloseFocus] = useState<
    (TerminalCloseScope & { preferred: string | null }) | null
  >(null);
  const closeScopeCurrent = (scope: TerminalCloseScope): boolean =>
    ready &&
    scope.kernel === kernel &&
    scope.sessionId === activeSessionId &&
    scope.teamName === teamName;
  useLayoutEffect(() => {
    if (
      closeCandidate &&
      (closeCandidate.kernel !== kernel ||
        closeCandidate.sessionId !== activeSessionId ||
        closeCandidate.teamName !== teamName ||
        !ready ||
        !visibleTabIdsKey.split('\u001f').includes(closeCandidate.tabId))
    )
      setCloseCandidate(null);
    if (!closeFocus) return;
    if (
      closeFocus.kernel !== kernel ||
      closeFocus.sessionId !== activeSessionId ||
      closeFocus.teamName !== teamName ||
      !ready
    ) {
      setCloseFocus(null);
      return;
    }
    if (visibleTabIdsKey.split('\u001f').includes(closeFocus.tabId)) return;
    const active = document.activeElement;
    if (
      active &&
      active !== document.body &&
      !tabElementRefs.current.get(closeFocus.tabId)?.contains(active)
    ) {
      setCloseFocus(null);
      return;
    }
    const focusId = closeFocus.preferred ?? activeVisibleTabId;
    const target = settingsOpen
      ? tabListElementRef.current?.querySelector<HTMLButtonElement>(
          '[data-testid="agent-team-terminal-settings-tab"] button[role="tab"]'
        )
      : ((focusId
          ? tabElementRefs.current
              .get(focusId)
              ?.querySelector<HTMLButtonElement>('button[role="tab"]')
          : null) ?? tabListElementRef.current);
    if (target) {
      target.focus();
      setCloseFocus(null);
    }
  }, [
    closeCandidate,
    closeFocus,
    kernel,
    activeSessionId,
    teamName,
    ready,
    visibleTabIdsKey,
    activeVisibleTabId,
    settingsOpen,
    tabListElementRef,
    tabElementRefs,
  ]);

  return { closeCandidate, setCloseCandidate, setCloseFocus, closeScopeCurrent };
}
