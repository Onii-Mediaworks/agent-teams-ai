/**
 * WorkspaceIndicator - Workspace switcher in the top bar.
 *
 * Shows the active workspace (Local or SSH host) with its connection status.
 * Only renders when there is more than one workspace to choose from.
 */

import { useAppTranslation } from '@features/localization/renderer';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@renderer/components/ui/dropdown-menu';
import { useStore } from '@renderer/store';
import { Check, ChevronDown } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';

import { ConnectionStatusBadge } from './ConnectionStatusBadge';

function getContextLabel(contextId: string): string {
  if (contextId === 'local') return 'Local';
  return contextId.startsWith('ssh-') ? contextId.slice(4) : contextId;
}

export const WorkspaceIndicator = (): React.JSX.Element | null => {
  const { t } = useAppTranslation('common');
  const { activeContextId, isContextSwitching, availableContexts, switchContext } = useStore(
    useShallow((s) => ({
      activeContextId: s.activeContextId,
      isContextSwitching: s.isContextSwitching,
      availableContexts: s.availableContexts,
      switchContext: s.switchContext,
    }))
  );

  if (availableContexts.length <= 1) return null;

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={isContextSwitching}
          className="flex max-w-48 items-center gap-1.5 rounded-md border border-[var(--color-border)] px-2 py-1 text-xs font-medium text-[var(--color-text)] transition-colors hover:bg-[var(--color-surface-raised)] disabled:opacity-50"
          data-testid="workspace-switcher"
        >
          <ConnectionStatusBadge contextId={activeContextId} />
          <span className="truncate">{getContextLabel(activeContextId)}</span>
          <ChevronDown className="size-3 shrink-0 text-[var(--color-text-muted)]" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[250px] w-56 overflow-y-auto">
        <div className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
          {t('context.switchWorkspace')}
        </div>
        {availableContexts.map((ctx) => (
          <DropdownMenuItem key={ctx.id} onSelect={() => void switchContext(ctx.id)}>
            <ConnectionStatusBadge contextId={ctx.id} />
            <span className="flex-1 truncate">{getContextLabel(ctx.id)}</span>
            {ctx.id === activeContextId && <Check className="size-3.5 shrink-0 text-indigo-400" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
