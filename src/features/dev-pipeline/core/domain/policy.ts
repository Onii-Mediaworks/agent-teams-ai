import type { PipelineGrant } from '../../contracts';
import type { ActionRisk } from './actions';

export type Decision = { kind: 'allow' } | { kind: 'ask' } | { kind: 'deny'; reason: string };

export const NO_ACCESS = 'This team has not been given access to that repository.';

const REPOSITORY = /^[A-Za-z0-9][A-Za-z0-9-]{0,99}\/[A-Za-z0-9_.-]{1,100}$/;

export function isRepositoryName(value: string): boolean {
  if (!REPOSITORY.test(value)) return false;
  const name = value.slice(value.indexOf('/') + 1);
  return name !== '.' && name !== '..';
}

function covers(pattern: string, repository: string): boolean {
  if (pattern === '*') return true;
  const wanted = pattern.toLowerCase();
  const actual = repository.toLowerCase();
  return wanted.endsWith('/*') ? actual.startsWith(wanted.slice(0, -1)) : actual === wanted;
}

/** What a team's grants say about one action. Nothing granted means no. */
export function decide(
  grants: readonly PipelineGrant[],
  request: {
    teamName: string;
    connectionId: string;
    repository: string;
    risk: ActionRisk;
    wholeConnection?: boolean;
  }
): Decision {
  const matching = grants.filter(
    (grant) =>
      grant.teamName === request.teamName &&
      grant.connectionId === request.connectionId &&
      grant.repositories.some((pattern) =>
        request.wholeConnection ? pattern === '*' : covers(pattern, request.repository)
      )
  );
  if (matching.length === 0) {
    return {
      kind: 'deny',
      reason: request.wholeConnection
        ? 'That action is not limited to one repository, and this team was only given some.'
        : NO_ACCESS,
    };
  }
  const { risk } = request;
  if (risk === 'read') return { kind: 'allow' };
  if (risk === 'change') {
    return matching.some((grant) => grant.access !== 'read')
      ? { kind: 'allow' }
      : { kind: 'deny', reason: 'This team may only read that repository.' };
  }
  return matching.some((grant) => grant.access === 'manage')
    ? { kind: 'ask' }
    : { kind: 'deny', reason: 'This team may not do that to this repository.' };
}
