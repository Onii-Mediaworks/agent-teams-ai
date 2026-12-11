/** Signs in by binding to the directory as the user. */
import { Client } from 'ldapts';

import type { LdapSettings } from '../../core/domain/authSettings';

const TIMEOUT_MS = 10_000;

export interface LdapConnection {
  bind(dn: string, password: string): Promise<void>;
  search(
    base: string,
    options: { scope: 'sub'; filter: string; attributes: string[] }
  ): Promise<{ searchEntries: Record<string, unknown>[] }>;
  unbind(): Promise<void>;
}

const connect = (url: string): LdapConnection =>
  new Client({ url, timeout: TIMEOUT_MS, connectTimeout: TIMEOUT_MS });

/** RFC 4514: characters that would change the meaning of a distinguished name. */
export function escapeDn(value: string): string {
  return value
    .replace(/[\\,+"<>;=\0]/g, (c) => (c === '\0' ? '\\00' : `\\${c}`))
    .replace(/^([ #])/, '\\$1')
    .replace(/ $/, '\\ ');
}

/** RFC 4515: characters that would change the meaning of a search filter. */
export function escapeFilter(value: string): string {
  return value.replace(/[\\*()\0]/g, (c) => `\\${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
}

export async function userFromLdap(
  settings: LdapSettings,
  name: string,
  password: string,
  open: (url: string) => LdapConnection = connect
): Promise<{ name: string; groups: string[] } | null> {
  // Many directories accept a bind with an empty password as anonymous.
  if (!name || !password) return null;
  const dn = settings.userDnTemplate.replaceAll('{user}', () => escapeDn(name));
  const connection = open(settings.url);
  try {
    try {
      await connection.bind(dn, password);
    } catch (error) {
      // 49 is "invalid credentials"; anything else is a fault worth reporting.
      if ((error as { code?: unknown }).code === 49) return null;
      throw error;
    }
    if (!settings.groupSearchBase) return { name, groups: [] };
    const filter = settings.groupFilter
      .replaceAll('{dn}', () => escapeFilter(dn))
      .replaceAll('{user}', () => escapeFilter(name));
    const { searchEntries } = await connection.search(settings.groupSearchBase, {
      scope: 'sub',
      filter,
      attributes: ['cn'],
    });
    const groups = searchEntries
      .flatMap((entry) => entry.cn)
      .filter((cn): cn is string => typeof cn === 'string');
    return { name, groups };
  } finally {
    await connection.unbind().catch(() => undefined);
  }
}
