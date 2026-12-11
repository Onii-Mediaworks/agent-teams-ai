import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerTeamRoutes } from '../../../../src/main/http/teams';
import {
  applyRemoteLaunchPolicy,
  assertRemoteLaunchBodyAllowed,
  REMOTE_UNATTENDED_LAUNCH_ENV,
  RemoteLaunchForbiddenError,
} from '../../../../src/main/services/team/policy/remoteLaunchPolicy';

import type { HttpServices } from '../../../../src/main/http';

const OPERATOR_OPT_IN = { [REMOTE_UNATTENDED_LAUNCH_ENV]: '1' };

describe('remote launch policy', () => {
  it.each([
    { skipPermissions: true },
    { extraCliArgs: '--dangerously-skip-permissions' },
    { extraCliArgs: '--allowedTools Bash' },
    { extraCliArgs: '--allowed-tools=Bash' },
    { extraCliArgs: '--add-dir /' },
    { extraCliArgs: '--max-turns 5 --allowedTools Bash' },
    { extraCliArgs: '--max-turns --allowedTools' },
    { extraCliArgs: '--max-turns' },
  ])('refuses %o', (body) => {
    expect(() => assertRemoteLaunchBodyAllowed(body, {})).toThrow(RemoteLaunchForbiddenError);
  });

  it.each([
    {},
    { skipPermissions: false },
    { extraCliArgs: '--max-turns 5' },
    { extraCliArgs: '--max-turns=5 --max-budget-usd 1.5' },
  ])('accepts %o', (body) => {
    expect(() => assertRemoteLaunchBodyAllowed(body, {})).not.toThrow();
  });

  it('turns an omitted or saved skipPermissions into manual approval', () => {
    expect(applyRemoteLaunchPolicy<{ skipPermissions?: boolean }>({}, {})).toEqual({
      skipPermissions: false,
    });
    expect(applyRemoteLaunchPolicy({ skipPermissions: true }, {})).toEqual({
      skipPermissions: false,
    });
  });

  it('refuses widening CLI args inherited from a saved draft', () => {
    expect(() => applyRemoteLaunchPolicy({ extraCliArgs: '--allowedTools Bash' }, {})).toThrow(
      RemoteLaunchForbiddenError
    );
  });

  it('leaves requests untouched when the operator opted in', () => {
    const request = { skipPermissions: true, extraCliArgs: '--allowedTools Bash' };
    expect(() => assertRemoteLaunchBodyAllowed(request, OPERATOR_OPT_IN)).not.toThrow();
    expect(applyRemoteLaunchPolicy(request, OPERATOR_OPT_IN)).toBe(request);
  });

  it('only accepts the exact opt-in value', () => {
    expect(() =>
      assertRemoteLaunchBodyAllowed(
        { skipPermissions: true },
        { [REMOTE_UNATTENDED_LAUNCH_ENV]: 'false' }
      )
    ).toThrow(RemoteLaunchForbiddenError);
  });
});

describe('HTTP team routes under the remote launch policy', () => {
  beforeEach(() => vi.stubEnv(REMOTE_UNATTENDED_LAUNCH_ENV, ''));
  afterEach(() => vi.unstubAllEnvs());

  function app() {
    const launchTeam = vi.fn(() => Promise.resolve({ runId: 'run' }));
    const createTeam = vi.fn(() => Promise.resolve({ runId: 'run' }));
    const createTeamConfig = vi.fn(() => Promise.resolve());
    const instance = Fastify();
    registerTeamRoutes(instance, {
      teamApis: { provisioningStart: { launchTeam, createTeam } },
      teamDataApi: { createTeamConfig },
    } as unknown as HttpServices);
    return { instance, launchTeam, createTeam, createTeamConfig };
  }

  it.each([{ skipPermissions: true }, { extraCliArgs: '--allowedTools Bash' }])(
    'refuses a launch asking for %o without starting anything',
    async (extra) => {
      const { instance, launchTeam, createTeam } = app();
      const response = await instance.inject({
        method: 'POST',
        url: '/api/teams/builders/launch',
        payload: { cwd: '/tmp', ...extra },
      });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ code: 'REMOTE_PERMISSION_ESCALATION_FORBIDDEN' });
      expect(launchTeam).not.toHaveBeenCalled();
      expect(createTeam).not.toHaveBeenCalled();
      await instance.close();
    }
  );

  it.each([{ skipPermissions: true }, { extraCliArgs: '--allowedTools Bash' }])(
    'refuses to save a team asking for %o',
    async (extra) => {
      const { instance, createTeamConfig } = app();
      const response = await instance.inject({
        method: 'POST',
        url: '/api/teams',
        payload: { teamName: 'builders', projectContextMode: 'shared', members: [], ...extra },
      });
      expect(response.statusCode).toBe(403);
      expect(createTeamConfig).not.toHaveBeenCalled();
      await instance.close();
    }
  );

  it('saves a team created over HTTP in manual approval mode', async () => {
    const { instance, createTeamConfig } = app();
    const response = await instance.inject({
      method: 'POST',
      url: '/api/teams',
      payload: { teamName: 'builders', projectContextMode: 'shared', members: [] },
    });
    expect(response.statusCode).toBe(201);
    expect(createTeamConfig).toHaveBeenCalledWith(
      expect.objectContaining({ skipPermissions: false })
    );
    await instance.close();
  });
});
