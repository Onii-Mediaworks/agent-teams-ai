import { useAppTranslation } from '@features/localization/renderer';
import { failureClassFromText } from '@features/team-runtime-recovery/renderer';

import { getProvisioningFailureHint } from './ProvisioningProviderStatusList';

import type { ProvisioningProviderCheck } from './provisioningProviderChecks';

/**
 * What a failed launch check means and what to do about it: the kind of failure first
 * (connection, sign-in, usage limit, setup, app fault), then the specific hint.
 */
export const FailureNote = ({
  message,
  checks,
}: {
  message: string | null | undefined;
  checks: ProvisioningProviderCheck[];
}): React.JSX.Element => {
  const { t } = useAppTranslation('team');
  const failureClass = failureClassFromText(
    [message ?? '', ...checks.flatMap((check) => check.details)].join('\n')
  );
  return (
    <div className="min-w-0 space-y-0.5 text-[11px] text-[var(--color-text-muted)]">
      {failureClass !== 'unknown' && (
        <p>
          <span className="font-medium text-[var(--color-text-secondary)]">
            {t(`provisioning.providerStatus.failureClass.${failureClass}.title`)}.
          </span>{' '}
          {t(`provisioning.providerStatus.failureClass.${failureClass}.action`)}
        </p>
      )}
      <p>{getProvisioningFailureHint(message, checks, t)}</p>
    </div>
  );
};
