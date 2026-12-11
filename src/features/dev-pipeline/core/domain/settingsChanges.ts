import type { PipelineConnection, PipelineGrant, PipelineSettings } from '../../contracts';

export function newConnectionId(name: string, taken: readonly PipelineConnection[]): string {
  const base =
    name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .join('-')
      .slice(0, 48) || 'connection';
  const used = new Set(taken.map((item) => item.id));
  let id = base;
  let n = 1;
  while (used.has(id)) {
    n += 1;
    id = `${base}-${n}`;
  }
  return id;
}

export function withConnection(
  settings: PipelineSettings,
  connection: PipelineConnection
): PipelineSettings {
  const others = settings.connections.filter((item) => item.id !== connection.id);
  return { ...settings, connections: [...others, connection] };
}

/** Its grants go too, so a later connection with the same id inherits nothing. */
export function withoutConnection(settings: PipelineSettings, id: string): PipelineSettings {
  return {
    connections: settings.connections.filter((item) => item.id !== id),
    grants: settings.grants.filter((grant) => grant.connectionId !== id),
  };
}

export function withoutGrant(
  settings: PipelineSettings,
  teamName: string,
  connectionId: string
): PipelineSettings {
  return {
    ...settings,
    grants: settings.grants.filter(
      (grant) => grant.teamName !== teamName || grant.connectionId !== connectionId
    ),
  };
}

/** One grant per team and connection: saving replaces what was there. */
export function withGrant(settings: PipelineSettings, grant: PipelineGrant): PipelineSettings {
  if (!settings.connections.some((item) => item.id === grant.connectionId))
    throw new Error('That connection no longer exists.');
  if (grant.repositories.length === 0) throw new Error('List at least one repository.');
  const rest = withoutGrant(settings, grant.teamName, grant.connectionId);
  return { ...rest, grants: [...rest.grants, grant] };
}
