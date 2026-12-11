import { useState } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { Input } from '@renderer/components/ui/input';
import { Label } from '@renderer/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@renderer/components/ui/select';

import { FormDialog } from './FormDialog';

import type { PipelineConnectionUpdate, PipelineConnectorInfo } from '../contracts';

interface ConnectionDialogProps {
  connectors: PipelineConnectorInfo[];
  /** The connection being changed, or nothing for a new one. */
  saved?: Omit<PipelineConnectionUpdate, 'credential'>;
  onClose: () => void;
  onSave: (update: PipelineConnectionUpdate) => Promise<void>;
}

export const ConnectionDialog = ({
  connectors,
  saved,
  onClose,
  onSave,
}: ConnectionDialogProps): React.JSX.Element => {
  const { t } = useAppTranslation('settings');
  const first = connectors[0];
  const [draft, setDraft] = useState<PipelineConnectionUpdate>(() => ({
    kind: first?.kind ?? 'github',
    name: first?.label ?? '',
    apiUrl: first?.defaultApiUrl ?? '',
    ...saved,
    credential: '',
  }));

  const chooseKind = (kind: string): void => {
    const chosen = connectors.find((item) => item.kind === kind);
    setDraft((current) => ({
      ...current,
      kind,
      name: chosen?.label ?? current.name,
      apiUrl: chosen?.defaultApiUrl ?? '',
    }));
  };

  return (
    <FormDialog
      title={saved ? t('integrations.editConnection') : t('integrations.addConnection')}
      description={t('integrations.connectionHelp')}
      onClose={onClose}
      onSave={() => onSave(draft)}
    >
      {!saved && (
        <div className="flex flex-col gap-1">
          <Label htmlFor="integration-kind">{t('integrations.system')}</Label>
          <Select value={draft.kind} onValueChange={chooseKind}>
            <SelectTrigger id="integration-kind">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {connectors.map((item) => (
                <SelectItem key={item.kind} value={item.kind}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <Label htmlFor="integration-name">{t('integrations.name')}</Label>
        <Input
          id="integration-name"
          value={draft.name}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="integration-address">{t('integrations.address')}</Label>
        <Input
          id="integration-address"
          value={draft.apiUrl}
          placeholder="https://"
          onChange={(event) => setDraft({ ...draft, apiUrl: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="integration-token">{t('integrations.token')}</Label>
        <Input
          id="integration-token"
          type="password"
          autoComplete="off"
          value={draft.credential}
          onChange={(event) => setDraft({ ...draft, credential: event.target.value })}
        />
        {saved && <p className="text-xs text-text-muted">{t('integrations.keepToken')}</p>}
      </div>
    </FormDialog>
  );
};
