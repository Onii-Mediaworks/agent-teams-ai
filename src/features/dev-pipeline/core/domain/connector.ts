import type { PipelineConnection } from '../../contracts';
import type { ActionParams, ActionSpec } from './actions';

export interface ConnectorCall {
  connection: PipelineConnection;
  credential: string;
  action: string;
  repository: string;
  params: ActionParams;
}

/**
 * Everything the app needs to know about one kind of system. Adding a system
 * means providing one of these; permissions, approvals, credentials and history
 * are handled for it.
 */
export interface Connector {
  /** Stored with each connection, such as `github`. */
  kind: string;
  /** Shown to people when they add a connection. */
  label: string;
  /** Filled in for the user; absent when every server has its own address. */
  defaultApiUrl?: string;
  actions: Readonly<Record<string, ActionSpec>>;
  /** Called only for actions that are listed, allowed and have valid parameters. */
  run(call: ConnectorCall): Promise<unknown>;
}
