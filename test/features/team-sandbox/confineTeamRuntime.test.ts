// @vitest-environment node
import { confineTeamRuntime } from '@features/team-sandbox/main';
import { describe, expect, it } from 'vitest';

const args = ['--team-name', 'alpha'];

describe('confining a team runtime', () => {
  it('leaves launches alone while the sandbox is off', () => {
    expect(
      confineTeamRuntime('/usr/bin/claude', args, { cwd: '/work' }, { env: {}, platform: 'linux' })
    ).toBeNull();
  });

  it.each([
    ['another platform', { AGENT_TEAMS_SANDBOX: '1' }, 'darwin' as const],
    ['no launcher', { AGENT_TEAMS_SANDBOX: '1' }, 'linux' as const],
    [
      'a missing launcher',
      { AGENT_TEAMS_SANDBOX: '1', AGENT_TEAMS_SANDBOX_LAUNCHER: '/nonexistent/team-sandbox' },
      'linux' as const,
    ],
  ])('refuses to start unconfined with %s', (_name, env, platform) => {
    expect(() =>
      confineTeamRuntime('/usr/bin/claude', args, { cwd: '/work' }, { env, platform })
    ).toThrow(/sandbox/i);
  });

  it('is not switched on by the environment a launch passes to the runtime', () => {
    const launchEnv = { AGENT_TEAMS_SANDBOX: '0' };
    expect(() =>
      confineTeamRuntime(
        '/usr/bin/claude',
        args,
        { cwd: '/work', env: launchEnv },
        { env: { AGENT_TEAMS_SANDBOX: '1' }, platform: 'linux' }
      )
    ).toThrow(/launcher/);
  });
});
