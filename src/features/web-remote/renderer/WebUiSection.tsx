import { useCallback, useEffect, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { api } from '@renderer/api';
import { Button } from '@renderer/components/ui/button';
import { Switch } from '@renderer/components/ui/switch';

import { ApiTokensSection } from './ApiTokensSection';
import { SignInDialog } from './SignInDialog';

import type { WebUiSettingsUpdate, WebUiSettingsView } from '../contracts';

export const WebUiSection = (): React.JSX.Element | null => {
  const { t } = useAppTranslation('settings');
  const [view, setView] = useState<WebUiSettingsView | null>(null);
  const [settingUp, setSettingUp] = useState(false);
  const [error, setError] = useState('');

  const browser = !!api.listApiTokens && !api.getApiOrigins;
  const load = useCallback(async () => {
    try {
      setView(await api.webUiSettings.get());
    } catch {
      // Sign-in can only be managed from the desktop app, so show nothing elsewhere.
      setView(null);
    }
  }, []);

  useEffect(() => {
    if (!browser) void load();
  }, [browser, load]);

  if (browser) return <ApiTokensSection />;

  if (!view) return null;

  const save = async (update: WebUiSettingsUpdate): Promise<void> => {
    setView(await api.webUiSettings.save(update));
    setError('');
  };

  // Turning it on always goes through the sign-in choice.
  const toggle = (on: boolean): void => {
    if (on) {
      setSettingUp(true);
      return;
    }
    void save({ settings: { ...view.settings, enabled: false }, newPasswords: {} }).catch(
      (failure: unknown) => setError(String(failure))
    );
  };

  return (
    <section className="mt-8">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-text">{t('webUi.title')}</h3>
        <Switch
          aria-label={t('webUi.title')}
          checked={view.settings.enabled || view.managedByEnvironment}
          disabled={view.managedByEnvironment}
          onCheckedChange={toggle}
        />
      </div>
      <p className="mt-1 text-sm text-text-muted">{t('webUi.description')}</p>
      {view.managedByEnvironment && (
        <p className="mt-2 text-sm text-text-muted">{t('webUi.environment')}</p>
      )}
      {view.address && (
        <p className="mt-2 text-sm text-text-secondary">
          {t('webUi.running', { address: view.address })}
        </p>
      )}
      {(error || view.error) && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {error || view.error}
        </p>
      )}
      {view.settings.enabled && !view.managedByEnvironment && (
        <Button className="mt-2" variant="outline" size="sm" onClick={() => setSettingUp(true)}>
          {t('webUi.change')}
        </Button>
      )}
      {(view.settings.enabled || view.managedByEnvironment) && <ApiTokensSection />}
      {settingUp && (
        <SignInDialog saved={view.settings} onClose={() => setSettingUp(false)} onSave={save} />
      )}
    </section>
  );
};
