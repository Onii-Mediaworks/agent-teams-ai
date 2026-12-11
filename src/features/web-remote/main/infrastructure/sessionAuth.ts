import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const SESSION_TTL_MS = 12 * 60 * 60_000;
const FAILURE_WINDOW_MS = 60_000;
const MAX_FAILURES_PER_WINDOW = 10;

export const SESSION_COOKIE = 'agent_teams_session';

export type LoginResult =
  | { status: 'ok'; sessionId: string }
  | { status: 'denied' }
  | { status: 'throttled' };

/** Token login with in-memory sessions: restarting the app signs everyone out. */
export class SessionAuth {
  private readonly sessions = new Map<string, number>();
  private failures: number[] = [];

  constructor(
    private readonly tokenHash: Buffer,
    private readonly now: () => number = Date.now
  ) {}

  login(token: unknown): LoginResult {
    const now = this.now();
    this.failures = this.failures.filter((at) => now - at < FAILURE_WINDOW_MS);
    if (this.failures.length >= MAX_FAILURES_PER_WINDOW) return { status: 'throttled' };

    const given = createHash('sha256')
      .update(typeof token === 'string' ? token : '')
      .digest();
    if (typeof token !== 'string' || !timingSafeEqual(given, this.tokenHash)) {
      this.failures.push(now);
      return { status: 'denied' };
    }
    const sessionId = randomBytes(32).toString('base64url');
    this.sessions.set(sessionId, now + SESSION_TTL_MS);
    return { status: 'ok', sessionId };
  }

  /** True for a live session; use extends it. */
  accept(cookieHeader: string | undefined): boolean {
    const sessionId = readSessionCookie(cookieHeader);
    if (!sessionId) return false;
    const expiresAt = this.sessions.get(sessionId);
    if (expiresAt === undefined || expiresAt <= this.now()) {
      this.sessions.delete(sessionId);
      return false;
    }
    this.sessions.set(sessionId, this.now() + SESSION_TTL_MS);
    return true;
  }

  logout(cookieHeader: string | undefined): void {
    const sessionId = readSessionCookie(cookieHeader);
    if (sessionId) this.sessions.delete(sessionId);
  }
}

function readSessionCookie(cookieHeader: string | undefined): string | null {
  for (const part of cookieHeader?.split(';') ?? []) {
    const [name, value] = part.trim().split('=', 2);
    if (name === SESSION_COOKIE && value) return value;
  }
  return null;
}
