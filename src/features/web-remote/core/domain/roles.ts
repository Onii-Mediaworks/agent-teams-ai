/**
 * Who may do what in the web UI. A role is a set of permissions; roles are given
 * to users, or to groups the sign-in backend reports. Nothing is granted by default.
 */
export const PERMISSIONS = ['view', 'work', 'approve', 'operate', 'admin'] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const BUILT_IN_ROLES: Readonly<Record<string, readonly Permission[]>> = {
  owner: PERMISSIONS,
  operator: ['view', 'work', 'approve', 'operate'],
  member: ['view', 'work'],
  viewer: ['view'],
};

export interface RoleAssignments {
  users: Record<string, string>;
  groups: Record<string, string>;
  /** Role for anyone who signed in and matches nothing else; null refuses them. */
  fallback: string | null;
}

export interface Principal {
  name: string;
  permissions: ReadonlySet<Permission>;
  /** Set for an API token: exactly what it may do. A signed-in person has none and uses roles. */
  scopes?: ReadonlySet<string>;
  /** True when the caller authenticated with an API token rather than by signing in. */
  viaToken?: boolean;
  tokenId?: string;
  teamName?: string;
  source?: 'local' | 'external' | 'bootstrap' | 'loopback' | 'desktop';
}

export const OWNER = (name: string): Principal => ({ name, permissions: new Set(PERMISSIONS) });

/** The person's permissions, or null when no role covers them. */
export function resolvePrincipal(
  user: { name: string; groups?: readonly string[] },
  assignments: RoleAssignments,
  customRoles: Readonly<Record<string, readonly Permission[]>>
): Principal | null {
  const lookup = (table: Record<string, string>, key: string): string | undefined =>
    Object.hasOwn(table, key) ? table[key] : undefined;
  const named = [
    lookup(assignments.users, user.name),
    ...(user.groups ?? []).map((group) => lookup(assignments.groups, group)),
  ].filter((role): role is string => role !== undefined);
  const roles = named.length ? named : assignments.fallback ? [assignments.fallback] : [];

  const permissions = new Set<Permission>();
  for (const role of roles) {
    const granted = Object.hasOwn(customRoles, role)
      ? customRoles[role]
      : Object.hasOwn(BUILT_IN_ROLES, role)
        ? BUILT_IN_ROLES[role]
        : [];
    for (const permission of granted) permissions.add(permission);
  }
  return permissions.size ? { name: user.name, permissions } : null;
}
