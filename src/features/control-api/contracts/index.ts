/** Control API version. Bump when an operation's shape changes incompatibly. */
export const CONTROL_API_VERSION = '1';

export const CONTROL_API_CAPABILITIES_ROUTE = '/api/app/capabilities';
export const CONTROL_API_SCHEMA_ROUTE = '/api/app/schema/:operation';
export const CONTROL_API_HEALTH_ROUTE = '/api/app/health';
export const CONTROL_API_ACTOR_ROUTE = '/api/app/actor';
/** UTCP manual: lets a UTCP client discover and call the read-only operations over plain HTTP. */
export const CONTROL_API_UTCP_ROUTE = '/api/app/utcp';

export type ControlSurface = 'desktop' | 'http' | 'mcp' | 'utcp';

/** Same names the sign-in roles use (`web-remote`): `approve` and `admin` are human-only. */
export type ControlPermission = 'view' | 'work' | 'approve' | 'operate' | 'admin';

export type OperationEffects = 'none' | 'writes' | 'runtime' | 'external';

export interface OperationDescriptor {
  id: string;
  family: string;
  summary: string;
  /** Surfaces on which this build serves the operation today. */
  surfaces: readonly ControlSurface[];
  /** Permission the caller needs; `unspecified` means not yet reviewed. */
  authority: ControlPermission | 'unspecified';
  /** `none` means a read or preview: no model call, no runtime start, no write, no message. */
  effects: OperationEffects;
  sideEffects: string;
  /** The HTTP call that performs it, when one exists. MCP and UTCP clients both use this catalog. */
  http?: { method: 'GET' | 'POST'; path: string };
  /** JSON Schema of the input; null when the operation has not been described yet. */
  input: Record<string, unknown> | null;
  output: string;
}

export interface CapabilitiesReport {
  apiVersion: string;
  appVersion: string | null;
  operations: readonly OperationDescriptor[];
  bySurface: Record<ControlSurface, number>;
}

export type ComponentStatus = 'ok' | 'degraded' | 'unknown';

export interface HealthComponent {
  id: 'control-api' | 'mcp' | 'persistence' | 'event-delivery' | 'runtime';
  status: ComponentStatus;
  /** Plain reason, present whenever the status is not ok. */
  reason?: string;
}

export interface HealthReport {
  status: 'ok' | 'degraded';
  components: readonly HealthComponent[];
}

export interface ActorReport {
  kind: 'local-control';
  permissions: readonly ControlPermission[];
  /** Human-only operations (approve, deny, revoke, credentials) are never available here. */
  humanOnlyOperations: false;
  note: string;
}
