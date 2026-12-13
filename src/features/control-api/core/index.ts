import {
  type ActorReport,
  type CapabilitiesReport,
  CONTROL_API_VERSION,
  type ControlPermission,
  type ControlSurface,
  type HealthComponent,
  type HealthReport,
  type OperationDescriptor,
} from '../contracts';

const noArgs = { type: 'object', properties: {}, additionalProperties: false };

/** Operations of the control API itself. All are reads: they never call a model or change anything. */
export const CONTROL_API_OPERATIONS: readonly OperationDescriptor[] = [
  {
    id: 'app_capabilities',
    http: { method: 'GET', path: '/api/app/capabilities' },
    family: 'connection',
    summary: 'List the operations this build serves and the surfaces each is on.',
    surfaces: ['http', 'mcp', 'utcp'],
    authority: 'view',
    effects: 'none',
    sideEffects: 'None.',
    input: noArgs,
    output: 'CapabilitiesReport',
  },
  {
    id: 'app_schema_get',
    http: { method: 'GET', path: '/api/app/schema/{operation}' },
    family: 'connection',
    summary: 'Return one operation’s input schema, required authority and side effects.',
    surfaces: ['http', 'mcp', 'utcp'],
    authority: 'view',
    effects: 'none',
    sideEffects: 'None.',
    input: {
      type: 'object',
      properties: { operation: { type: 'string', minLength: 1 } },
      required: ['operation'],
      additionalProperties: false,
    },
    output: 'OperationDescriptor',
  },
  {
    id: 'app_health_get',
    http: { method: 'GET', path: '/api/app/health' },
    family: 'connection',
    summary: 'Report the health of the control API, MCP, persistence, event delivery and runtime.',
    surfaces: ['http', 'mcp', 'utcp'],
    authority: 'view',
    effects: 'none',
    sideEffects: 'None. Does not start a runtime or call a model.',
    input: noArgs,
    output: 'HealthReport',
  },
  {
    id: 'app_actor_get',
    http: { method: 'GET', path: '/api/app/actor' },
    family: 'connection',
    summary: 'Identify the caller and the permissions it has on this surface.',
    surfaces: ['http', 'mcp', 'utcp'],
    authority: 'view',
    effects: 'none',
    sideEffects: 'None.',
    input: noArgs,
    output: 'ActorReport',
  },
];

/**
 * Existing MCP tools that are plain reads with an HTTP route. They are described fully and are
 * on the UTCP manual as well. Every other existing tool stays MCP-only until it is reviewed.
 */
const KNOWN_HTTP_READS: Readonly<Record<string, Partial<OperationDescriptor>>> = {
  app_get_connection_info: {
    http: { method: 'GET', path: '/api/app/connection' },
    summary: 'Discover the running app connection and its immutable context.',
    input: noArgs,
    output: 'ConnectionInfoV1',
  },
  team_list: {
    http: { method: 'GET', path: '/api/teams' },
    summary: 'List teams.',
    input: noArgs,
    output: 'TeamSummary[]',
  },
  team_get: {
    http: { method: 'GET', path: '/api/teams/{teamName}' },
    summary: 'Get one team’s data.',
    input: {
      type: 'object',
      properties: { teamName: { type: 'string', minLength: 1 } },
      required: ['teamName'],
      additionalProperties: false,
    },
    output: 'TeamViewSnapshot',
  },
};

function familyOf(toolId: string): string {
  const prefix = toolId.split('_')[0] ?? 'other';
  return prefix === 'app' ? 'connection' : prefix;
}

/**
 * Tools that already exist on MCP, described as far as is known. Their authority and effects
 * have not been reviewed yet, and the report says so instead of guessing.
 */
export function describeExistingMcpTools(toolIds: readonly string[]): OperationDescriptor[] {
  const own = new Set(CONTROL_API_OPERATIONS.map((operation) => operation.id));
  return [...new Set(toolIds)]
    .filter((id) => !own.has(id))
    .sort()
    .map((id): OperationDescriptor => {
      const known = KNOWN_HTTP_READS[id];
      if (known) {
        return {
          id,
          family: familyOf(id),
          surfaces: ['mcp', 'http', 'utcp'],
          authority: 'view',
          effects: 'none',
          sideEffects: 'None. A read.',
          ...known,
        } as OperationDescriptor;
      }
      return {
        id,
        family: familyOf(id),
        summary: 'Existing MCP tool; not yet described in the control API registry.',
        surfaces: ['mcp'],
        authority: 'unspecified',
        effects: 'writes',
        sideEffects: 'Not reviewed yet; assumed to change state.',
        input: null,
        output: 'unspecified',
      };
    });
}

export function buildCapabilities(
  appVersion: string | null,
  mcpToolIds: readonly string[]
): CapabilitiesReport {
  const operations = [...CONTROL_API_OPERATIONS, ...describeExistingMcpTools(mcpToolIds)];
  const bySurface: Record<ControlSurface, number> = { desktop: 0, http: 0, mcp: 0, utcp: 0 };
  for (const operation of operations)
    for (const surface of operation.surfaces) bySurface[surface]++;
  return { apiVersion: CONTROL_API_VERSION, appVersion, operations, bySurface };
}

export function findOperation(
  operations: readonly OperationDescriptor[],
  id: string
): OperationDescriptor | null {
  return operations.find((operation) => operation.id === id) ?? null;
}

export interface HealthProbes {
  persistence?: () => Promise<{ ok: boolean; reason?: string }>;
  runtime?: () => Promise<{ ok: boolean; reason?: string }>;
  mcp?: () => Promise<{ ok: boolean; reason?: string }>;
  eventDelivery?: () => Promise<{ ok: boolean; reason?: string }>;
}

async function probe(
  id: HealthComponent['id'],
  run: (() => Promise<{ ok: boolean; reason?: string }>) | undefined
): Promise<HealthComponent> {
  if (!run) return { id, status: 'unknown', reason: 'Not monitored in this build.' };
  try {
    const result = await run();
    return result.ok
      ? { id, status: 'ok' }
      : { id, status: 'degraded', reason: result.reason ?? 'The check failed.' };
  } catch (error) {
    return {
      id,
      status: 'degraded',
      reason: error instanceof Error ? error.message : 'The check failed.',
    };
  }
}

/** Only a failed check makes the report degraded; a component that is not monitored says so. */
export async function buildHealth(probes: HealthProbes): Promise<HealthReport> {
  const components: HealthComponent[] = [
    { id: 'control-api', status: 'ok' },
    await probe('mcp', probes.mcp),
    await probe('persistence', probes.persistence),
    await probe('event-delivery', probes.eventDelivery),
    await probe('runtime', probes.runtime),
  ];
  return {
    status: components.some((component) => component.status === 'degraded') ? 'degraded' : 'ok',
    components,
  };
}

/**
 * The local control surface (HTTP and MCP) is for an operator or a team. It can read and work and
 * operate, but approvals and administration stay with an authenticated person on the desktop.
 */
export function localControlActor(): ActorReport {
  const permissions: ControlPermission[] = ['view', 'work', 'operate'];
  return {
    kind: 'local-control',
    permissions,
    humanOnlyOperations: false,
    note: 'Approve, deny, revoke and credential entry are reserved for an authenticated person on the desktop.',
  };
}

/**
 * A UTCP manual for the read-only operations. UTCP clients call the HTTP routes directly, so they
 * get exactly the local-control permissions: reads only, never approvals or credentials.
 * `baseUrl` is the loopback address the request arrived on.
 */
export function buildUtcpManual(
  baseUrl: string,
  operations: readonly OperationDescriptor[] = CONTROL_API_OPERATIONS
): Record<string, unknown> {
  const tools = operations
    .filter(
      (operation) =>
        operation.surfaces.includes('utcp') && operation.effects === 'none' && operation.http
    )
    .map((operation) => ({
      name: operation.id,
      description: operation.summary,
      inputs: operation.input ?? noArgs,
      outputs: { type: 'object', description: operation.output },
      tags: ['agent-teams', operation.family, 'read-only'],
      tool_call_template: {
        call_template_type: 'http',
        name: 'agent_teams_control',
        http_method: operation.http!.method,
        url: `${baseUrl}${operation.http!.path}`,
        content_type: 'application/json',
      },
    }));
  return { utcp_version: '1.0.1', manual_version: CONTROL_API_VERSION, tools };
}
