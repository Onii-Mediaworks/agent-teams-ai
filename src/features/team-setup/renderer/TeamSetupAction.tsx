import { useEffect, useRef, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { applyTeamTemplate, TEAM_TEMPLATES } from '@features/team-templates';
import { api } from '@renderer/api';
import { confirm } from '@renderer/components/common/ConfirmDialog';
import { Button } from '@renderer/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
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

import { MAX_HISTORY, suggestTeamName } from '../core';

import { planningContext } from './planningContext';

import type { TeamLayout, TeamDraftRequest } from '../contracts';
import type { OrganizationStructurePayload } from '@features/organizations/contracts';
import type { TeamProviderId } from '@shared/types';

const SOURCES: { id: TeamProviderId; label: string }[] = [
  { id: 'anthropic', label: 'Claude' },
  { id: 'codex', label: 'Codex' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'opencode', label: 'OpenCode' },
];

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
  const [turns, setTurns] = useState<NonNullable<TeamDraftRequest['history']>>([]);
  const [draft, setDraft] = useState<TeamLayout>();
  const [map, setMap] = useState<OrganizationStructurePayload>();
  const [shareMap, setShareMap] = useState(false);
  const [shareModels, setShareModels] = useState(false);
  const [placement, setPlacement] = useState('');
  const [model, setModel] = useState('');
  const providers = useStore((s) => s.cliStatus?.providers);
  const openTab = useStore((s) => s.openTab);
  const modelIds = (providers ?? []).flatMap((p) =>
    (p.modelCatalog?.models ?? []).map((m) => p.providerId + '/' + m.id)
  );
  const choices = providers?.find((p) => p.providerId === source)?.modelCatalog?.models ?? [];
  const context = planningContext(shareMap ? map : undefined, shareModels ? modelIds : []);
  const generation = useRef(0);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [turns, busy, open]);
  useEffect(() => {
    if (!open) return;
    setMap(undefined);
    let active = true;
    void api.organizations
      ?.getOrganizationStructure?.()
      .then((value) => {
        if (active) setMap(value);
      })
      .catch(() => {
        if (active) setMap(undefined);
      });
    return () => {
      active = false;
    };
  }, [open]);
  const reset = () => {
    generation.current++;
    setTurns([]);
    setGoal('');
    setDraft(undefined);
    setError(null);
    setBusy(false);
    setSource('');
    setModel('');
    setShareMap(false);
    setShareModels(false);
    setPlacement('');
  };
  const continueToCreate = async (value: TeamLayout) => {
    const current = generation.current;
    const existing = useStore
      .getState()
      .getAllPaneTabs()
      .some((tab) => tab.type === 'teams' && tab.teamsCreationPage);
    if (
      existing &&
      !(await confirm({
        title: 'Replace the open team draft?',
        message: 'This replaces your current unsaved team form with the proposed layout.',
        confirmLabel: 'Replace draft',
        variant: 'danger',
      }))
    )
      return;
    if (generation.current !== current) return;
    const parent = map?.units.find((u) => u.id === placement && u.kind !== 'team');
    openTeamsCreationPage(
      {
        ...(parent
          ? { placement: { organizationId: parent.organizationId, parentUnitId: parent.id } }
          : {}),
        copyData: {
          teamName: suggestTeamName(value.description),
          runtimeSelectionVersion: 1,
          description: value.description,
          prompt: value.teamPrompt,
          members: value.members,
          syncModelsWithLead: true,
          skipPermissions: false,
        },
      },
      existing
    );
    setOpen(false);
  };
  const runDraft = async () => {
    const question = goal.trim();
    if (model && !choices.some((m) => (m.launchModel || m.id) === model)) {
      setError('That model is no longer listed. Start a new chat to select another.');
      return;
    }
    if (!source || busy || !question || !api.draftTeamWithModel) return;
    const current = ++generation.current;
    setBusy(true);
    setError(null);
    try {
      const result = await api.draftTeamWithModel({
        goal: question,
        providerId: source,
        model: model || undefined,
        history: turns.slice(-MAX_HISTORY),
        previous: draft,
        context,
      });
      if (current !== generation.current) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setTurns((old) => [...old, { question, answer: result.answer }]);
      if (result.layout) setDraft(result.layout);
      setGoal('');
    } catch {
      if (current === generation.current)
        setError('Planning chat requires an authorized operator and a connected model source.');
    } finally {
      if (current === generation.current) setBusy(false);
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
              {t('setup.open', { defaultValue: 'Team planner' })}
            </span>
            <span className="text-xs font-normal text-text-muted">
              {t('setup.tileHint', { defaultValue: 'Chat about teams, models and connections' })}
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
          {t('setup.open', { defaultValue: 'Team planner' })}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('setup.title', { defaultValue: 'Team planner' })}</DialogTitle>
            <DialogDescription>
              Plan teams, compare models and map connections. Nothing is created or launched here.
            </DialogDescription>
          </DialogHeader>
          {api.draftTeamWithModel && (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  className="rounded border border-border bg-[var(--color-surface)] p-2 text-sm"
                  aria-label="Planner provider"
                  value={source}
                  disabled={busy || !!turns.length}
                  onChange={(e) => {
                    setSource(e.target.value as TeamProviderId);
                    setModel('');
                  }}
                >
                  <option value="">Choose a planner provider</option>
                  {SOURCES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <select
                  className="min-w-0 rounded border border-border bg-[var(--color-surface)] p-2 text-sm"
                  aria-label="Planner model"
                  value={model}
                  disabled={!source || busy || !!turns.length}
                  onChange={(e) => setModel(e.target.value)}
                >
                  <option value="">Provider default</option>
                  {choices.map((m) => (
                    <option key={m.id} value={m.launchModel || m.id}>
                      {m.id}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2 text-xs text-text-secondary">
                <p>
                  Each send shares your message, recent chat and latest draft with the chosen
                  provider. Usage may cost money.
                </p>
                <div className="flex flex-wrap gap-4">
                  <label>
                    <input
                      type="checkbox"
                      disabled={!map || busy}
                      checked={shareMap}
                      onChange={(e) => setShareMap(e.target.checked)}
                    />{' '}
                    Share organization names and links
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      disabled={!modelIds.length || busy}
                      checked={shareModels}
                      onChange={(e) => setShareModels(e.target.checked)}
                    />{' '}
                    Share model IDs
                  </label>
                </div>
                {context && (
                  <details>
                    <summary>Preview shared inventory</summary>
                    <pre className="max-h-32 overflow-auto whitespace-pre-wrap">{context}</pre>
                  </details>
                )}
              </div>
              <div
                role="log"
                ref={log}
                className="max-h-[32vh] space-y-3 overflow-auto rounded-lg border border-border p-3 text-sm"
              >
                {!turns.length && !busy && (
                  <div className="flex flex-wrap gap-2">
                    {[
                      'How should I organize my teams?',
                      'Which models fit my leads and workers?',
                      'How should my teams hand off work?',
                      'Draft a team for…',
                    ].map((q) => (
                      <button
                        type="button"
                        key={q}
                        className="rounded-md bg-[var(--color-surface-raised)] px-3 py-2 text-left hover:underline"
                        onClick={() => setGoal(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}
                {turns.map((turn, index) => (
                  <div key={index} className="space-y-2 whitespace-pre-wrap break-words">
                    <p className="ml-auto w-fit max-w-[90%] rounded-lg bg-[var(--color-surface-raised)] px-3 py-2">
                      {turn.question}
                    </p>
                    <p>{turn.answer}</p>
                  </div>
                ))}
                {busy && <p role="status">Thinking about your plan…</p>}
              </div>
              <Textarea
                aria-label="Message the team planner"
                rows={2}
                maxLength={2000}
                value={goal}
                disabled={busy}
                placeholder="Ask a question or refine the plan…"
                onChange={(e) => setGoal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void runDraft();
                  }
                }}
              />
              {error && (
                <p role="alert" className="text-sm text-red-400">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" onClick={reset} disabled={busy}>
                  New chat
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setOpen(false);
                    openTab({ type: 'organizations', label: 'Organizations' });
                  }}
                >
                  Open organization map
                </Button>
                <Button
                  className="ml-auto"
                  disabled={busy || !source || !goal.trim()}
                  onClick={() => void runDraft()}
                >
                  Send
                </Button>
              </div>
              {draft && (
                <section className="space-y-2 rounded-lg border border-border p-3 text-sm">
                  <details>
                    <summary className="cursor-pointer font-medium">
                      Latest team draft · {draft.description}
                    </summary>
                    <p>{draft.organization}</p>
                    <p>{draft.rationale}</p>
                    <p>{draft.handoffs}</p>
                    <p className="whitespace-pre-wrap">{draft.teamPrompt}</p>
                    {draft.members.map((m) => (
                      <p key={m.name}>
                        <strong>
                          {m.name} · {m.role}
                        </strong>{' '}
                        {m.workflow}
                      </p>
                    ))}
                  </details>
                  <div className="flex flex-wrap gap-2">
                    {map && (
                      <select
                        aria-label="Place team under"
                        className="min-w-0 max-w-full rounded border border-border bg-[var(--color-surface)]"
                        value={placement}
                        onChange={(e) => setPlacement(e.target.value)}
                      >
                        <option value="">Choose placement later</option>
                        {map.units
                          .filter((u) => u.kind !== 'team')
                          .map((u) => (
                            <option key={u.id} value={u.id}>
                              {map.organizations.find((o) => o.id === u.organizationId)?.name} /{' '}
                              {u.label}
                            </option>
                          ))}
                      </select>
                    )}
                    <Button disabled={busy} onClick={() => void continueToCreate(draft)}>
                      Review team draft
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
          {!turns.length && !busy && (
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
                  void continueToCreate({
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
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
