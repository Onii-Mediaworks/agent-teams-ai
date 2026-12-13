import { useEffect, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { applyTeamTemplate, TEAM_TEMPLATES } from '@features/team-templates';
import { api } from '@renderer/api';
import { Button } from '@renderer/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@renderer/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@renderer/components/ui/select';
import { Textarea } from '@renderer/components/ui/textarea';
import { useStore } from '@renderer/store';
import { Wand2 } from 'lucide-react';

import { suggestTeamName } from '../core';

import type { TeamDraftMember } from '../contracts';
import type { TeamProviderId } from '@shared/types';

const SOURCES: { id: TeamProviderId; label: string }[] = [
  { id: 'anthropic', label: 'Claude' },
  { id: 'codex', label: 'Codex' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'opencode', label: 'OpenCode' },
];

interface Draft {
  description: string;
  teamPrompt: string;
  members: TeamDraftMember[];
}

export function TeamSetupAction({
  disabled,
  variant = 'button',
}: Readonly<{ disabled?: boolean; variant?: 'button' | 'tile' }>): React.JSX.Element {
  const { t } = useAppTranslation('team');
  const openTeamsCreationPage = useStore((s) => s.openTeamsCreationPage);
  const [open, setOpen] = useState(false);
  const [goal, setGoal] = useState('');
  const [source, setSource] = useState<TeamProviderId | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  // Looked up after mount: the browser client has no model drafting.
  const [canDraftWithModel, setCanDraftWithModel] = useState(false);
  useEffect(() => {
    setCanDraftWithModel(typeof api.draftTeamWithModel === 'function');
  }, []);

  const reset = (): void => {
    setGoal('');
    setSource('');
    setError(null);
    setDraft(null);
    setBusy(false);
  };

  // Hands the draft to the normal creation page: Create and Create and launch live there,
  // and permissions stay on the safe default (asking for approval).
  const continueToCreate = (value: Draft): void => {
    openTeamsCreationPage({
      copyData: {
        teamName: suggestTeamName(goal),
        runtimeSelectionVersion: 1,
        description: value.description,
        prompt: value.teamPrompt,
        members: value.members,
        syncModelsWithLead: true,
        skipPermissions: false,
        ...(source ? { providerId: source } : {}),
      },
    });
    setOpen(false);
    reset();
  };

  const runDraft = async (): Promise<void> => {
    if (!source || !api.draftTeamWithModel) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.draftTeamWithModel({ goal: goal.trim(), providerId: source });
      if (result.ok) setDraft(result);
      else setError(result.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {variant === 'tile' ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen(true)}
          className="inline-flex items-center justify-center gap-3 rounded-lg border border-border bg-[var(--color-surface-raised)] px-4 py-3 text-left text-sm font-medium text-text-secondary transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-500 disabled:opacity-50"
          data-testid="dashboard-set-up-team"
        >
          <Wand2 className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex flex-col">
            <span className="whitespace-nowrap">
              {t('setup.open', { defaultValue: 'Set up a team' })}
            </span>
            <span className="text-xs font-normal text-text-muted">
              {t('setup.tileHint', { defaultValue: 'Structure, organization, analysis and more' })}
            </span>
          </span>
        </button>
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          <Wand2 size={15} aria-hidden="true" />
          {t('setup.open', { defaultValue: 'Set up a team' })}
        </Button>
      )}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('setup.title', { defaultValue: 'Set up a team' })}</DialogTitle>
            <DialogDescription>
              {t('setup.description', {
                defaultValue:
                  'Describe what the team is for. You review and change everything on the next page before anything is saved or started.',
              })}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={goal}
            maxLength={2000}
            rows={4}
            placeholder={t('setup.goalPlaceholder', {
              defaultValue: 'For example: build and test a small web app',
            })}
            onChange={(e) => setGoal(e.target.value)}
          />
          {draft ? (
            <div className="space-y-2 text-sm">
              <p>{draft.description}</p>
              <ul className="space-y-1">
                {draft.members.map((m) => (
                  <li key={m.name}>
                    <span className="font-medium">{m.name}</span>
                    <span className="text-[var(--color-text-muted)]"> — {m.role}</span>
                  </li>
                ))}
              </ul>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDraft(null)}>
                  {t('setup.back', { defaultValue: 'Back' })}
                </Button>
                <Button onClick={() => continueToCreate(draft)}>
                  {t('setup.continue', { defaultValue: 'Review and create' })}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs text-[var(--color-text-muted)]">
                  {t('setup.templateHint', { defaultValue: 'Start from a ready-made layout' })}
                </p>
                <Select
                  value=""
                  onValueChange={(id) => {
                    const template = TEAM_TEMPLATES.find((entry) => entry.id === id);
                    if (!template) return;
                    const applied = applyTeamTemplate(template);
                    continueToCreate({
                      description: applied.description ?? template.description,
                      teamPrompt: applied.prompt ?? template.teamPrompt,
                      members: template.members.map((m) => ({ ...m })),
                    });
                  }}
                >
                  <SelectTrigger aria-label={t('templates.label')}>
                    <SelectValue placeholder={t('templates.placeholder')} />
                  </SelectTrigger>
                  <SelectContent>
                    {TEAM_TEMPLATES.map((template) => (
                      <SelectItem key={template.id} value={template.id}>
                        {t(`templates.names.${template.id}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {canDraftWithModel ? (
                <div className="space-y-2">
                  <p className="text-xs text-[var(--color-text-muted)]">
                    {t('setup.modelHint', {
                      defaultValue:
                        'Or let a model suggest a layout. This sends your goal to the model source you pick.',
                    })}
                  </p>
                  <div className="flex gap-2">
                    <Select value={source} onValueChange={(v) => setSource(v as TeamProviderId)}>
                      <SelectTrigger
                        aria-label={t('setup.source', { defaultValue: 'Model source' })}
                      >
                        <SelectValue
                          placeholder={t('setup.sourcePlaceholder', {
                            defaultValue: 'Choose a model source',
                          })}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {SOURCES.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      disabled={busy || !source || !goal.trim()}
                      onClick={() => void runDraft()}
                    >
                      {busy
                        ? t('setup.drafting', { defaultValue: 'Drafting…' })
                        : t('setup.draft', { defaultValue: 'Draft a layout' })}
                    </Button>
                  </div>
                </div>
              ) : null}
              {error ? (
                <p role="alert" className="text-sm text-red-400">
                  {error}
                </p>
              ) : null}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
