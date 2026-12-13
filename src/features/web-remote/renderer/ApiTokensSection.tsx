import { useCallback, useEffect, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { api } from '@renderer/api';
import { confirm } from '@renderer/components/common/ConfirmDialog';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';

import { POWERFUL_SCOPES } from '../contracts';

import type { ApiScope, ApiTokenView, CreatedApiToken } from '../contracts';

const SCOPE_LABEL: Record<ApiScope, { label: string; hint: string }> = {
  read: { label: 'Read', hint: 'See teams, tasks, status and search.' },
  work: { label: 'Work on tasks', hint: 'Create and update tasks, comments and messages.' },
  'teams:operate': { label: 'Run teams', hint: 'Create, update, start and stop teams.' },
  'admin:config': { label: 'Change settings', hint: 'Change app configuration.' },
  'admin:notifications': {
    label: 'Manage notifications',
    hint: 'Mark read and change notification state.',
  },
  'admin:other': {
    label: 'Other admin actions',
    hint: 'Any other change the API allows. Very broad.',
  },
};
const SCOPE_ORDER = Object.keys(SCOPE_LABEL) as ApiScope[];
const EXPIRY_CHOICES: { label: string; days: number | null }[] = [
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
  { label: '1 year', days: 365 },
  { label: 'Until I revoke it', days: null },
];

/** Create and revoke API tokens. A token's secret is shown once, when it is made. */
export const ApiTokensSection = (): React.JSX.Element | null => {
  const { t } = useAppTranslation('settings');
  const [tokens, setTokens] = useState<ApiTokenView[] | null>(null);
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<ApiScope[]>(['read']);
  const [days, setDays] = useState<number | null>(90);
  const [created, setCreated] = useState<CreatedApiToken | null>(null);
  const [error, setError] = useState('');
  const [origins, setOrigins] = useState('');
  const [originsSaved, setOriginsSaved] = useState(false);

  const load = useCallback(async () => {
    try {
      setTokens((await api.listApiTokens?.()) ?? null);
    } catch {
      setTokens(null);
    }
  }, []);
  useEffect(() => {
    void load();
    void api.getApiOrigins?.().then((list) => setOrigins(list.join('\n')));
  }, [load]);

  if (tokens === null) return null;

  const create = async (): Promise<void> => {
    setError('');
    const powerful = scopes.filter((scope) => POWERFUL_SCOPES.includes(scope));
    if (powerful.length > 0) {
      const accepted = await confirm({
        title: t('webUi.tokens.powerfulTitle', { defaultValue: 'Create a powerful token?' }),
        message: t('webUi.tokens.powerfulMessage', {
          defaultValue:
            'Anyone holding this token can make these changes without signing in: {{what}}. Keep it secret and revoke it when it is no longer needed.',
          what: powerful.map((scope) => SCOPE_LABEL[scope].label).join(', '),
        }),
        confirmLabel: t('webUi.tokens.create', { defaultValue: 'Create token' }),
        variant: 'danger',
      });
      if (!accepted) return;
    }
    try {
      setCreated((await api.createApiToken?.({ name, scopes, expiresInDays: days })) ?? null);
      setName('');
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  };
  const revoke = async (id: string): Promise<void> => {
    await api.revokeApiToken?.(id);
    setCreated(null);
    await load();
  };

  return (
    <section className="mt-6">
      <h4 className="text-sm font-semibold text-text">
        {t('webUi.tokens.title', { defaultValue: 'API tokens' })}
      </h4>
      <p className="mt-1 text-sm text-text-muted">
        {t('webUi.tokens.description', {
          defaultValue:
            'For tools and scripts that call the API without a browser sign-in. Each token has only the scopes you give it. Approving requests stays with a person who is signed in.',
        })}
      </p>
      {created && (
        <div className="mt-3 rounded-md border border-border p-3 text-sm" role="status">
          <p className="font-medium text-text">
            {t('webUi.tokens.copyNow', {
              defaultValue: 'Copy this token now. It will not be shown again.',
            })}
          </p>
          <code className="mt-2 block select-all break-all text-text-secondary">
            {created.secret}
          </code>
        </div>
      )}
      <ul className="mt-3 space-y-2">
        {tokens.map((token) => (
          <li key={token.id} className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0">
              <span className="font-medium text-text">{token.name}</span>
              <span className="text-text-muted">
                {' '}
                · {token.scopes
                  .map((scope) => SCOPE_LABEL[scope]?.label ?? scope)
                  .join(', ')} ·{' '}
                {token.expiresAt ? `expires ${token.expiresAt.slice(0, 10)}` : 'does not expire'}
                {token.lastUsedAt
                  ? ` · last used ${token.lastUsedAt.slice(0, 10)}`
                  : ' · never used'}
              </span>
            </span>
            <Button variant="outline" size="sm" onClick={() => void revoke(token.id)}>
              {t('webUi.tokens.revoke', { defaultValue: 'Revoke' })}
            </Button>
          </li>
        ))}
        {tokens.length === 0 && (
          <li className="text-sm text-text-muted">
            {t('webUi.tokens.none', { defaultValue: 'No tokens yet.' })}
          </li>
        )}
      </ul>
      <fieldset className="mt-3 space-y-1">
        <legend className="text-sm text-text-secondary">
          {t('webUi.tokens.scopes', { defaultValue: 'What the token may do' })}
        </legend>
        {SCOPE_ORDER.map((scope) => (
          <label key={scope} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={scopes.includes(scope)}
              onChange={(event) =>
                setScopes((current) =>
                  event.target.checked
                    ? [...current, scope]
                    : current.filter((entry) => entry !== scope)
                )
              }
            />
            <span>
              <span className="text-text">{SCOPE_LABEL[scope].label}</span>
              <span className="text-text-muted"> · {SCOPE_LABEL[scope].hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Input
          className="w-48"
          value={name}
          maxLength={60}
          placeholder={t('webUi.tokens.name', { defaultValue: 'Name, e.g. build bot' })}
          onChange={(event) => setName(event.target.value)}
        />
        <select
          className="rounded-md border border-border bg-transparent px-2 py-1.5 text-sm"
          aria-label={t('webUi.tokens.expiry', { defaultValue: 'Expiry' })}
          value={days === null ? 'never' : String(days)}
          onChange={(event) =>
            setDays(event.target.value === 'never' ? null : Number(event.target.value))
          }
        >
          {EXPIRY_CHOICES.map((choice) => (
            <option key={choice.label} value={choice.days === null ? 'never' : String(choice.days)}>
              {choice.label}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          disabled={!name.trim() || scopes.length === 0}
          onClick={() => void create()}
        >
          {t('webUi.tokens.create', { defaultValue: 'Create token' })}
        </Button>
      </div>
      <div className="mt-4">
        <label className="text-sm text-text-secondary" htmlFor="api-origins">
          {t('webUi.tokens.origins', {
            defaultValue: 'Web pages that may use a token from another address (one per line)',
          })}
        </label>
        <textarea
          id="api-origins"
          className="mt-1 w-full rounded-md border border-border bg-transparent p-2 text-sm"
          rows={3}
          value={origins}
          placeholder="https://panel.example.com"
          onChange={(event) => {
            setOrigins(event.target.value);
            setOriginsSaved(false);
          }}
        />
        <Button
          className="mt-1"
          variant="outline"
          size="sm"
          onClick={() => {
            setError('');
            api
              .setApiOrigins?.(
                origins
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean)
              )
              .then((list) => {
                setOrigins(list.join('\n'));
                setOriginsSaved(true);
              })
              .catch((failure: unknown) =>
                setError(failure instanceof Error ? failure.message : String(failure))
              );
          }}
        >
          {originsSaved
            ? t('webUi.tokens.originsSaved', { defaultValue: 'Saved' })
            : t('webUi.tokens.saveOrigins', { defaultValue: 'Save addresses' })}
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {error}
        </p>
      )}
    </section>
  );
};
