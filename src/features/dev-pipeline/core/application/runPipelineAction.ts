import {
  type ActionId,
  type ActionParams,
  ACTIONS,
  checkParams,
  isActionId,
} from '../domain/actions';
import { decide, isRepositoryName } from '../domain/policy';

import type {
  PipelineConnection,
  PipelineRecord,
  PipelineRequest,
  PipelineResponse,
  PipelineSettings,
} from '../../contracts';

export interface ConnectorCall {
  connection: PipelineConnection;
  credential: string;
  action: ActionId;
  repository: string;
  params: ActionParams;
}

/** Talks to one kind of system. */
export type Connector = (call: ConnectorCall) => Promise<unknown>;

export interface ApprovalQuestion {
  teamName: string;
  connectionName: string;
  action: ActionId;
  description: string;
  repository: string;
  params: ActionParams;
}

export interface PipelinePorts {
  settings(): Promise<PipelineSettings>;
  credential(connectionId: string): Promise<string | null>;
  connectors: Record<PipelineConnection['kind'], Connector>;
  /** Asks a person. Anything but a clear yes is a no. */
  approve(question: ApprovalQuestion): Promise<boolean>;
  record(entry: Omit<PipelineRecord, 'at'>): Promise<void>;
}

/**
 * The single way a team reaches a connected system. The team name must already
 * be proven by the caller; nothing in the request is trusted to say who asks.
 */
export async function runPipelineAction(
  ports: PipelinePorts,
  teamName: string,
  request: PipelineRequest
): Promise<PipelineResponse> {
  const entry = {
    teamName,
    connectionId: String(request.connection),
    action: String(request.action),
    repository: String(request.repository),
  };
  const refuse = async (reason: string): Promise<PipelineResponse> => {
    await ports.record({ ...entry, outcome: 'refused', detail: reason });
    return { ok: false, reason };
  };

  const { action, repository } = request;
  if (typeof action !== 'string' || !isActionId(action)) return refuse('There is no such action.');
  if (typeof repository !== 'string' || !isRepositoryName(repository))
    return refuse('Give the repository as owner/name.');
  const checked = checkParams(action, request.params ?? {});
  if ('problem' in checked) return refuse(checked.problem);

  const settings = await ports.settings();
  const connection = settings.connections.find((item) => item.id === request.connection);
  const decision = decide(settings.grants, {
    teamName,
    connectionId: entry.connectionId,
    action,
    repository,
  });
  // The same answer for an unknown connection, so a team cannot probe for them.
  if (!connection || decision.kind === 'deny') {
    return refuse(
      decision.kind === 'deny'
        ? decision.reason
        : 'This team has not been given access to that repository.'
    );
  }

  if (decision.kind === 'ask') {
    const approved = await ports.approve({
      teamName,
      connectionName: connection.name,
      action,
      description: ACTIONS[action].description,
      repository,
      params: checked.params,
    });
    if (!approved) return refuse('A person did not approve this action.');
  }

  const credential = await ports.credential(connection.id);
  if (!credential) return refuse('That connection has no saved credential.');

  // Recorded before anything happens: if history cannot be written, nothing runs.
  await ports.record({ ...entry, outcome: 'started' });
  try {
    const result = await ports.connectors[connection.kind]({
      connection,
      credential,
      action,
      repository,
      params: checked.params,
    });
    await ports.record({ ...entry, outcome: 'done' });
    return { ok: true, result };
  } catch (error) {
    const reason = (error instanceof Error ? error.message : String(error))
      .split(credential)
      .join('…');
    await ports.record({ ...entry, outcome: 'failed', detail: reason });
    return { ok: false, reason };
  }
}
