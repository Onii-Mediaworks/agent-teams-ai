/**
 * The web UI's saved settings. Parsing is strict: a file that is not understood
 * leaves the web UI off rather than half-protected.
 */
import { BUILT_IN_ROLES, type Permission, PERMISSIONS, type RoleAssignments } from './roles';

export interface ProxyAuthSettings {
  userHeader: string;
  groupsHeader: string;
  /** The proxy proves itself with this, so a local program cannot pose as it. */
  secretHeader: string;
  secret: string;
}

export interface OidcSettings {
  issuer: string;
  clientId: string;
  clientSecret: string;
  /** This server's public address followed by /login/oidc/callback. */
  redirectUri: string;
  usernameClaim: string;
  groupsClaim: string;
}

export interface LdapSettings {
  url: string;
  /** e.g. uid={user},ou=people,dc=example,dc=org */
  userDnTemplate: string;
  /** Where to look for the user's groups; empty skips groups. */
  groupSearchBase: string;
  /** e.g. (member={dn}) */
  groupFilter: string;
}

export interface WebUiSettings {
  enabled: boolean;
  host: string;
  port: number;
  allowedHosts: string[];
  /** True only by the owner's explicit choice, and only on loopback. */
  noSignIn: boolean;
  /** Direct loopback clients only. Keep remote authentication enabled. */
  allowLocalWithoutSignIn: boolean;
  allowAutomatedPaidActivation: boolean;
  /** User name to password hash. */
  localUsers: Record<string, string>;
  proxy: ProxyAuthSettings | null;
  oidc: OidcSettings | null;
  ldap: LdapSettings | null;
  roles: Record<string, Permission[]>;
  assignments: RoleAssignments;
}

export const DEFAULT_WEB_UI_SETTINGS: WebUiSettings = {
  enabled: false,
  host: '127.0.0.1',
  port: 3470,
  allowedHosts: [],
  noSignIn: false,
  allowLocalWithoutSignIn: false,
  allowAutomatedPaidActivation: false,
  localUsers: {},
  proxy: null,
  oidc: null,
  ldap: null,
  roles: {},
  assignments: { users: {}, groups: {}, fallback: null },
};

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

export function hasSignInMethod(settings: WebUiSettings): boolean {
  return (
    Object.keys(settings.localUsers).length > 0 ||
    settings.proxy !== null ||
    settings.oidc !== null ||
    settings.ldap !== null
  );
}

/** Why the web UI cannot be started with these settings, or null when it can. */
export function webUiProblem(settings: WebUiSettings): string | null {
  const { port, host, allowedHosts, noSignIn, proxy, oidc, ldap } = settings;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return 'Choose a port from 1 to 65535.';
  const local = LOOPBACK.has(host);
  if (!local && allowedHosts.length === 0) {
    return 'List the host names people will use, to listen beyond this computer.';
  }
  if (noSignIn) {
    if (!local || allowedHosts.length > 0) {
      return 'Without sign-in, the web UI can only be used from this computer.';
    }
    return null;
  }
  if (!hasSignInMethod(settings)) return 'Set up a way to sign in.';
  if (proxy && (!proxy.userHeader || !proxy.secretHeader || proxy.secret.length < 16)) {
    return 'Proxy sign-in needs a user header, a secret header and a secret of 16 or more characters.';
  }
  if (oidc) {
    if (!oidc.clientId || !oidc.redirectUri)
      return 'OAuth needs a client ID and a redirect address.';
    if (!isSecureUrl(oidc.issuer, 'https:')) return 'The OAuth issuer must be an https address.';
  }
  if (ldap) {
    if (!isSecureUrl(ldap.url, 'ldaps:')) return 'The LDAP server must be an ldaps address.';
    if (!ldap.userDnTemplate.includes('{user}')) return 'The LDAP user DN must contain {user}.';
  }
  return null;
}

/** Passwords cross this connection, so it is encrypted unless it stays on this computer. */
function isSecureUrl(value: string, secureProtocol: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === secureProtocol || LOOPBACK.has(url.hostname);
  } catch {
    return false;
  }
}

type Fields = Record<string, unknown>;

function fields(value: unknown, what: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${what} must be an object`);
  }
  return value as Fields;
}

function text(value: unknown, what: string, fallback = ''): string {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') throw new Error(`${what} must be text`);
  return value.trim();
}

function textMap(value: unknown, what: string): Record<string, string> {
  const entries = Object.entries(fields(value ?? {}, what));
  return Object.fromEntries(entries.map(([key, item]) => [key, text(item, `${what}.${key}`)]));
}

function textList(value: unknown, what: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${what} must be a list`);
  return value.map((item) => text(item, what)).filter(Boolean);
}

function section<K extends string>(
  value: unknown,
  what: string,
  defaults: Record<K, string>
): Record<K, string> | null {
  if (value === undefined || value === null) return null;
  const source = fields(value, what);
  const entries = Object.entries(defaults) as [K, string][];
  return Object.fromEntries(
    entries.map(([key, fallback]) => [key, text(source[key], `${what}.${key}`, fallback)])
  ) as Record<K, string>;
}

function parseRoles(value: unknown): Record<string, Permission[]> {
  const roles: Record<string, Permission[]> = {};
  for (const [name, list] of Object.entries(fields(value ?? {}, 'roles'))) {
    if (Object.hasOwn(BUILT_IN_ROLES, name)) throw new Error(`roles.${name} is built in`);
    const permissions = textList(list, `roles.${name}`);
    const unknown = permissions.find((item) => !PERMISSIONS.includes(item as Permission));
    if (unknown) throw new Error(`roles.${name} has no permission called ${unknown}`);
    roles[name] = permissions as Permission[];
  }
  return roles;
}

export function parseWebUiSettings(value: unknown): WebUiSettings {
  const source = fields(value, 'web UI settings');
  const assignments = fields(source.assignments ?? {}, 'assignments');
  return {
    enabled: source.enabled === true,
    host: text(source.host, 'host') || DEFAULT_WEB_UI_SETTINGS.host,
    port: typeof source.port === 'number' ? source.port : DEFAULT_WEB_UI_SETTINGS.port,
    allowedHosts: textList(source.allowedHosts, 'allowedHosts').map((name) => name.toLowerCase()),
    noSignIn: source.noSignIn === true,
    allowLocalWithoutSignIn: source.allowLocalWithoutSignIn === true,
    allowAutomatedPaidActivation: source.allowAutomatedPaidActivation === true,
    localUsers: textMap(source.localUsers, 'localUsers'),
    proxy: section(source.proxy, 'proxy', {
      userHeader: 'x-authentik-username',
      groupsHeader: 'x-authentik-groups',
      secretHeader: 'x-agent-teams-proxy-secret',
      secret: '',
    }),
    oidc: section(source.oidc, 'oidc', {
      issuer: '',
      clientId: '',
      clientSecret: '',
      redirectUri: '',
      usernameClaim: 'preferred_username',
      groupsClaim: 'groups',
    }),
    ldap: section(source.ldap, 'ldap', {
      url: '',
      userDnTemplate: '',
      groupSearchBase: '',
      groupFilter: '(member={dn})',
    }),
    roles: parseRoles(source.roles),
    assignments: {
      users: textMap(assignments.users, 'assignments.users'),
      groups: textMap(assignments.groups, 'assignments.groups'),
      fallback: text(assignments.fallback ?? '', 'assignments.fallback') || null,
    },
  };
}
