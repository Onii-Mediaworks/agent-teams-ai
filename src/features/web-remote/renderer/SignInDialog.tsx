import { useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { Button } from '@renderer/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@renderer/components/ui/dialog';
import { Input } from '@renderer/components/ui/input';
import { Label } from '@renderer/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@renderer/components/ui/select';
import { Switch } from '@renderer/components/ui/switch';
import { Textarea } from '@renderer/components/ui/textarea';

import {
  draftFrom,
  nobodyCanSignIn,
  SIGN_IN_METHODS,
  type SignInMethod,
  updateFrom,
} from './signInDraft';

import type { WebUiSettings, WebUiSettingsUpdate } from '../contracts';

const FIELDS = {
  oidc: ['issuer', 'clientId', 'clientSecret', 'redirectUri', 'usernameClaim', 'groupsClaim'],
  ldap: ['url', 'userDnTemplate', 'groupSearchBase', 'groupFilter'],
  proxy: ['userHeader', 'groupsHeader', 'secretHeader', 'secret'],
  local: ['localName', 'localPassword'],
  none: [],
} as const;

const SECRET_FIELDS = new Set<string>(['clientSecret', 'secret', 'localPassword']);

interface SignInDialogProps {
  saved: WebUiSettings;
  onClose: () => void;
  onSave: (update: WebUiSettingsUpdate) => Promise<void>;
}

export const SignInDialog = ({ saved, onClose, onSave }: SignInDialogProps): React.JSX.Element => {
  const { t } = useAppTranslation('settings');
  const [draft, setDraft] = useState(() => draftFrom(saved));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const update = updateFrom(draft, saved);
    if (nobodyCanSignIn(update)) {
      setError(t('webUi.needRole'));
      return;
    }
    setSaving(true);
    try {
      await onSave(update);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setSaving(false);
    }
  };

  const input = (key: 'port' | 'host' | 'allowedHosts'): React.JSX.Element => (
    <div className="space-y-1">
      <Label htmlFor={`web-ui-${key}`}>{t(`webUi.field.${key}`)}</Label>
      <Input
        id={`web-ui-${key}`}
        value={draft[key]}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
      />
    </div>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('webUi.setupTitle')}</DialogTitle>
          <DialogDescription>{t('webUi.setupDescription')}</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(event) => void submit(event)}>
          <div className="space-y-1">
            <Label htmlFor="web-ui-method">{t('webUi.method')}</Label>
            <Select
              value={draft.method}
              onValueChange={(method) => setDraft({ ...draft, method: method as SignInMethod })}
            >
              <SelectTrigger id="web-ui-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SIGN_IN_METHODS.map((method) => (
                  <SelectItem key={method} value={method}>
                    {t(`webUi.methods.${method}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {draft.method !== 'none' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="web-ui-local-access">Allow local clients without sign-in</Label>
                <Switch
                  id="web-ui-local-access"
                  aria-describedby="local-access-note"
                  checked={draft.allowLocalWithoutSignIn}
                  onCheckedChange={(checked) =>
                    setDraft({ ...draft, allowLocalWithoutSignIn: checked })
                  }
                />
              </div>
              <p
                id="local-access-note"
                className={
                  draft.allowLocalWithoutSignIn
                    ? 'text-xs text-amber-400'
                    : 'text-xs text-text-muted'
                }
              >
                Any process reaching this computer’s loopback port gets full machine access across
                all teams, including administration and paid launches. Local clients cannot answer
                approvals.
              </p>
            </div>
          )}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="web-ui-paid-activation">
                Allow automated approval of paid model activation
              </Label>
              <Switch
                id="web-ui-paid-activation"
                aria-describedby="paid-activation-note"
                checked={draft.allowAutomatedPaidActivation}
                onCheckedChange={(checked) =>
                  setDraft({ ...draft, allowAutomatedPaidActivation: checked })
                }
              />
            </div>
            <p id="paid-activation-note" className="text-xs text-text-muted">
              Machine keys and local machine clients can start metered models or models with unknown
              pricing without a cost prompt. Workflow approvals still require a person.
            </p>
          </div>
          {draft.method === 'none' && (
            <p className="text-sm text-amber-400">{t('webUi.noneWarning')}</p>
          )}
          {FIELDS[draft.method].map((key) => (
            <div key={key} className="space-y-1">
              <Label htmlFor={`web-ui-${key}`}>{t(`webUi.field.${key}`)}</Label>
              <Input
                id={`web-ui-${key}`}
                type={SECRET_FIELDS.has(key) ? 'password' : 'text'}
                autoComplete={SECRET_FIELDS.has(key) ? 'new-password' : 'off'}
                value={draft.fields[key]}
                onChange={(e) =>
                  setDraft({ ...draft, fields: { ...draft.fields, [key]: e.target.value } })
                }
              />
            </div>
          ))}
          {draft.method !== 'none' && (
            <div className="space-y-1">
              <Label htmlFor="web-ui-roles">{t('webUi.roles')}</Label>
              <Textarea
                id="web-ui-roles"
                rows={3}
                placeholder={'alice = owner\ngroup:staff = member'}
                value={draft.roles}
                onChange={(e) => setDraft({ ...draft, roles: e.target.value })}
              />
              <p className="text-xs text-text-muted">{t('webUi.rolesHelp')}</p>
            </div>
          )}
          {input('port')}
          {draft.method !== 'none' && (
            <>
              {input('host')}
              {input('allowedHosts')}
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('webUi.cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              {t('webUi.turnOn')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
