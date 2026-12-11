// @vitest-environment node
import { teamEnvironment } from '@features/team-sandbox/core/domain/teamEnvironment';
import { describe, expect, it } from 'vitest';

const env = {
  PATH: '/usr/bin',
  HOME: '/home/u',
  LANG: 'C.UTF-8',
  ANTHROPIC_API_KEY: 'provider',
  CLAUDE_CODE_OAUTH_TOKEN: 'provider',
  OPENROUTER_API_KEY: 'provider',
  GITHUB_TOKEN: 'secret',
  GH_TOKEN: 'secret',
  AWS_SECRET_ACCESS_KEY: 'secret',
  AWS_ACCESS_KEY_ID: 'secret',
  NPM_TOKEN: 'secret',
  PGPASSWORD: 'secret',
  DATABASE_URL: 'secret',
  SSH_AUTH_SOCK: '/run/agent',
  DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/bus',
};

describe('the environment a sandboxed team gets', () => {
  it('keeps what it needs and drops other credentials', () => {
    const result = teamEnvironment(env, []);
    expect(Object.keys(result.env).sort()).toEqual([
      'ANTHROPIC_API_KEY',
      'CLAUDE_CODE_OAUTH_TOKEN',
      'HOME',
      'LANG',
      'OPENROUTER_API_KEY',
      'PATH',
    ]);
    expect(result.removed).toContain('GITHUB_TOKEN');
  });

  it('keeps what the operator names', () => {
    expect(teamEnvironment(env, ['GH_TOKEN']).env.GH_TOKEN).toBe('secret');
  });
});
