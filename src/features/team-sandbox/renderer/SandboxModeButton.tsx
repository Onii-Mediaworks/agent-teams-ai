import { useCallback, useEffect, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { api } from '@renderer/api';
import { Button } from '@renderer/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@renderer/components/ui/dropdown-menu';
import { Shield, ShieldCheck, ShieldOff } from 'lucide-react';

import type { SandboxMode, TeamSandboxView } from '../contracts';

const MODES: SandboxMode[] = ['disabled', 'idle', 'active'];
const ICONS = { disabled: ShieldOff, idle: Shield, active: ShieldCheck };

/** The team's sandbox, in its header. Absent where there is no sandbox to choose. */
export const SandboxModeButton = ({
  teamName,
}: Readonly<{ teamName: string }>): React.JSX.Element | null => {
  const { t } = useAppTranslation('team');
  const [loaded, setLoaded] = useState<{ team: string; view: TeamSandboxView } | null>(null);
  const [failure, setFailure] = useState('');

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const view = await api.teamSandbox.get(teamName);
      setLoaded({ team: teamName, view });
    } catch {
      // The browser interface has no sandbox control.
      setLoaded(null);
    }
  }, [teamName]);

  useEffect(() => {
    setFailure('');
    void refresh();
  }, [refresh]);

  // Never another team's setting while this one's is on the way.
  const view = loaded?.team === teamName ? loaded.view : null;
  if (!view?.available) return null;

  const choose = async (mode: SandboxMode): Promise<void> => {
    try {
      setLoaded({ team: teamName, view: await api.teamSandbox.set(teamName, mode) });
      setFailure('');
    } catch (error) {
      setFailure(t('sandbox.failed', { reason: (error as Error).message }));
      await refresh();
    }
  };
  const Icon = ICONS[view.mode];

  return (
    <DropdownMenu modal={false} onOpenChange={(open) => open && void refresh()}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 rounded-md px-2 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text)]"
          data-testid="team-sandbox-mode"
        >
          <Icon size={14} />
          {t('sandbox.button', { mode: t(`sandbox.modes.${view.mode}`) })}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {MODES.map((mode) => {
          const blocked = view.blocked[mode];
          return (
            <DropdownMenuCheckboxItem
              key={mode}
              checked={view.mode === mode}
              disabled={Boolean(blocked)}
              onSelect={() => void choose(mode)}
            >
              <span className="flex flex-col">
                <span className="text-[var(--color-text)]">{t(`sandbox.modes.${mode}`)}</span>
                <span className="text-[11px] text-[var(--color-text-muted)]">
                  {blocked ? t(`sandbox.blocked.${blocked}`) : t(`sandbox.descriptions.${mode}`)}
                </span>
              </span>
            </DropdownMenuCheckboxItem>
          );
        })}
        {failure && (
          <p role="alert" className="px-2 py-1 text-[11px] text-red-400">
            {failure}
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
