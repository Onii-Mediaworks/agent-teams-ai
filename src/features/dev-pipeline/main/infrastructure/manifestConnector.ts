import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { type ConnectorManifest, parseManifest } from '../../core/domain/manifest';
import { apiUrlProblem } from '../../core/domain/settings';

import type { ActionParams } from '../../core/domain/actions';
import type { Connector } from '../../core/domain/connector';
import type { Fetch } from './githubRequest';

const TIMEOUT_MS = 30_000;
const MAX_ANSWER = 100_000;

function segment(value: string): string {
  // "." and ".." would walk to a different address even when encoded.
  if (value === '.' || value === '..') throw new Error('"." and ".." cannot be used here.');
  return encodeURIComponent(value);
}

export function manifestConnector(manifest: ConnectorManifest, fetcher: Fetch = fetch): Connector {
  return {
    kind: manifest.kind,
    label: manifest.label,
    defaultApiUrl: manifest.defaultApiUrl,
    actions: manifest.actions,
    async run({ connection, credential, action, repository, params }) {
      const problem = apiUrlProblem(connection.apiUrl);
      if (problem) throw new Error(problem);
      const spec = manifest.actions[action];
      const [owner, repo] = repository.split('/');
      const values: ActionParams = { ...params, owner, repo };
      const inPath = new Set<string>();
      const path = spec.path.replace(/\{(\w+)\}/g, (_, name: string) => {
        inPath.add(name);
        return segment(String(values[name]));
      });
      const rest = Object.entries(params).filter(([name]) => !inPath.has(name));

      const reading = spec.method === 'GET';
      const query = reading
        ? new URLSearchParams(rest.map(([key, value]) => [key, String(value)])).toString()
        : '';
      const body = !reading && rest.length > 0 ? JSON.stringify(Object.fromEntries(rest)) : null;

      const response = await fetcher(
        `${connection.apiUrl.replace(/\/+$/, '')}${path}${query && `?${query}`}`,
        {
          method: spec.method,
          // Following a redirect would send the credential wherever it points.
          redirect: 'manual',
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: {
            accept: 'application/json',
            'user-agent': 'agent-teams',
            [manifest.auth.header]: `${manifest.auth.prefix}${credential}`,
            ...(body ? { 'content-type': 'application/json' } : {}),
          },
          ...(body ? { body } : {}),
        }
      );
      const text = (await response.text()).slice(0, MAX_ANSWER);
      if (!response.ok) {
        throw new Error(
          `${manifest.label} refused the request (${response.status}) ${text.slice(0, 300)}`
        );
      }
      try {
        return JSON.parse(text) as unknown;
      } catch {
        return { text };
      }
    },
  };
}

/** The built-in connectors, plus every valid file in the folder. */
export async function installedConnectors(
  folder: string,
  builtIn: readonly Connector[]
): Promise<{ connectors: Map<string, Connector>; problems: string[] }> {
  const connectors = new Map(builtIn.map((connector) => [connector.kind, connector]));
  const problems: string[] = [];
  let names: string[] = [];
  try {
    names = (await readdir(folder)).filter((name) => name.endsWith('.json')).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  for (const name of names) {
    try {
      const manifest = parseManifest(JSON.parse(await readFile(join(folder, name), 'utf8')));
      // A file cannot take the place of a connector that already exists.
      if (connectors.has(manifest.kind))
        throw new Error(`another connector is already called "${manifest.kind}"`);
      connectors.set(manifest.kind, manifestConnector(manifest));
    } catch (error) {
      problems.push(`${name}: ${(error as Error).message}`);
    }
  }
  return { connectors, problems };
}
