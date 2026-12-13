// @vitest-environment node
import { registerTeamApiGuard } from '@features/team-sandbox/main';
import { issueProxyTicket, issueTeamToken } from '@features/team-sandbox/main/apiCredentials';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

const OPERATOR = 'o'.repeat(40);
const apps: ReturnType<typeof Fastify>[] = [];

async function server(env: NodeJS.ProcessEnv) {
  const app = Fastify();
  apps.push(app);
  registerTeamApiGuard(app, env);
  const ok = async () => ({ ok: true });
  app.get('/api/teams/:teamName/runtime', ok);
  app.post('/api/teams/:teamName/opencode/runtime/heartbeat', ok);
  app.post('/api/teams/:teamName/launch', ok);
  app.post('/api/config/update', ok);
  app.get('/index.html', ok);
  await app.ready();
  return async (method: 'GET' | 'POST', url: string, token?: string) => {
    const response = await app.inject({
      method,
      url,
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    return response.statusCode;
  };
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('local API while teams are sandboxed', () => {
  const sandboxed = () => ({ AGENT_TEAMS_SANDBOX: '1', AGENT_TEAMS_API_TOKEN: OPERATOR });
  const alpha = issueTeamToken('alpha');

  it('requires credentials on desktop even when the sandbox is off', async () => {
    const call = await server({});
    expect(await call('POST', '/api/config/update')).toBe(401);
  });

  it('accepts only a fresh proxy ticket for the matching request', async () => {
    await server({});
    const app = apps[apps.length - 1];
    const url = '/api/config/update';
    const use = (ticket: string) =>
      app.inject({ method: 'POST', url, headers: { 'x-agent-teams-ticket': ticket } });
    for (const ticket of [issueProxyTicket('GET', url), issueProxyTicket('POST', url + '?other')]) {
      expect((await use(ticket)).statusCode).toBe(401);
    }
    const valid = issueProxyTicket('POST', url);
    expect((await use(valid)).statusCode).toBe(200);
    expect((await use(valid)).statusCode).toBe(401);
  });
  it('refuses callers without a credential, even local ones', async () => {
    const call = await server(sandboxed());
    expect(await call('POST', '/api/config/update')).toBe(401);
    expect(await call('GET', '/api/teams/alpha/runtime')).toBe(401);
    expect(await call('GET', '/api/teams/alpha/runtime', 'team.YWxwaGE.forged')).toBe(401);
    expect(await call('GET', '/index.html')).toBe(200);
  });

  it('opens only its own team routes to a team', async () => {
    const call = await server(sandboxed());
    expect(await call('GET', '/api/teams/alpha/runtime', alpha)).toBe(200);
    expect(await call('POST', '/api/teams/alpha/opencode/runtime/heartbeat', alpha)).toBe(200);
    expect(await call('GET', '/api/teams/beta/runtime', alpha)).toBe(403);
    expect(await call('POST', '/api/teams/alpha/launch', alpha)).toBe(403);
    expect(await call('POST', '/api/config/update', alpha)).toBe(403);
  });

  it('gives the operator everything and hides the token from child programs', async () => {
    const env = sandboxed();
    const call = await server(env);
    expect(await call('POST', '/api/config/update', OPERATOR)).toBe(200);
    expect(env.AGENT_TEAMS_API_TOKEN).toBeUndefined();
  });
});
