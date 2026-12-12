import { useCallback, useEffect, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { api } from '@renderer/api';
import { confirm } from '@renderer/components/common/ConfirmDialog';
import { Button } from '@renderer/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@renderer/components/ui/select';
import { useStore } from '@renderer/store';
import { Pause, Play, SlidersHorizontal, Square } from 'lucide-react';

import type { TeamControlsActionResult, TeamControlsStatus } from '../contracts';

const LIMIT_CHOICES = [30, 60, 120, 240, 480, 1440];

export function TeamControlsButton({
  teamName,
}: Readonly<{ teamName: string }>): React.JSX.Element | null {
  const { t } = useAppTranslation('team');
  const openTab = useStore((s) => s.openTab);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<TeamControlsStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Looked up after mount: the browser client has no controls and resolving the api during render is not safe.
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    setAvailable(typeof api.getTeamControls === 'function');
  }, []);

  const refresh = useCallback(async () => {
    if (!api.getTeamControls) return;
    try {
      setStatus(await api.getTeamControls(teamName));
    } catch {
      setStatus(null);
    }
  }, [teamName]);

  useEffect(() => {
    if (!open) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 5_000);
    return () => clearInterval(timer);
  }, [open, refresh]);

  if (!available) return null;

  const run = async (
    action: () => Promise<TeamControlsActionResult> | undefined
  ): Promise<void> => {
    setError(null);
    try {
      const result = await action();
      if (result && !result.ok) setError(result.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    await refresh();
  };

  const stop = async (): Promise<void> => {
    const accepted = await confirm({
      title: t('controls.stopTitle', { defaultValue: 'Stop this team?' }),
      message: t('controls.stopMessage', {
        defaultValue: 'Agents in “{{team}}” stop working now. Unfinished work is kept.',
        team: teamName,
      }),
      confirmLabel: t('controls.stop', { defaultValue: 'Stop team' }),
      variant: 'danger',
    });
    if (accepted) await run(() => api.stopTeamRun?.(teamName));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 rounded-md px-2 text-xs text-[var(--color-text-secondary)]"
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          {t('controls.open', { defaultValue: 'Controls' })}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3 text-xs">
        {!status ? (
          <p className="text-[var(--color-text-muted)]">
            {t('controls.loading', { defaultValue: 'Loading…' })}
          </p>
        ) : (
          <>
            <p>
              {status.paused
                ? t('controls.statePaused', { defaultValue: 'Paused' })
                : status.running
                  ? t('controls.stateRunning', { defaultValue: 'Running' })
                  : t('controls.stateStopped', { defaultValue: 'Not running' })}
              {status.running
                ? ` · ${t('controls.minutes', { defaultValue: '{{count}} min', count: status.runMinutes })}`
                : ''}
            </p>
            <div className="flex gap-2">
              {status.paused ? (
                <Button
                  size="sm"
                  className="gap-1"
                  onClick={() => void run(() => api.resumeTeam?.(teamName))}
                >
                  <Play size={12} aria-hidden="true" />
                  {t('controls.resume', { defaultValue: 'Resume' })}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1"
                  disabled={!status.running || !status.pauseSupported}
                  onClick={() => void run(() => api.pauseTeam?.(teamName))}
                >
                  <Pause size={12} aria-hidden="true" />
                  {t('controls.pause', { defaultValue: 'Pause' })}
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                className="gap-1"
                disabled={!status.running}
                onClick={() => void stop()}
              >
                <Square size={12} aria-hidden="true" />
                {t('controls.stop', { defaultValue: 'Stop team' })}
              </Button>
            </div>
            {!status.pauseSupported ? (
              <p className="text-[var(--color-text-muted)]">
                {t('controls.pauseUnsupported', {
                  defaultValue: 'Pausing is not available on this system.',
                })}
              </p>
            ) : null}
            <div className="space-y-1">
              <p className="text-[var(--color-text-muted)]">
                {t('controls.limitLabel', { defaultValue: 'Stop automatically after' })}
              </p>
              <Select
                value={status.maxRunMinutes === null ? 'none' : String(status.maxRunMinutes)}
                onValueChange={(v) =>
                  void run(() => api.setTeamRunLimit?.(teamName, v === 'none' ? null : Number(v)))
                }
              >
                <SelectTrigger className="h-7 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">
                    {t('controls.noLimit', { defaultValue: 'No limit' })}
                  </SelectItem>
                  {LIMIT_CHOICES.map((minutes) => (
                    <SelectItem key={minutes} value={String(minutes)}>
                      {minutes >= 60
                        ? t('controls.hours', { defaultValue: '{{count}} h', count: minutes / 60 })
                        : t('controls.minutes', { defaultValue: '{{count}} min', count: minutes })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[var(--color-text-muted)]">
                {t('controls.limitHint', {
                  defaultValue: 'Time spent paused does not count.',
                })}
              </p>
            </div>
            <Button
              size="sm"
              variant="link"
              className="h-auto p-0"
              onClick={() => openTab({ type: 'attention', label: t('attention.tab') })}
            >
              {t('controls.openInbox', { defaultValue: 'Open the attention inbox' })}
            </Button>
          </>
        )}
        {error ? (
          <p role="alert" className="text-red-400">
            {error}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
