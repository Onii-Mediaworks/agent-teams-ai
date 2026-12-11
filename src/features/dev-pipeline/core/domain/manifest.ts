/**
 * A drop-in connector: a JSON file describing a system's web API. It is data,
 * not code, so installing one cannot run anything inside the app.
 */
import { isConnectorKind } from './settings';

import type { ActionRisk, ActionSpec, ParamSpec } from './actions';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ManifestAction extends ActionSpec {
  method: HttpMethod;
  /** Starts with `/`; `{owner}`, `{repo}` and `{parameter}` are filled in. */
  path: string;
}

export interface ConnectorManifest {
  kind: string;
  label: string;
  defaultApiUrl?: string;
  /** How the credential is sent, such as `{ "header": "authorization", "prefix": "token " }`. */
  auth: { header: string; prefix: string };
  actions: Record<string, ManifestAction>;
}

const METHODS: readonly HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const RISKS: readonly ActionRisk[] = ['read', 'change', 'dangerous'];
const ACTION_ID = /^[a-z][a-z0-9_.-]{0,63}$/;
const PARAM_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9_]{0,63})\}/g;

function fail(message: string): never {
  throw new Error(message);
}

function record(value: unknown, what: string): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : fail(`${what} must be an object`);
}

function line(value: unknown, what: string): string {
  return typeof value === 'string' && value && value.length <= 512 && !/[\r\n\0]/.test(value)
    ? value
    : fail(`${what} must be a line of text`);
}

function param(value: unknown, name: string): ParamSpec {
  if (!PARAM_NAME.test(name) || name === 'owner' || name === 'repo')
    fail(`"${name}" cannot be used as a parameter name`);
  const raw = record(value, `Parameter ${name}`);
  const type = raw.type;
  if (type !== 'text' && type !== 'name' && type !== 'number')
    fail(`Parameter ${name} needs a type of text, name or number`);
  const choices = raw.choices;
  if (
    choices !== undefined &&
    !(Array.isArray(choices) && choices.every((c) => typeof c === 'string'))
  )
    fail(`The choices of ${name} must be a list of text`);
  return {
    type,
    required: raw.required === true,
    ...(choices ? { choices: choices as string[] } : {}),
  };
}

function action(value: unknown, id: string): ManifestAction {
  if (!ACTION_ID.test(id)) fail(`"${id}" cannot be used as an action name`);
  const raw = record(value, `Action ${id}`);
  const method = METHODS.find((m) => m === raw.method) ?? fail(`Action ${id} needs a method`);
  const path = line(raw.path, `The path of ${id}`);
  const literal = path.replace(PLACEHOLDER, 'x');
  if (!/^\/(?!\/)[A-Za-z0-9_\-./~]*$/.test(literal) || literal.split('/').includes('..'))
    fail(`The path of ${id} must be a plain path starting with /`);

  const params = Object.fromEntries(
    Object.entries(record(raw.params ?? {}, `The parameters of ${id}`)).map(([name, spec]) => [
      name,
      param(spec, name),
    ])
  );
  const used = [...path.matchAll(PLACEHOLDER)].map((match) => match[1]);
  for (const name of used) {
    if (name !== 'owner' && name !== 'repo' && !params[name]?.required)
      fail(`Action ${id} uses {${name}} in its path, so it must be a required parameter`);
  }

  // Unstated risk counts as dangerous. A file cannot call a change harmless,
  // or a deletion anything but dangerous.
  let risk = RISKS.find((r) => r === raw.risk) ?? 'dangerous';
  if (method === 'DELETE') risk = 'dangerous';
  else if (method !== 'GET' && risk === 'read') risk = 'change';

  return {
    method,
    path,
    params,
    risk,
    description: line(raw.description, `The description of ${id}`),
    // Without the repository in the path, nothing keeps it to the granted ones.
    wholeConnection: !(used.includes('owner') && used.includes('repo')),
  };
}

export function parseManifest(value: unknown): ConnectorManifest {
  const raw = record(value, 'A connector');
  if (!isConnectorKind(raw.kind)) fail('"kind" must be lowercase letters, digits and dashes');
  const auth = record(raw.auth ?? {}, '"auth"');
  const header = String(auth.header ?? 'authorization').toLowerCase();
  if (!/^[a-z0-9-]{1,64}$/.test(header)) fail('"auth.header" is not a valid header name');
  const prefix = typeof auth.prefix === 'string' ? auth.prefix : 'Bearer ';
  if (/[\r\n\0]/.test(prefix) || prefix.length > 64) fail('"auth.prefix" is not valid');

  const actions = Object.entries(record(raw.actions, '"actions"'));
  if (actions.length === 0) fail('A connector needs at least one action');
  return {
    kind: raw.kind,
    label: line(raw.label, '"label"'),
    ...(raw.defaultApiUrl ? { defaultApiUrl: line(raw.defaultApiUrl, '"defaultApiUrl"') } : {}),
    auth: { header, prefix },
    actions: Object.fromEntries(actions.map(([id, spec]) => [id, action(spec, id)])),
  };
}
