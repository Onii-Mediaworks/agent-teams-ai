/** Turns whatever a request carries into a person and their permissions. */
import { OWNER, type Principal, resolvePrincipal } from '../../core/domain/roles';

import { userFromLdap } from './ldapAuth';
import { OidcClient } from './oidcClient';
import { verifyPassword } from './passwords';
import { userFromProxy } from './proxyAuth';
import { type LoginResult, SessionAuth } from './sessionAuth';

import type { WebUiSettings } from '../../core/domain/authSettings';
import type { IncomingHttpHeaders } from 'node:http';

export interface SignInDeps {
  tokenHash?: Buffer;
  settings?: WebUiSettings;
  ldap?: typeof userFromLdap;
  oidc?: OidcClient;
}

export class SignIn {
  readonly sessions: SessionAuth;
  readonly oidc: OidcClient | null;

  constructor(private readonly deps: SignInDeps) {
    this.sessions = new SessionAuth(deps.tokenHash ?? null);
    const oidc = deps.settings?.oidc;
    this.oidc = deps.oidc ?? (oidc ? new OidcClient(oidc) : null);
  }

  get offers(): { token: boolean; password: boolean; oidc: boolean } {
    const { settings, tokenHash } = this.deps;
    const local = Object.keys(settings?.localUsers ?? {}).length > 0;
    return {
      token: Boolean(tokenHash),
      password: local || Boolean(settings?.ldap),
      oidc: this.oidc !== null,
    };
  }

  principalFor(headers: IncomingHttpHeaders): Principal | null {
    const { settings } = this.deps;
    if (settings?.noSignIn) return OWNER('this computer');
    if (settings?.proxy) {
      const user = userFromProxy(settings.proxy, headers);
      if (user) return this.withRole(user);
    }
    return this.sessions.principalOf(headers.cookie);
  }

  /** A local account is checked here only; other names go to the directory. */
  async withPassword(name: string, password: string): Promise<LoginResult> {
    if (this.sessions.isThrottled()) return { status: 'throttled' };
    // Counted before the check, so parallel guesses cannot outrun the limit.
    this.sessions.fail();
    const { settings, ldap = userFromLdap } = this.deps;
    const local = settings?.localUsers ?? {};
    let user: { name: string; groups: string[] } | null = null;
    if (Object.hasOwn(local, name)) {
      if (await verifyPassword(password, local[name])) user = { name, groups: [] };
    } else if (settings?.ldap) {
      user = await ldap(settings.ldap, name, password);
    }
    const principal = user && this.withRole(user);
    if (!principal) return { status: 'denied' };
    this.sessions.forgive();
    return this.sessions.start(principal);
  }

  /** For a user an external provider has already authenticated. */
  admit(user: { name: string; groups: string[] }): LoginResult {
    const principal = this.withRole(user);
    return principal ? this.sessions.start(principal) : { status: 'denied' };
  }

  private withRole(user: { name: string; groups: string[] }): Principal | null {
    const { settings } = this.deps;
    return settings ? resolvePrincipal(user, settings.assignments, settings.roles) : null;
  }
}
