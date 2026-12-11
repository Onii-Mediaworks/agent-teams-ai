import type { WebUiSettings } from '../core/domain/authSettings';

/** Deliberately outside the remote channel list: sign-in is set up at the desktop only. */
export const WEB_UI_SETTINGS_CHANNELS = {
  get: 'webUiSettings:get',
  save: 'webUiSettings:save',
} as const;

export interface WebUiSettingsView {
  /** Password hashes and secrets are blank. */
  settings: WebUiSettings;
  /** Environment variables decide, so changes here would have no effect. */
  managedByEnvironment: boolean;
  /** Where it is listening, or null when it is not running. */
  address: string | null;
  /** Why it is not running although it should be. */
  error: string | null;
}

export interface WebUiSettingsUpdate {
  /** A blank secret keeps the saved one. */
  settings: WebUiSettings;
  /** Passwords being set, by user name. */
  newPasswords: Record<string, string>;
}

export interface WebUiSettingsApi {
  get: () => Promise<WebUiSettingsView>;
  save: (update: WebUiSettingsUpdate) => Promise<WebUiSettingsView>;
}
