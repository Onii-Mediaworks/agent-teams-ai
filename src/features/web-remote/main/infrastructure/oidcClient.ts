/**
 * OpenID Connect sign-in: authorization code with PKCE. The ID token comes
 * straight from the provider's token endpoint over TLS, which authenticates it
 * (OpenID Connect Core 3.1.3.7), so its claims are checked and not its signature.
 */
import { createHash, randomBytes } from 'node:crypto';

import type { OidcSettings } from '../../core/domain/authSettings';

const ATTEMPT_TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 100;
const REQUEST_TIMEOUT_MS = 15_000;

interface Provider {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
}

export class OidcClient {
  private readonly attempts = new Map<string, { nonce: string; verifier: string; until: number }>();

  constructor(
    private readonly settings: OidcSettings,
    private readonly request: typeof fetch = fetch,
    private readonly now: () => number = Date.now
  ) {}

  /** Where to send the browser, and the value to remember it by. */
  async begin(): Promise<{ url: string; state: string }> {
    const provider = await this.discover();
    const [state, nonce, verifier] = [random(), random(), random()];
    if (this.attempts.size >= MAX_ATTEMPTS) {
      this.attempts.delete(this.attempts.keys().next().value!);
    }
    this.attempts.set(state, { nonce, verifier, until: this.now() + ATTEMPT_TTL_MS });
    const url = new URL(provider.authorization_endpoint);
    const query = {
      response_type: 'code',
      client_id: this.settings.clientId,
      redirect_uri: this.settings.redirectUri,
      scope: 'openid profile email',
      state,
      nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    };
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    return { url: url.toString(), state };
  }

  async finish(code: string, state: string): Promise<{ name: string; groups: string[] }> {
    const attempt = this.attempts.get(state);
    this.attempts.delete(state);
    if (!attempt || attempt.until <= this.now()) throw new Error('This sign-in has expired');

    const provider = await this.discover();
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.settings.redirectUri,
      client_id: this.settings.clientId,
      code_verifier: attempt.verifier,
    });
    if (this.settings.clientSecret) body.set('client_secret', this.settings.clientSecret);
    const response = await this.request(provider.token_endpoint, {
      method: 'POST',
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`The provider refused the sign-in (${response.status})`);
    const { id_token: idToken } = (await response.json()) as { id_token?: unknown };
    const claims = readClaims(idToken);

    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== provider.issuer) throw new Error('The ID token has the wrong issuer');
    if (!audiences.includes(this.settings.clientId)) {
      throw new Error('The ID token is for another application');
    }
    if (typeof claims.exp !== 'number' || claims.exp * 1000 <= this.now()) {
      throw new Error('The ID token has expired');
    }
    if (claims.nonce !== attempt.nonce) throw new Error('The ID token is for another sign-in');

    const name = claims[this.settings.usernameClaim] ?? claims.sub;
    if (typeof name !== 'string' || !name) throw new Error('The ID token names no user');
    const groups = claims[this.settings.groupsClaim];
    return {
      name,
      groups: Array.isArray(groups) ? groups.filter((g): g is string => typeof g === 'string') : [],
    };
  }

  private async discover(): Promise<Provider> {
    const base = this.settings.issuer.replace(/\/$/, '');
    const response = await this.request(`${base}/.well-known/openid-configuration`, {
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Could not reach the provider (${response.status})`);
    const provider = (await response.json()) as Partial<Provider>;
    const { issuer, authorization_endpoint: authorize, token_endpoint: token } = provider;
    if (!issuer || !authorize || !token || issuer.replace(/\/$/, '') !== base) {
      throw new Error('The provider description is incomplete or for another issuer');
    }
    // The client secret and the ID token travel here.
    if (new URL(base).protocol === 'https:' && new URL(token).protocol !== 'https:') {
      throw new Error('The provider token address is not encrypted');
    }
    return { issuer, authorization_endpoint: authorize, token_endpoint: token };
  }
}

const random = (): string => randomBytes(32).toString('base64url');

function readClaims(idToken: unknown): Record<string, unknown> {
  const payload = typeof idToken === 'string' ? idToken.split('.')[1] : undefined;
  if (!payload) throw new Error('The provider sent no ID token');
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
}
