import { useMemo } from 'react';

import { useAppTranslation } from '@features/localization/renderer';
import { isElectronMode } from '@renderer/api';
import {
  Bell,
  Blocks,
  Cable,
  ClipboardCheck,
  Globe,
  Palette,
  Plug,
  Settings,
  Wrench,
} from 'lucide-react';

import type { LucideIcon } from 'lucide-react';

export type SettingsSection =
  | 'general'
  | 'appearance'
  | 'connection'
  | 'providers'
  | 'externalAgentConnection'
  | 'integrations'
  | 'remoteAccess'
  | 'notifications'
  | 'reviewFlow'
  | 'advanced';

interface SettingsTabsProps {
  activeSection: SettingsSection;
  onSectionChange: (section: SettingsSection) => void;
}

interface SectionConfig {
  id: SettingsSection;
  labelKey:
    | 'general.appearance.title'
    | 'tabs.advanced.label'
    | 'runtimeProvider.tabs.providers'
    | 'tabs.general.label'
    | 'tabs.notifications.label'
    | 'tabs.reviewFlow.label'
    | 'general.externalAgentConnection.title'
    | 'integrations.title'
    | 'webUi.title';
  icon: LucideIcon;
  electronOnly?: boolean;
}

interface GroupConfig {
  id: 'app' | 'agents' | 'access' | 'system';
  sections: SectionConfig[];
}

const groups: GroupConfig[] = [
  {
    id: 'app',
    sections: [
      { id: 'general', labelKey: 'tabs.general.label', icon: Settings },
      { id: 'appearance', labelKey: 'general.appearance.title', icon: Palette },
      { id: 'notifications', labelKey: 'tabs.notifications.label', icon: Bell },
    ],
  },
  {
    id: 'agents',
    sections: [
      {
        id: 'providers',
        labelKey: 'runtimeProvider.tabs.providers',
        icon: Plug,
        electronOnly: true,
      },
      {
        id: 'reviewFlow',
        labelKey: 'tabs.reviewFlow.label',
        icon: ClipboardCheck,
        electronOnly: true,
      },
      { id: 'integrations', labelKey: 'integrations.title', icon: Blocks, electronOnly: true },
      {
        id: 'externalAgentConnection',
        labelKey: 'general.externalAgentConnection.title',
        icon: Cable,
        electronOnly: true,
      },
    ],
  },
  {
    id: 'access',
    // Sign-in can only be managed from the desktop app.
    sections: [{ id: 'remoteAccess', labelKey: 'webUi.title', icon: Globe, electronOnly: true }],
  },
  {
    id: 'system',
    sections: [{ id: 'advanced', labelKey: 'tabs.advanced.label', icon: Wrench }],
  },
];

export const SettingsTabs = ({
  activeSection,
  onSectionChange,
}: Readonly<SettingsTabsProps>): React.JSX.Element => {
  const { t } = useAppTranslation('settings');
  const isElectron = useMemo(() => isElectronMode(), []);

  return (
    <nav
      aria-label={t('view.title')}
      className="flex min-h-0 w-48 shrink-0 flex-col gap-1 overflow-y-auto overscroll-contain border-e border-border p-3 max-sm:w-36 max-sm:p-2"
    >
      {groups.map((group) => {
        const visible = group.sections.filter((section) => !section.electronOnly || isElectron);
        if (visible.length === 0) return null;
        const headingId = `settings-group-${group.id}`;
        return (
          <div
            key={group.id}
            role="group"
            aria-labelledby={headingId}
            className="flex flex-col gap-1"
          >
            <p
              id={headingId}
              className="px-3 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]"
            >
              {t(`tabs.groups.${group.id}`)}
            </p>
            {visible.map((section) => {
              const Icon = section.icon;
              const isActive = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  data-testid={`settings-nav-${section.id}`}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onSectionChange(section.id)}
                  className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-start text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--color-border-emphasis)] ${
                    isActive
                      ? 'bg-[var(--color-surface-raised)] text-[var(--color-text)]'
                      : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-text)]'
                  }`}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">{t(section.labelKey)}</span>
                </button>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
};
