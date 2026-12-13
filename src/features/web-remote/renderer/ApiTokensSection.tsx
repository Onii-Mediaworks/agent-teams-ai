import { useCallback, useEffect, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { api } from '@renderer/api';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';

import type { ApiTokenView, CreatedApiToken, TokenRole } from '../contracts';

const ROLE_LABEL: Record<TokenRole, string> = {
  viewer: 'Read only',
  member: 'Read and work on tasks',
  operator: 'Also start and stop teams',
};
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
  const [role, setRole] = useState<TokenRole>('viewer');
  const [days, setDays] = useState<number | null>(90);
  const [created, setCreated] = useState<CreatedApiToken | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setTokens((await api.listApiTokens?.()) ?? null);
    } catch {
      setTokens(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (tokens === null) return null;

  const create = async (): Promise<void> => {
    setError('');
    try {
      setCreated((await api.createApiToken?.({ name, role, expiresInDays: days })) ?? null);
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
            'For tools and scripts that call the API without a browser sign-in. A token can read, work and start or stop teams at most. It can never approve or administer.',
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
                · {ROLE_LABEL[token.role]} ·{' '}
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
          aria-label={t('webUi.tokens.role', { defaultValue: 'Role' })}
          value={role}
          onChange={(event) => setRole(event.target.value as TokenRole)}
        >
          {(Object.keys(ROLE_LABEL) as TokenRole[]).map((value) => (
            <option key={value} value={value}>
              {ROLE_LABEL[value]}
            </option>
          ))}
        </select>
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
        <Button size="sm" disabled={!name.trim()} onClick={() => void create()}>
          {t('webUi.tokens.create', { defaultValue: 'Create token' })}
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
