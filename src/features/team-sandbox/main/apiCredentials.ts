import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { setTimeout } from 'node:timers';

/** New on every start of the app, so a team's token dies with the run. */
const key = randomBytes(32);
const PREFIX = 'team';

function signature(encodedTeam: string): string {
  return createHmac('sha256', key).update(encodedTeam).digest('base64url');
}

export function sameSecret(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function issueTeamToken(teamName: string): string {
  const encoded = Buffer.from(teamName).toString('base64url');
  return `${PREFIX}.${encoded}.${signature(encoded)}`;
}

/** The team a token was issued to, or null when this app did not issue it. */
export function teamOfToken(token: string): string | null {
  const [prefix, encoded, signed, ...rest] = token.split('.');
  if (prefix !== PREFIX || !encoded || !signed || rest.length > 0) return null;
  return sameSecret(signed, signature(encoded))
    ? Buffer.from(encoded, 'base64url').toString()
    : null;
}

// The web server and control server run in the same process. Bind a single-use
// ticket to the authorized HTTP call instead of forwarding a browser secret.
const pending = new Map<string, { method: string; url: string; until: number }>();
export function issueProxyTicket(method: string, url: string): string {
  const token = randomBytes(32).toString('base64url');
  pending.set(token, { method, url, until: Date.now() + 10000 });
  setTimeout(() => pending.delete(token), 10000).unref();
  return token;
}

export function consumeProxyTicket(token: string, method: string, url: string): boolean {
  const ticket = pending.get(token);
  if (!ticket) return false;
  pending.delete(token);
  return ticket.until > Date.now() && ticket.method === method && ticket.url === url;
}
