import { isRepositoryName } from './policy';

import type { PipelineConnection, PipelineGrant, PipelineSettings } from '../../contracts';

export const EMPTY_SETTINGS: PipelineSettings = { connections: [], grants: [] };

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/** A credential is only ever sent encrypted, or to this machine. */
export function apiUrlProblem(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'That is not a web address.';
  }
  if (url.username || url.password || url.search || url.hash)
    return 'The address cannot contain a password, query or fragment.';
  if (url.protocol === 'https:') return null;
  return url.protocol === 'http:' && LOOPBACK.has(url.hostname)
    ? null
    : 'The address must start with https://';
}

/** An unknown kind is kept: its connector may be installed again. */
export function isConnectorKind(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9-]{1,64}$/.test(value);
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 512;
}

function connection(value: unknown): PipelineConnection {
  const item = value as Partial<PipelineConnection>;
  if (!text(item?.id) || !/^[a-z0-9-]{1,64}$/.test(item.id))
    throw new Error('A connection needs an id of lowercase letters, digits and dashes.');
  if (!text(item.name) || !text(item.apiUrl) || !isConnectorKind(item.kind))
    throw new Error(`Connection ${item.id} is incomplete.`);
  const problem = apiUrlProblem(item.apiUrl);
  if (problem) throw new Error(`Connection ${item.id}: ${problem}`);
  return { id: item.id, name: item.name, kind: item.kind, apiUrl: item.apiUrl };
}

function grant(value: unknown): PipelineGrant {
  const item = value as Partial<PipelineGrant>;
  if (!text(item?.teamName) || !text(item.connectionId))
    throw new Error('A grant needs a team and a connection.');
  if (item.access !== 'read' && item.access !== 'change' && item.access !== 'manage')
    throw new Error(`The grant for ${item.teamName} has an unknown access level.`);
  const repositories = item.repositories;
  const valid = (entry: unknown): boolean =>
    typeof entry === 'string' &&
    (entry === '*' || isRepositoryName(entry.replace(/\/\*$/, '/all')));
  if (!Array.isArray(repositories) || !repositories.every(valid))
    throw new Error(`The grant for ${item.teamName} lists an invalid repository.`);
  return {
    teamName: item.teamName,
    connectionId: item.connectionId,
    repositories: [...repositories],
    access: item.access,
  };
}

/** Throws on anything unexpected: damaged settings grant nothing. */
export function parseSettings(value: unknown): PipelineSettings {
  const raw = value as { connections?: unknown; grants?: unknown } | null;
  if (!raw || !Array.isArray(raw.connections) || !Array.isArray(raw.grants))
    throw new Error('The connection settings are damaged.');
  const connections = raw.connections.map(connection);
  if (new Set(connections.map((item) => item.id)).size !== connections.length)
    throw new Error('Two connections have the same id.');
  return { connections, grants: raw.grants.map(grant) };
}
