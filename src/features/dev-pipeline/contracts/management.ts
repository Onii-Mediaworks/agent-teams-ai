import type { PipelineConnection, PipelineGrant, PipelineRecord } from './index';

/** Deliberately outside the remote channel list: connections are managed at the desktop only. */
export const DEV_PIPELINE_CHANNELS = {
  get: 'devPipeline:get',
  saveConnection: 'devPipeline:saveConnection',
  removeConnection: 'devPipeline:removeConnection',
  saveGrant: 'devPipeline:saveGrant',
  removeGrant: 'devPipeline:removeGrant',
} as const;

export interface PipelineConnectorInfo {
  kind: string;
  label: string;
  defaultApiUrl?: string;
}

export interface PipelineManagementView {
  connectors: PipelineConnectorInfo[];
  /** Connector files that could not be loaded, and why. */
  connectorProblems: string[];
  /** Credentials themselves are never sent to the screen. */
  connections: (PipelineConnection & { hasCredential: boolean })[];
  grants: PipelineGrant[];
  /** Newest first. */
  history: PipelineRecord[];
  /** Teams can only use connections while the team sandbox is on. */
  sandboxOn: boolean;
}

export interface PipelineConnectionUpdate {
  /** Absent for a new connection. */
  id?: string;
  name: string;
  kind: string;
  apiUrl: string;
  /** Blank keeps the saved one, unless the address changed. */
  credential: string;
}

export interface DevPipelineApi {
  get: () => Promise<PipelineManagementView>;
  saveConnection: (update: PipelineConnectionUpdate) => Promise<PipelineManagementView>;
  removeConnection: (id: string) => Promise<PipelineManagementView>;
  saveGrant: (grant: PipelineGrant) => Promise<PipelineManagementView>;
  removeGrant: (teamName: string, connectionId: string) => Promise<PipelineManagementView>;
}
