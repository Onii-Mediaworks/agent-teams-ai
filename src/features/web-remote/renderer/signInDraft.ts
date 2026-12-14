/** The sign-in form's state, and its translation to and from saved settings. */
import { DEFAULT_WEB_UI_SETTINGS, type WebUiSettings } from '../contracts';

import type { WebUiSettingsUpdate } from '../contracts';

export const SIGN_IN_METHODS = ['oidc', 'ldap', 'proxy', 'local', 'none'] as const;
export type SignInMethod = (typeof SIGN_IN_METHODS)[number];

export interface SignInDraft {
  method: SignInMethod;
  allowLocalWithoutSignIn: boolean;
  allowAutomatedPaidActivation: boolean;
  port: string;
  host: string;
  allowedHosts: string;
  /** One per line: "name = role" or "group:name = role". */
  roles: string;
  fields: Record<string, string>;
}

const DEFAULTS: Record<string, string> = {
  issuer: '',
  clientId: '',
  clientSecret: '',
  redirectUri: '',
  usernameClaim: 'preferred_username',
  groupsClaim: 'groups',
  url: '',
  userDnTemplate: '',
  groupSearchBase: '',
  groupFilter: '(member={dn})',
  userHeader: 'x-authentik-username',
  groupsHeader: 'x-authentik-groups',
  secretHeader: 'x-agent-teams-proxy-secret',
  secret: '',
  localName: '',
  localPassword: '',
};

function currentMethod(settings: WebUiSettings): SignInMethod {
  if (settings.noSignIn) return 'none';
  if (settings.oidc) return 'oidc';
  if (settings.ldap) return 'ldap';
  if (settings.proxy) return 'proxy';
  return Object.keys(settings.localUsers).length ? 'local' : 'oidc';
}

export function draftFrom(settings: WebUiSettings): SignInDraft {
  const { users, groups } = settings.assignments;
  return {
    method: currentMethod(settings),
    allowLocalWithoutSignIn: settings.allowLocalWithoutSignIn === true,
    allowAutomatedPaidActivation: settings.allowAutomatedPaidActivation === true,
    port: String(settings.port),
    host: settings.host,
    allowedHosts: settings.allowedHosts.join(', '),
    roles: [
      ...Object.entries(users).map(([name, role]) => `${name} = ${role}`),
      ...Object.entries(groups).map(([name, role]) => `group:${name} = ${role}`),
    ].join('\n'),
    fields: { ...DEFAULTS, ...settings.oidc, ...settings.ldap, ...settings.proxy },
  };
}

export function parseRoleLines(text: string): {
  users: Record<string, string>;
  groups: Record<string, string>;
} {
  const users: [string, string][] = [];
  const groups: [string, string][] = [];
  for (const line of text.split('\n')) {
    // The role follows the last "=", because LDAP names may contain it.
    const at = line.lastIndexOf('=');
    const name = line.slice(0, Math.max(at, 0)).trim();
    const role = line.slice(at + 1).trim();
    if (at < 0 || !name || !role) continue;
    if (name.startsWith('group:')) groups.push([name.slice('group:'.length).trim(), role]);
    else users.push([name, role]);
  }
  return { users: Object.fromEntries(users), groups: Object.fromEntries(groups) };
}

/** One sign-in method at a time; combining them is possible in the settings file. */
export function updateFrom(draft: SignInDraft, saved: WebUiSettings): WebUiSettingsUpdate {
  const { method, fields } = draft;
  const pick = <K extends string>(...keys: K[]): Record<K, string> =>
    Object.fromEntries(keys.map((key) => [key, fields[key].trim()])) as Record<K, string>;
  const assigned = parseRoleLines(draft.roles);
  const newName = fields.localName.trim();
  const localUsers = method === 'local' ? { ...saved.localUsers } : {};
  const newPasswords: Record<string, string> = {};
  if (method === 'local' && newName) {
    localUsers[newName] = '';
    newPasswords[newName] = fields.localPassword;
    // The first account would otherwise have no role and be unable to sign in.
    assigned.users[newName] ??= 'owner';
  }
  return {
    newPasswords,
    settings: {
      ...DEFAULT_WEB_UI_SETTINGS,
      enabled: true,
      port: Number(draft.port),
      // Without sign-in it is only ever for this computer.
      host: method === 'none' ? DEFAULT_WEB_UI_SETTINGS.host : draft.host.trim(),
      allowedHosts:
        method === 'none'
          ? []
          : draft.allowedHosts
              .split(',')
              .map((name) => name.trim())
              .filter(Boolean),
      noSignIn: method === 'none',
      allowLocalWithoutSignIn: method !== 'none' && draft.allowLocalWithoutSignIn,
      allowAutomatedPaidActivation: draft.allowAutomatedPaidActivation,
      localUsers,
      oidc:
        method === 'oidc'
          ? pick(
              'issuer',
              'clientId',
              'clientSecret',
              'redirectUri',
              'usernameClaim',
              'groupsClaim'
            )
          : null,
      ldap:
        method === 'ldap' ? pick('url', 'userDnTemplate', 'groupSearchBase', 'groupFilter') : null,
      proxy:
        method === 'proxy' ? pick('userHeader', 'groupsHeader', 'secretHeader', 'secret') : null,
      roles: saved.roles,
      assignments: { ...assigned, fallback: saved.assignments.fallback },
    },
  };
}

/** True when saving would leave nobody able to sign in. */
export function nobodyCanSignIn(update: WebUiSettingsUpdate): boolean {
  const { noSignIn, assignments } = update.settings;
  return (
    !noSignIn &&
    !assignments.fallback &&
    !Object.keys(assignments.users).length &&
    !Object.keys(assignments.groups).length
  );
}
