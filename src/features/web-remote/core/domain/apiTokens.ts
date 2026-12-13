/**
 * API tokens, in two kinds.
 *  - machine: for tools and scripts. Exactly the scopes it was given, and never approve: a
 *    machine is not a person who can decide.
 *  - user: acts as one named person with one role (viewer, member, operator or owner). It is an
 *    authenticated human surface, so it can approve and administer as far as that role can. It
 *    is made by a person at the desktop, and acts under that person's name.
 */
import { API_SCOPES, type ApiScope, permissionsForScopes } from './apiPermissions';
import { BUILT_IN_ROLES, type Permission, type Principal } from './roles';

export const USER_TOKEN_ROLES = ['viewer', 'member', 'operator', 'owner'] as const;
export type UserTokenRole = (typeof USER_TOKEN_ROLES)[number];
export type ApiTokenKind = 'machine' | 'user';

export { API_SCOPES, type ApiScope };

/** Scopes that let a token change settings or act on the whole app. */
export const POWERFUL_SCOPES: readonly ApiScope[] = [
  'admin:config',
  'admin:notifications',
  'admin:other',
];

export const TOKEN_PREFIX = 'atk';
export const MAX_TOKENS = 50;
export const MAX_EXPIRY_DAYS = 365;

export interface ApiTokenRecord {
  id: string;
  name: string;
  kind: ApiTokenKind;
  /** Machine tokens: exactly what they may do. Empty for user tokens. */
  scopes: ApiScope[];
  /** User tokens: the person the token acts as, and the role it has. Null for machine tokens. */
  user: string | null;
  role: UserTokenRole | null;
  /** SHA-256 of the secret. The secret itself is shown once and never kept. */
  hash: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
}

export type ApiTokenView = Omit<ApiTokenRecord, 'hash'>;

/** What a machine token amounts to as permissions. Approve is never among them. */
export function tokenPermissions(scopes: readonly ApiScope[]): ReadonlySet<Permission> {
  return permissionsForScopes(new Set(scopes));
}

export function isUserTokenRole(value: unknown): value is UserTokenRole {
  return typeof value === 'string' && (USER_TOKEN_ROLES as readonly string[]).includes(value);
}

/** Who a valid token is, for the rest of the server. */
export function principalForToken(record: ApiTokenRecord): Principal {
  if (record.kind === 'user' && record.role && record.user) {
    return {
      name: `user:${record.user}`,
      permissions: new Set<Permission>(BUILT_IN_ROLES[record.role] ?? []),
    };
  }
  return {
    name: `machine:${record.name}`,
    permissions: tokenPermissions(record.scopes),
    scopes: new Set(record.scopes),
  };
}

export function isApiScope(value: unknown): value is ApiScope {
  return typeof value === 'string' && (API_SCOPES as readonly string[]).includes(value);
}

export type ValidNewToken =
  | { kind: 'machine'; name: string; scopes: ApiScope[]; expiresInDays: number | null }
  | { kind: 'user'; name: string; user: string; role: UserTokenRole; expiresInDays: number | null };

export function validateNewToken(input: {
  kind?: unknown;
  name: unknown;
  scopes?: unknown;
  user?: unknown;
  role?: unknown;
  expiresInDays: unknown;
}): ValidNewToken {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 60) throw new Error('Give the token a name of up to 60 characters.');
  const days = input.expiresInDays;
  if (days !== null && days !== undefined) {
    if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > MAX_EXPIRY_DAYS) {
      throw new Error(`Expiry must be between 1 and ${MAX_EXPIRY_DAYS} days.`);
    }
  }
  const expiresInDays = days ?? null;
  if (input.kind === 'user') {
    const user = typeof input.user === 'string' ? input.user.trim() : '';
    if (!user || user.length > 60) throw new Error('Say which user this token acts as.');
    if (!isUserTokenRole(input.role)) throw new Error('Choose a role for the user.');
    return { kind: 'user', name, user, role: input.role, expiresInDays };
  }
  const scopes = Array.isArray(input.scopes) ? [...new Set(input.scopes)] : [];
  if (scopes.length === 0 || !scopes.every(isApiScope)) {
    throw new Error('Choose what the token may do.');
  }
  return { kind: 'machine', name, scopes: scopes as ApiScope[], expiresInDays };
}

/** `atk_<id>.<secret>`: the id finds the record, the secret proves it. */
export function formatToken(id: string, secret: string): string {
  return `${TOKEN_PREFIX}_${id}.${secret}`;
}

export function parseBearer(header: string | undefined): { id: string; secret: string } | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!match) return null;
  const token = /^atk_([A-Za-z0-9]{8,32})\.([A-Za-z0-9_-]{32,128})$/.exec(match[1]);
  return token ? { id: token[1], secret: token[2] } : null;
}

export function isExpired(record: Pick<ApiTokenRecord, 'expiresAt'>, now: number): boolean {
  return record.expiresAt !== null && Date.parse(record.expiresAt) <= now;
}
