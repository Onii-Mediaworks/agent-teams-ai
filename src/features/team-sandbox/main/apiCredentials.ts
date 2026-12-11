import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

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
