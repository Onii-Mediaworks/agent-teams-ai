import { type ActionParams, checkParams } from '../domain/actions';
import { decide, isRepositoryName, NO_ACCESS } from '../domain/policy';

import type {
  PipelineRecord,
  PipelineRequest,
  PipelineResponse,
  PipelineSettings,
} from '../../contracts';
import type { Connector } from '../domain/connector';

export interface ApprovalQuestion {
  teamName: string;
  connectionName: string;
  action: string;
  description: string;
  repository: string;
  params: ActionParams;
}

export interface PipelinePorts {
  settings(): Promise<PipelineSettings>;
  credential(connectionId: string): Promise<string | null>;
  /** The installed connectors, by kind. */
  connectors(): Promise<ReadonlyMap<string, Connector>>;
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
  if (typeof repository !== 'string' || !isRepositoryName(repository))
    return refuse('Give the repository as owner/name.');

  const settings = await ports.settings();
  const connection = settings.connections.find((item) => item.id === request.connection);
  const granted = settings.grants.some(
    (grant) => grant.teamName === teamName && grant.connectionId === connection?.id
  );
  // The same answer for an unknown connection, so a team cannot probe for them.
  if (!connection || !granted) return refuse(NO_ACCESS);

  const connector = (await ports.connectors()).get(connection.kind);
  if (!connector) return refuse('The connector for that connection is not installed.');
  if (typeof action !== 'string' || !Object.hasOwn(connector.actions, action))
    return refuse('There is no such action.');
  const spec = connector.actions[action];
  const checked = checkParams(action, spec, request.params ?? {});
  if ('problem' in checked) return refuse(checked.problem);

  const decision = decide(settings.grants, {
    teamName,
    connectionId: connection.id,
    repository,
    risk: spec.risk,
    wholeConnection: spec.wholeConnection,
  });
  if (decision.kind === 'deny') return refuse(decision.reason);

  if (decision.kind === 'ask') {
    const approved = await ports.approve({
      teamName,
      connectionName: connection.name,
      action,
      description: spec.description,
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
    const result = await connector.run({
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
