/**
 * API tokens, in two kinds.
 *  - machine: for tools and scripts. Exactly the scopes it was given, and never approve: a
 *    machine is not a person who can decide.
 *  - user: acts as one named person with one role (viewer, member, operator or owner). Approvals require a signed-in human session.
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
  /** Who made the token. Nobody can give a token more than their own account has. */
  createdBy: string;
  issuer?: 'desktop' | 'local' | 'external';
  teamName?: string;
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
      permissions: new Set<Permission>(
        (BUILT_IN_ROLES[record.role] ?? []).filter((permission) => permission !== 'approve')
      ),
      viaToken: true,
      tokenId: record.id,
    };
  }
  return {
    name: `machine:${record.name}`,
    permissions: tokenPermissions(record.scopes),
    scopes: new Set(record.scopes),
    ...(record.teamName ? { teamName: record.teamName } : {}),
    viaToken: true,
    tokenId: record.id,
  };
}

export function isApiScope(value: unknown): value is ApiScope {
  return typeof value === 'string' && (API_SCOPES as readonly string[]).includes(value);
}

export type ValidNewToken =
  | {
      kind: 'machine';
      teamName?: string;
      name: string;
      scopes: ApiScope[];
      expiresInDays: number | null;
    }
  | { kind: 'user'; name: string; user: string; role: UserTokenRole; expiresInDays: number | null };

export function validateNewToken(input: {
  kind?: unknown;
  teamName?: unknown;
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
  if (input.kind !== undefined && input.kind !== 'machine' && input.kind !== 'user')
    throw new Error('Choose a token type.');
  if (input.kind === 'user') {
    if (input.teamName !== undefined)
      throw new Error('Only machine tokens can be limited to a team.');
    const user = typeof input.user === 'string' ? input.user.trim() : '';
    if (!user || user.length > 60) throw new Error('Say which user this token acts as.');
    if (!isUserTokenRole(input.role)) throw new Error('Choose a role for the user.');
    return { kind: 'user', name, user, role: input.role, expiresInDays };
  }
  const scopes = Array.isArray(input.scopes) ? [...new Set(input.scopes)] : [];
  if (scopes.length === 0 || !scopes.every(isApiScope)) {
    throw new Error('Choose what the token may do.');
  }
  if (input.teamName !== undefined) {
    if (!validTeamBinding(input.teamName) || scopes.some((scope) => scope.startsWith('admin:')))
      throw new Error('Use one valid team name and non-administrative scopes.');
    return { kind: 'machine', name, scopes, expiresInDays, teamName: input.teamName };
  }
  return { kind: 'machine', name, scopes, expiresInDays };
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

export function validTeamBinding(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,127}$/.test(value);
}

export function isExpired(record: Pick<ApiTokenRecord, 'expiresAt'>, now: number): boolean {
  if (record.expiresAt === null) return false;
  const expiresAt = Date.parse(record.expiresAt);
  return Number.isNaN(expiresAt) || Number.isNaN(now) || expiresAt <= now;
}

/** The permission a scope needs its creator to have. */
const PERMISSION_FOR_SCOPE: Readonly<Record<ApiScope, Permission>> = {
  read: 'view',
  work: 'work',
  'teams:operate': 'operate',
  'admin:config': 'admin',
  'admin:notifications': 'admin',
  'admin:other': 'admin',
};

/** What a new token would be able to do, as permissions of the person who makes it. */
export function permissionsRequestedBy(
  valid: { kind: 'user'; role: UserTokenRole } | { kind: 'machine'; scopes: ApiScope[] }
): ReadonlySet<Permission> {
  if (valid.kind === 'user') return new Set<Permission>(BUILT_IN_ROLES[valid.role] ?? []);
  return new Set(valid.scopes.map((scope) => PERMISSION_FOR_SCOPE[scope]));
}

/**
 * A person cannot make a token that can do more than they can. This holds for both kinds, and
 * for approve as well as the rest.
 */
export function assertWithinCreator(creator: Principal, valid: ValidNewToken): void {
  const missing = [...permissionsRequestedBy(valid)].filter(
    (permission) => !creator.permissions.has(permission)
  );
  if (missing.length > 0) {
    throw new Error(
      `Your account cannot give a token these permissions: ${missing.join(', ')}. A token can never do more than the person who makes it.`
    );
  }
}

/** Who may see or revoke a token: its maker, or anyone with admin. */
export function mayManageToken(
  creator: Principal,
  record: Pick<ApiTokenRecord, 'createdBy' | 'issuer'>
): boolean {
  return (
    creator.permissions.has('admin') ||
    (record.createdBy === creator.name && (creator.source ?? 'desktop') === record.issuer)
  );
}
