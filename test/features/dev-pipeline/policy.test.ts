import { describe, expect, it } from 'vitest';

import { checkParams } from '../../../src/features/dev-pipeline/core/domain/actions';
import { decide, isRepositoryName } from '../../../src/features/dev-pipeline/core/domain/policy';
import {
  apiUrlProblem,
  parseSettings,
} from '../../../src/features/dev-pipeline/core/domain/settings';

import type { PipelineGrant } from '../../../src/features/dev-pipeline/contracts';

const grant = (access: PipelineGrant['access'], repositories = ['acme/app']): PipelineGrant => ({
  teamName: 'builders',
  connectionId: 'github',
  repositories,
  access,
});

const ask = (
  grants: PipelineGrant[],
  action: Parameters<typeof decide>[1]['action'],
  repository = 'acme/app',
  teamName = 'builders'
) => decide(grants, { teamName, connectionId: 'github', action, repository }).kind;

describe('what a team may do', () => {
  it('allows nothing without a grant', () => {
    expect(ask([], 'repo.view')).toBe('deny');
    expect(ask([grant('manage')], 'repo.view', 'acme/app', 'others')).toBe('deny');
    expect(ask([grant('manage')], 'repo.view', 'acme/secret')).toBe('deny');
  });

  it.each([
    ['read', 'allow', 'deny', 'deny'],
    ['change', 'allow', 'allow', 'deny'],
    ['manage', 'allow', 'allow', 'ask'],
  ] as const)('%s access', (access, read, change, dangerous) => {
    const grants = [grant(access)];
    expect(ask(grants, 'pr.view')).toBe(read);
    expect(ask(grants, 'pr.create')).toBe(change);
    expect(ask(grants, 'pr.merge')).toBe(dangerous);
  });

  it('never allows a dangerous action without asking', () => {
    for (const action of ['pr.merge', 'pr.approve', 'branch.delete', 'ci.workflow.start'] as const)
      expect(ask([grant('manage', ['*'])], action)).toBe('ask');
  });

  it('matches a whole owner only on that owner', () => {
    const grants = [grant('read', ['acme/*'])];
    expect(ask(grants, 'repo.view', 'ACME/other')).toBe('allow');
    expect(ask(grants, 'repo.view', 'acme-evil/app')).toBe('deny');
  });

  it('rejects repository names that could change the request address', () => {
    for (const name of ['acme', 'acme/..', 'acme/app/extra', '../app', 'acme/app?x=1'])
      expect(isRepositoryName(name), name).toBe(false);
  });
});

describe('parameters', () => {
  it('rejects unknown, missing and wrong ones', () => {
    expect(checkParams('pr.view', { number: 3 })).toEqual({ params: { number: 3 } });
    expect(checkParams('pr.view', {})).toHaveProperty('problem');
    expect(checkParams('pr.view', { number: '3/merge' })).toHaveProperty('problem');
    expect(checkParams('pr.view', { number: 3, extra: 'x' })).toHaveProperty('problem');
    expect(checkParams('pr.merge', { number: 3, method: 'force' })).toHaveProperty('problem');
  });
});

describe('settings', () => {
  it('only sends credentials over an encrypted address or to this machine', () => {
    expect(apiUrlProblem('https://api.github.com')).toBeNull();
    expect(apiUrlProblem('http://localhost:3000/api')).toBeNull();
    expect(apiUrlProblem('http://git.example.com/api')).not.toBeNull();
    expect(apiUrlProblem('https://user:pw@example.com')).not.toBeNull();
  });

  it('refuses damaged settings instead of guessing', () => {
    expect(() => parseSettings({})).toThrow();
    expect(() =>
      parseSettings({ connections: [], grants: [{ ...grant('read'), access: 'everything' }] })
    ).toThrow();
  });
});
