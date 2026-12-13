import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';

import { apiAccessFor } from '@features/web-remote/core/domain/apiPermissions';
import { OWNER, type Principal } from '@features/web-remote/core/domain/roles';
import { registerApiProxy } from '@features/web-remote/main/infrastructure/apiProxy';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import type { AddressInfo } from 'node:net';

describe('apiAccessFor', () => {
  it.each([
    ['GET', '/api/teams', 'view'],
    ['GET', '/api/app/capabilities', 'view'],
    ['POST', '/api/search', 'view'],
    ['POST', '/api/teams/alpha/launch', 'operate'],
    ['POST', '/api/teams', 'operate'],
    ['POST', '/api/notifications/read-all', 'admin'],
    ['POST', '/api/config/update', 'admin'],
    ['POST', '/api/app/connection/confirmation', 'deny'],
    ['POST', '/api/ssh/connect', 'deny'],
    ['POST', '/api/teams/alpha/opencode/runtime/heartbeat', 'deny'],
    ['POST', '/api/updater/install', 'deny'],
    ['GET', '/not-api', 'deny'],
    ['GET', '/api/../secret', 'deny'],
    ['GET', '/api//teams', 'deny'],
    ['POST', '/api/%73sh/connect', 'deny'],
    ['GET', '/api/teams%2Falpha', 'deny'],
    ['GET', '/api/%E0', 'deny'],
  ])('%s %s needs %s', (method, path, expected) => {
    expect(apiAccessFor(method, path)).toBe(expected);
  });

  it('never asks for approve', () => {
    for (const path of ['/api/teams', '/api/teams/a/launch', '/api/config/update', '/api/x']) {
      expect(apiAccessFor('POST', path)).not.toBe('approve');
    }
  });
});

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

async function upstream(): Promise<{
  port: number;
  seen: { headers: IncomingHttpHeaders; url: string; body: string }[];
}> {
  const seen: { headers: IncomingHttpHeaders; url: string; body: string }[] = [];
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      seen.push({ headers: request.headers, url: request.url ?? '', body });
      response.writeHead(200, { 'content-type': 'application/json', 'set-cookie': 'leak=1' });
      response.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  return { port: (server.address() as AddressInfo).port, seen };
}

function proxyApp(principal: Principal | undefined, port: number | null) {
  const app = Fastify();
  registerApiProxy(app, {
    principalOf: () => principal,
    controlPort: () => port,
    log: () => undefined,
  });
  return app;
}

const viewer: Principal = { name: 'v', permissions: new Set(['view']) };

describe('api proxy', () => {
  it('forwards an allowed call and passes none of the browser identity on', async () => {
    const up = await upstream();
    const app = proxyApp(viewer, up.port);
    const response = await app.inject({
      method: 'GET',
      url: '/api/teams?x=1',
      headers: {
        cookie: 'session=secret',
        authorization: 'Bearer t',
        origin: 'http://evil',
        accept: 'application/json',
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(up.seen[0].url).toBe('/api/teams?x=1');
    expect(up.seen[0].headers.cookie).toBeUndefined();
    expect(up.seen[0].headers.authorization).toBeUndefined();
    expect(up.seen[0].headers.origin).toBeUndefined();
    expect(up.seen[0].headers.host).toBe(`127.0.0.1:${up.port}`);
    await app.close();
  });

  it('refuses a role that is too low without reaching the control API', async () => {
    const up = await upstream();
    const app = proxyApp(viewer, up.port);
    const response = await app.inject({ method: 'POST', url: '/api/teams/a/launch', payload: {} });
    expect(response.statusCode).toBe(403);
    expect(up.seen).toHaveLength(0);
    await app.close();
  });

  it('refuses desktop-only calls even for an owner', async () => {
    const up = await upstream();
    const app = proxyApp(OWNER('o'), up.port);
    const response = await app.inject({ method: 'POST', url: '/api/ssh/connect', payload: {} });
    expect(response.statusCode).toBe(403);
    expect(up.seen).toHaveLength(0);
    await app.close();
  });

  it('refuses a caller with no principal and reports a stopped control API', async () => {
    const up = await upstream();
    expect(
      (await proxyApp(undefined, up.port).inject({ method: 'GET', url: '/api/teams' })).statusCode
    ).toBe(403);
    expect(
      (await proxyApp(viewer, null).inject({ method: 'GET', url: '/api/teams' })).statusCode
    ).toBe(503);
    expect(up.seen).toHaveLength(0);
  });

  it('forwards a JSON body for an allowed write', async () => {
    const up = await upstream();
    const app = proxyApp(OWNER('o'), up.port);
    await app.inject({ method: 'POST', url: '/api/teams/a/launch', payload: { cwd: '/x' } });
    expect(JSON.parse(up.seen[0].body)).toEqual({ cwd: '/x' });
    await app.close();
  });
});
