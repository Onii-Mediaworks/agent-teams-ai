import { useCallback, useEffect, useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { api } from '@renderer/api';
import { Button } from '@renderer/components/ui/button';
import { Label } from '@renderer/components/ui/label';
import { Switch } from '@renderer/components/ui/switch';

import { ApiTokensSection } from './ApiTokensSection';
import { SignInDialog } from './SignInDialog';

import type { WebUiSettingsUpdate, WebUiSettingsView } from '../contracts';

function PaidActivationSetting() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (!saving)
        void api
          .getPaidActivation?.()
          .then((value) => {
            if (active) setEnabled(value);
          })
          .catch(() => {
            if (active) setEnabled(null);
          });
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
    };
  }, [saving]);
  const persist = api.setPaidActivation;
  if (enabled === null || !persist) return null;
  const save = async (checked: boolean) => {
    setSaving(true);
    setError('');
    try {
      setEnabled(await persist(checked));
    } catch {
      setError('Could not save paid activation settings.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <div className="mt-5 space-y-1">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="web-ui-paid-activation">
            Allow automated approval of paid model activation
          </Label>
          <Switch
            id="web-ui-paid-activation"
            aria-describedby="paid-activation-note"
            checked={enabled}
            disabled={saving}
            onCheckedChange={(checked) => void save(checked)}
          />
        </div>
        <p id="paid-activation-note" className="text-xs text-text-muted">
          Machine keys and local machine clients can start metered models or models with unknown
          pricing without a cost prompt. Workflow approvals still require a person.
        </p>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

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

  if (browser)
    return (
      <>
        <PaidActivationSetting />
        <ApiTokensSection />
      </>
    );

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
      <PaidActivationSetting />
      {(view.settings.enabled || view.managedByEnvironment) && <ApiTokensSection />}
      {settingUp && (
        <SignInDialog saved={view.settings} onClose={() => setSettingUp(false)} onSave={save} />
      )}
    </section>
  );
};
