import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import {
  DEFAULT_WEB_UI_SETTINGS,
  parseWebUiSettings,
  type WebUiSettings,
} from '../../core/domain/authSettings';

import { hashPassword, MIN_PASSWORD_LENGTH } from './passwords';

import type { WebUiSettingsUpdate } from '../../contracts/settings';

export async function loadSettings(file: string): Promise<WebUiSettings> {
  let content: string;
  try {
    content = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return DEFAULT_WEB_UI_SETTINGS;
    throw error;
  }
  return parseWebUiSettings(JSON.parse(content));
}

export async function saveSettings(file: string, settings: WebUiSettings): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.tmp`;
  await writeFile(temporary, JSON.stringify(settings, null, 2), { mode: 0o600 });
  await rename(temporary, file);
}

/** What the settings screen may see. */
export function withoutSecrets(settings: WebUiSettings): WebUiSettings {
  const { localUsers, proxy, oidc } = settings;
  return {
    ...settings,
    localUsers: Object.fromEntries(Object.keys(localUsers).map((name) => [name, ''])),
    proxy: proxy && { ...proxy, secret: '' },
    oidc: oidc && { ...oidc, clientSecret: '' },
  };
}

/** Fills the blanks in an update from what is saved, and hashes new passwords. */
export async function applyUpdate(
  saved: WebUiSettings,
  update: WebUiSettingsUpdate
): Promise<WebUiSettings> {
  const next = parseWebUiSettings(update.settings);
  const localUsers: Record<string, string> = {};
  for (const name of Object.keys(next.localUsers)) {
    const password = Object.hasOwn(update.newPasswords, name) ? update.newPasswords[name] : '';
    if (password) {
      if (password.length < MIN_PASSWORD_LENGTH) {
        throw new Error(`Passwords need at least ${MIN_PASSWORD_LENGTH} characters.`);
      }
      localUsers[name] = await hashPassword(password);
    } else if (Object.hasOwn(saved.localUsers, name)) {
      localUsers[name] = saved.localUsers[name];
    } else {
      throw new Error(`Set a password for ${name}.`);
    }
  }
  return {
    ...next,
    localUsers,
    proxy: next.proxy && {
      ...next.proxy,
      secret: next.proxy.secret || (saved.proxy?.secret ?? ''),
    },
    oidc: next.oidc && {
      ...next.oidc,
      clientSecret: next.oidc.clientSecret || (saved.oidc?.clientSecret ?? ''),
    },
  };
}
