/** A system the user has connected, such as a GitHub account or server. */
export interface PipelineConnection {
  id: string;
  name: string;
  /** Which connector talks to it, such as `github`. */
  kind: string;
  /** The API address, so self-hosted servers work the same as hosted ones. */
  apiUrl: string;
}

/**
 * How far a team may go: look, make changes, or also ask a person to allow
 * actions that are hard to undo.
 */
export type PipelineAccess = 'read' | 'change' | 'manage';

export interface PipelineGrant {
  teamName: string;
  connectionId: string;
  /** `owner/name`, `owner/*`, or `*` for every repository the credential can see. */
  repositories: string[];
  access: PipelineAccess;
}

export interface PipelineSettings {
  connections: PipelineConnection[];
  grants: PipelineGrant[];
}

export interface PipelineRequest {
  connection: string;
  action: string;
  repository: string;
  params?: Record<string, unknown>;
}

export type PipelineResponse = { ok: true; result: unknown } | { ok: false; reason: string };

export type PipelineOutcome = 'started' | 'done' | 'failed' | 'refused';

export interface PipelineRecord {
  at: string;
  teamName: string;
  connectionId: string;
  action: string;
  repository: string;
  outcome: PipelineOutcome;
  detail?: string;
}

export {
  DEV_PIPELINE_CHANNELS,
  type DevPipelineApi,
  type PipelineConnectionUpdate,
  type PipelineConnectorInfo,
  type PipelineManagementView,
} from './management';
