import { permissionsRequestedBy, type ApiTokenRecord } from './apiTokens';
import { resolvePrincipal } from './roles';

import type { WebUiSettings } from './authSettings';
import type { Principal } from './roles';

// Group assertions are valid at sign-in. A bearer request has no fresh directory assertion.
// Require a named assignment for external delegation instead of guessing group membership.
function account(
  settings: WebUiSettings | undefined,
  name: string,
  local: boolean
): Principal | null {
  if (!settings || settings.noSignIn) return null;
  if (local) {
    if (!Object.hasOwn(settings.localUsers, name)) return null;
  } else if (
    !(settings.oidc || settings.ldap || settings.proxy) ||
    !Object.hasOwn(settings.assignments.users, name)
  )
    return null;
  return resolvePrincipal({ name }, settings.assignments, settings.roles);
}

export function permitsToken(record: ApiTokenRecord, settings?: WebUiSettings): boolean {
  if (record.kind === 'user' && (!record.role || !record.user)) return false;
  const required =
    record.kind === 'user' && record.role
      ? permissionsRequestedBy({ kind: 'user', role: record.role })
      : permissionsRequestedBy({ kind: 'machine', scopes: record.scopes });
  const covers = (person: Principal | null): boolean =>
    !!person && [...required].every((p) => person.permissions.has(p));
  if (record.issuer === 'desktop') {
    // Desktop service accounts can be independent of the login directory. If the
    // named user is managed by the directory, respect its effective ceiling too.
    if (record.kind === 'machine' || !settings) return true;
    return (
      !!record.user &&
      covers(account(settings, record.user, Object.hasOwn(settings.localUsers, record.user)))
    );
  }
  if (record.issuer !== 'local' && record.issuer !== 'external') return false;
  if (record.kind === 'user' && record.user !== record.createdBy) return false;
  return covers(account(settings, record.createdBy, record.issuer === 'local'));
}
