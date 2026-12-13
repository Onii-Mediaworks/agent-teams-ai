/**
 * API tokens for tools and scripts that cannot sign in through a browser. A token is a bearer
 * credential for the control API only, with exactly the scopes it was given. Approving is not a
 * scope: that stays with a person who signed in.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

import { API_SCOPES, type ApiScope, permissionsForScopes } from './apiPermissions';

import type { Permission } from './roles';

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
  scopes: ApiScope[];
  /** SHA-256 of the secret. The secret itself is shown once and never kept. */
  hash: string;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
}

export type ApiTokenView = Omit<ApiTokenRecord, 'hash'>;

export function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

/** What a token amounts to as permissions. Approve is never among them. */
export function tokenPermissions(scopes: readonly ApiScope[]): ReadonlySet<Permission> {
  return permissionsForScopes(new Set(scopes));
}

export function isApiScope(value: unknown): value is ApiScope {
  return typeof value === 'string' && (API_SCOPES as readonly string[]).includes(value);
}

export function validateNewToken(input: {
  name: unknown;
  scopes: unknown;
  expiresInDays: unknown;
}): {
  name: string;
  scopes: ApiScope[];
  expiresInDays: number | null;
} {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 60) throw new Error('Give the token a name of up to 60 characters.');
  const scopes = Array.isArray(input.scopes) ? [...new Set(input.scopes)] : [];
  if (scopes.length === 0 || !scopes.every(isApiScope)) {
    throw new Error('Choose what the token may do.');
  }
  const days = input.expiresInDays;
  if (days !== null && days !== undefined) {
    if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > MAX_EXPIRY_DAYS) {
      throw new Error(`Expiry must be between 1 and ${MAX_EXPIRY_DAYS} days.`);
    }
  }
  return { name, scopes: scopes as ApiScope[], expiresInDays: days ?? null };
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

export function secretMatches(record: Pick<ApiTokenRecord, 'hash'>, secret: string): boolean {
  const expected = Buffer.from(record.hash, 'hex');
  const actual = Buffer.from(hashSecret(secret), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function isExpired(record: Pick<ApiTokenRecord, 'expiresAt'>, now: number): boolean {
  return record.expiresAt !== null && Date.parse(record.expiresAt) <= now;
}
