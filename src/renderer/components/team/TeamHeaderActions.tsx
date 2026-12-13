import { ApprovalModeControl } from '@features/approval-modes/renderer';
import { useAppTranslation } from '@features/localization/renderer';
import { TeamControlsButton } from '@features/team-controls/renderer';
import { TeamLifecycleMenuItems } from '@features/team-lifecycle/renderer';
import { SandboxModeButton } from '@features/team-sandbox/renderer';
import { Button } from '@renderer/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@renderer/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip';
import { cn } from '@renderer/lib/utils';
import { BarChart3, Code, MoreHorizontal, Network, Pencil, Trash2 } from 'lucide-react';

import { useTeamDeleteInProgress } from './teamDeleteProgress';

import type { CSSProperties } from 'react';

const NAV_ACTION_CLASS =
  'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border border-[var(--color-border-emphasis)] bg-transparent px-2.5 text-[11px] font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--color-border-emphasis)]';

const GRAPH_STYLE: Record<'light' | 'dark', CSSProperties> = {
  light: {
    background: 'linear-gradient(135deg, rgba(59,130,246,0.14) 0%, rgba(34,197,94,0.16) 100%)',
    borderColor: 'rgba(59,130,246,0.34)',
    color: '#0f172a',
    boxShadow: '0 8px 20px rgba(59,130,246,0.14)',
  },
  dark: {
    background: 'linear-gradient(135deg, rgba(56,189,248,0.22) 0%, rgba(16,185,129,0.19) 100%)',
    borderColor: 'rgba(56,189,248,0.42)',
    color: 'rgba(236,253,255,0.98)',
    boxShadow: '0 9px 24px rgba(8,145,178,0.24)',
  },
};

interface TeamViewButtonsProps {
  /** Absent when the team has no project folder to open. */
  onOpenEditor?: () => void;
  onOpenUsage: () => void;
}

export const TeamViewButtons = ({
  onOpenEditor,
  onOpenUsage,
}: Readonly<TeamViewButtonsProps>): React.JSX.Element => {
  const { t } = useAppTranslation('team');
  return (
    <>
      {onOpenEditor && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" onClick={onOpenEditor} className={NAV_ACTION_CLASS}>
              <Code size={11} className="shrink-0" />
              {t('detail.actions.editCode')}
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{t('detail.tooltips.openBuiltInEditor')}</TooltipContent>
        </Tooltip>
      )}
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" onClick={onOpenUsage} className={NAV_ACTION_CLASS}>
            <BarChart3 size={11} className="shrink-0" />
            {t('detail.actions.usage', { defaultValue: 'Usage' })}
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {t('detail.tooltips.openTeamUsage', { defaultValue: 'Open usage dashboard' })}
        </TooltipContent>
      </Tooltip>
    </>
  );
};

interface TeamGraphButtonProps {
  /** Set while the button floats because the header scrolled out of view. */
  floatingAt?: { right: number; top: number };
  zIndex?: number;
  isLight: boolean;
  onClick: () => void;
}

export const TeamGraphButton = ({
  floatingAt,
  zIndex,
  isLight,
  onClick,
}: Readonly<TeamGraphButtonProps>): React.JSX.Element => {
  const { t } = useAppTranslation('team');
  return (
    <div
      className={cn('pointer-events-auto flex items-center gap-2', floatingAt && 'fixed z-50')}
      style={floatingAt ? { ...floatingAt, zIndex } : undefined}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            data-visualize-button={floatingAt ? 'pinned' : 'header'}
            className={cn(
              NAV_ACTION_CLASS,
              'font-semibold tracking-[0.01em] transition-[transform,filter,box-shadow] hover:-translate-y-px hover:brightness-110 active:translate-y-0 active:brightness-95'
            )}
            style={GRAPH_STYLE[isLight ? 'light' : 'dark']}
            onClick={onClick}
          >
            <Network size={13} className="shrink-0" />
            {t('detail.actions.visualize')}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{t('detail.tooltips.openTeamGraph')}</TooltipContent>
      </Tooltip>
    </div>
  );
};

interface TeamHeaderMenuProps {
  teamName: string;
  /** Absent when this view cannot edit the team. */
  onEdit?: () => void;
  /** Why editing is unavailable right now, in plain words. */
  editUnavailableReason?: string;
  onDelete: () => void;
}

/** The less frequent team actions. Moving to trash still asks for confirmation. */
export const TeamHeaderMenu = ({
  teamName,
  onEdit,
  editUnavailableReason,
  onDelete,
}: Readonly<TeamHeaderMenuProps>): React.JSX.Element => {
  const { t } = useAppTranslation('team');
  const { t: tCommon } = useAppTranslation('common');
  // Trashing stops the runtime first, which can take minutes.
  const deleting = useTeamDeleteInProgress(teamName);

  return (
    <>
      <TeamControlsButton teamName={teamName} />
      <ApprovalModeControl teamName={teamName} />
      <SandboxModeButton teamName={teamName} />
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 rounded-md px-2 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text)] disabled:opacity-100"
            disabled={deleting}
            aria-busy={deleting}
            data-testid="team-header-menu"
          >
            <MoreHorizontal size={14} className={deleting ? 'animate-pulse' : undefined} />
            {deleting ? t('list.actions.stopping') : tCommon('actions.moreActions')}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-w-72">
          {onEdit && (
            <>
              <DropdownMenuItem disabled={Boolean(editUnavailableReason)} onSelect={onEdit}>
                <Pencil size={12} />
                {t('detail.tooltips.editTeam')}
              </DropdownMenuItem>
              {editUnavailableReason && (
                <p className="px-2 pb-1 text-[11px] text-[var(--color-text-muted)]">
                  {editUnavailableReason}
                </p>
              )}
              <DropdownMenuSeparator />
            </>
          )}
          <TeamLifecycleMenuItems teamName={teamName} />
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-red-400 focus:text-red-300" onSelect={onDelete}>
            <Trash2 size={12} />
            {t('list.moveToTrash.title')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
};
