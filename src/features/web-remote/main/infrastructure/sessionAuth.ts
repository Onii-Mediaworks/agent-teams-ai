import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { OWNER, type Principal } from '../../core/domain/roles';

const SESSION_TTL_MS = 12 * 60 * 60_000;
const FAILURE_WINDOW_MS = 60_000;
const MAX_FAILURES_PER_WINDOW = 10;

export const SESSION_COOKIE = 'agent_teams_session';

export type LoginResult =
  | { status: 'ok'; sessionId: string }
  | { status: 'denied' }
  | { status: 'throttled' };

/** In-memory sessions: restarting the app signs everyone out. */
export class SessionAuth {
  private readonly sessions = new Map<string, { principal: Principal; expiresAt: number }>();
  private failures: number[] = [];

  constructor(
    private readonly tokenHash: Buffer | null,
    private readonly now: () => number = Date.now
  ) {}

  /** Sign in with the access token, which makes the caller the owner. */
  login(token: unknown): LoginResult {
    if (this.isThrottled()) return { status: 'throttled' };
    const given = createHash('sha256')
      .update(typeof token === 'string' ? token : '')
      .digest();
    if (!this.tokenHash || typeof token !== 'string' || !timingSafeEqual(given, this.tokenHash)) {
      return this.fail();
    }
    return this.start({ ...OWNER('access token'), source: 'bootstrap' });
  }

  isThrottled(): boolean {
    const now = this.now();
    this.failures = this.failures.filter((at) => now - at < FAILURE_WINDOW_MS);
    return this.failures.length >= MAX_FAILURES_PER_WINDOW;
  }

  fail(): LoginResult {
    this.failures.push(this.now());
    return { status: 'denied' };
  }

  /** Takes back the failure counted for an attempt that turned out right. */
  forgive(): void {
    this.failures.pop();
  }

  start(principal: Principal): LoginResult {
    const sessionId = randomBytes(32).toString('base64url');
    this.sessions.set(sessionId, { principal, expiresAt: this.now() + SESSION_TTL_MS });
    return { status: 'ok', sessionId };
  }

  /** True for a live session; use extends it. */
  accept(cookieHeader: string | undefined): boolean {
    return this.principalOf(cookieHeader) !== null;
  }

  principalOf(cookieHeader: string | undefined): Principal | null {
    const sessionId = readCookie(cookieHeader, SESSION_COOKIE);
    const session = sessionId ? this.sessions.get(sessionId) : undefined;
    if (!sessionId || !session || session.expiresAt <= this.now()) {
      if (sessionId) this.sessions.delete(sessionId);
      return null;
    }
    session.expiresAt = this.now() + SESSION_TTL_MS;
    return session.principal;
  }

  logout(cookieHeader: string | undefined): void {
    const sessionId = readCookie(cookieHeader, SESSION_COOKIE);
    if (sessionId) this.sessions.delete(sessionId);
  }
}

export function readCookie(cookieHeader: string | undefined, wanted: string): string | null {
  for (const part of cookieHeader?.split(';') ?? []) {
    const [name, value] = part.trim().split('=', 2);
    if (name === wanted && value) return value;
  }
  return null;
}
