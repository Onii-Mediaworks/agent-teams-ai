/**
 * Who may use the standalone server. It listens on this machine only unless told
 * otherwise, and does not listen on the network without a password.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

// The name of the variable, not a password.
// eslint-disable-next-line sonarjs/no-hardcoded-passwords
export const PASSWORD_ENV = 'AGENT_TEAMS_SERVER_PASSWORD';
export const OPEN_NETWORK_ENV = 'AGENT_TEAMS_ALLOW_UNAUTHENTICATED_NETWORK';
const MIN_PASSWORD_LENGTH = 12;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export interface ServerAccess {
  host: string;
  password: string | null;
  /** Other web origins the operator lets call the API; '*' means any. */
  origins: readonly string[];
}

export function resolveServerAccess(
  env: Readonly<Record<string, string | undefined>>
): ServerAccess {
  const host = env.HOST || '127.0.0.1';
  const password = env[PASSWORD_ENV] || null;
  if (password && password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`${PASSWORD_ENV} must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (!password && !LOOPBACK.has(host) && env[OPEN_NETWORK_ENV] !== '1') {
    throw new Error(
      `Refusing to listen on ${host} without a password. Set ${PASSWORD_ENV}, ` +
        `or ${OPEN_NETWORK_ENV}=1 if something else already controls access.`
    );
  }
  const origins = (env.CORS_ORIGIN ?? '').split(',').map((origin) => origin.trim());
  return { host, password, origins: origins.filter(Boolean) };
}

export interface RequestHeaders {
  authorization?: string;
  host?: string;
  origin?: string;
}

export function refusal(
  access: ServerAccess,
  headers: RequestHeaders
): { status: 401 | 403; error: string } | null {
  if (access.password) {
    if (!hasPassword(headers.authorization, access.password)) {
      return { status: 401, error: 'A password is required' };
    }
  } else if (LOOPBACK.has(access.host) && !LOOPBACK.has(hostName(headers.host))) {
    // A web page can point its own name at this machine to get past the browser.
    return { status: 403, error: 'Open this server through localhost' };
  }
  if (headers.origin && !isAllowedOrigin(access, headers.origin, headers.host)) {
    return { status: 403, error: 'Requests from other websites are not allowed' };
  }
  return null;
}

function hostName(host = ''): string {
  return host.replace(/:\d+$/, '').toLowerCase();
}

/** Any user name is accepted; only the password matters. */
function hasPassword(authorization: string | undefined, password: string): boolean {
  const encoded = /^Basic (\S+)$/i.exec(authorization ?? '')?.[1];
  if (!encoded) return false;
  const decoded = Buffer.from(encoded, 'base64').toString('utf8');
  const colon = decoded.indexOf(':');
  if (colon < 0) return false;
  const digest = (value: string): Buffer => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(decoded.slice(colon + 1)), digest(password));
}

function isAllowedOrigin(access: ServerAccess, origin: string, host?: string): boolean {
  if (access.origins.includes('*') || access.origins.includes(origin)) return true;
  try {
    return new URL(origin).host === host?.toLowerCase();
  } catch {
    return false;
  }
}
