import { useLayoutEffect, useRef } from 'react';

import type { WorkspaceKernel } from '@terminal-platform/workspace-core';

type MuxCommand = Parameters<WorkspaceKernel['commands']['dispatchMuxCommand']>[1];
export interface ScopedMuxOutcome {
  command: MuxCommand;
  changed: boolean;
}

/** A foreground operation is valid only while its exact session/kernel scope remains active. */
export function useScopedTerminalMuxCommands(input: {
  kernel: WorkspaceKernel;
  sessionId: string | null;
  teamName: string;
  ready: boolean;
  setPending: (action: string | null) => void;
  setError: (error: string | null) => void;
  onContentPending?: (pending: boolean) => void;
}): (actionId: string, commands: readonly MuxCommand[]) => Promise<ScopedMuxOutcome[] | null> {
  const { kernel, sessionId, teamName, ready, setPending, setError, onContentPending } = input;
  const epoch = useRef(Symbol());
  const foreground = useRef<symbol | null>(null);
  const lease = useRef<{ owner: symbol; release: () => void } | null>(null);
  const releaseLease = (owner?: symbol) => {
    if (lease.current && (owner === undefined || lease.current.owner === owner)) {
      const release = lease.current.release;
      lease.current = null;
      release();
    }
  };
  useLayoutEffect(() => {
    epoch.current = Symbol();
    foreground.current = null;
    setPending(null);
    setError(null);
    return () => {
      epoch.current = Symbol();
      foreground.current = null;
      releaseLease();
    };
    // Exact scope invalidation releases the previous operation's lease, not the new one's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kernel, sessionId, teamName, ready, setPending, setError]);
  return async (actionId, commands) => {
    if (!ready || !sessionId || foreground.current) return null;
    const owner = Symbol();
    const started = epoch.current;
    const current = () => epoch.current === started && foreground.current === owner;
    foreground.current = owner;
    setPending(actionId);
    setError(null);
    const contentPending =
      actionId.startsWith('focus-tab:') || actionId === 'activate-prewarmed-tab';
    if (contentPending) {
      lease.current = { owner, release: () => onContentPending?.(false) };
      onContentPending?.(true);
    }
    const outcomes: ScopedMuxOutcome[] = [];
    let attachmentAttempted = false;
    try {
      for (const command of commands) {
        if (!current()) return null;
        const result = await kernel.commands.dispatchMuxCommand(sessionId, command);
        if (!current()) return null;
        const changed = result?.changed === true;
        outcomes.push({ command, changed });
        if (command.kind === 'close_tab' && !changed) break;
      }
      attachmentAttempted = true;
      await kernel.commands.attachSession(sessionId);
    } catch (error) {
      // Close can succeed while a follow-up focus fails. Refresh the actual
      // topology rather than pretending the close also failed.
      if (current() && outcomes.some((outcome) => outcome.changed) && !attachmentAttempted) {
        await kernel.commands.attachSession(sessionId).catch(() => undefined);
      }
      if (current()) setError(error instanceof Error ? error.message : String(error));
    } finally {
      releaseLease(owner);
      if (current()) {
        foreground.current = null;
        setPending(null);
      }
    }
    return epoch.current === started ? outcomes : null;
  };
}
