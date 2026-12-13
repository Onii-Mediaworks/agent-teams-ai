import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { API_TOKEN_CHANNELS } from '@features/web-remote/contracts';
import {
  parseBearer,
  TOKEN_ROLES,
  tokenPermissions,
  validateNewToken,
} from '@features/web-remote/core/domain/apiTokens';
import { isRemoteChannelAllowed } from '@features/web-remote/core/domain/channelPolicy';
import { ApiTokenStore } from '@features/web-remote/main/infrastructure/apiTokenStore';
import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
function store(now = () => 1_000_000): { store: ApiTokenStore; file: string } {
  const dir = mkdtempSync(join(tmpdir(), 'tokens-'));
  dirs.push(dir);
  const file = join(dir, 'nested', 'api-tokens.json');
  return { store: new ApiTokenStore(file, now), file };
}

describe('token roles', () => {
  it('never carry approve or admin', () => {
    for (const role of TOKEN_ROLES) {
      const permissions = tokenPermissions(role);
      expect(permissions.has('approve')).toBe(false);
      expect(permissions.has('admin')).toBe(false);
    }
    expect([...tokenPermissions('operator')].sort()).toEqual(['operate', 'view', 'work']);
    expect([...tokenPermissions('viewer')]).toEqual(['view']);
  });
  it('refuses the owner role and bad input', () => {
    expect(() => validateNewToken({ name: 'x', role: 'owner', expiresInDays: null })).toThrow();
    expect(() => validateNewToken({ name: '', role: 'viewer', expiresInDays: null })).toThrow();
    expect(() => validateNewToken({ name: 'x', role: 'viewer', expiresInDays: 0 })).toThrow();
    expect(() => validateNewToken({ name: 'x', role: 'viewer', expiresInDays: 400 })).toThrow();
    expect(validateNewToken({ name: ' build ', role: 'member', expiresInDays: 30 }).name).toBe(
      'build'
    );
  });
  it('is not on the remote channel list', () => {
    for (const channel of Object.values(API_TOKEN_CHANNELS)) {
      expect(isRemoteChannelAllowed(channel)).toBe(false);
    }
  });
});

describe('parseBearer', () => {
  it('reads only a well-formed token', () => {
    expect(parseBearer('Bearer atk_0123456789ab.' + 'a'.repeat(43))).toEqual({
      id: '0123456789ab',
      secret: 'a'.repeat(43),
    });
    for (const bad of [undefined, '', 'Basic abc', 'Bearer nope', 'Bearer atk_x.y']) {
      expect(parseBearer(bad)).toBeNull();
    }
  });
});

describe('ApiTokenStore', () => {
  it('authenticates a new token, keeps only a hash, and shows the secret once', async () => {
    const { store: s, file } = store();
    const { token, secret } = await s.create({ name: 'bot', role: 'operator', expiresInDays: 30 });
    const principal = await s.authenticate(`Bearer ${secret}`);
    expect(principal?.name).toBe('token:bot');
    expect(principal?.permissions.has('operate')).toBe(true);
    expect(principal?.permissions.has('approve')).toBe(false);
    const raw = readFileSync(file, 'utf8');
    expect(raw).not.toContain(secret.split('.')[1]);
    expect(JSON.stringify(await s.list())).not.toContain('hash');
    expect(token.id).toHaveLength(12);
    expect((statSync(file).mode & 0o777).toString(8)).toBe('600');
  });

  it('refuses a wrong secret, an unknown id, a revoked token and an expired one', async () => {
    let now = 1_000_000;
    const { store: s } = store(() => now);
    const { token, secret } = await s.create({ name: 'a', role: 'viewer', expiresInDays: 1 });
    expect(
      await s.authenticate(`Bearer ${secret.replace(/.$/, (c) => (c === 'x' ? 'y' : 'x'))}`)
    ).toBeNull();
    expect(await s.authenticate('Bearer atk_ffffffffffff.' + 'b'.repeat(43))).toBeNull();
    now += 2 * 86_400_000;
    expect(await s.authenticate(`Bearer ${secret}`)).toBeNull();
    now = 1_000_000;
    expect(await s.authenticate(`Bearer ${secret}`)).not.toBeNull();
    await s.revoke(token.id);
    expect(await s.authenticate(`Bearer ${secret}`)).toBeNull();
  });

  it('survives a restart', async () => {
    const { store: s, file } = store();
    const { secret } = await s.create({ name: 'a', role: 'member', expiresInDays: null });
    const again = new ApiTokenStore(file, () => 1_000_000);
    expect(await again.authenticate(`Bearer ${secret}`)).not.toBeNull();
    expect((await again.list())[0].expiresAt).toBeNull();
  });
});

describe('server with tokens', () => {
  it('lets a token call the API within its role, and nowhere else', async () => {
    const { createServer } = await import('node:http');
    const { createHash } = await import('node:crypto');
    const { mkdtemp, writeFile } = await import('node:fs/promises');
    const { createWebRemoteServer } =
      await import('@features/web-remote/main/infrastructure/createWebRemoteServer');
    const { IpcRegistry } = await import('@features/web-remote/main/infrastructure/ipcRegistry');

    const seen: string[] = [];
    const control = createServer((request, response) => {
      seen.push(`${request.method} ${request.url}`);
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"ok":true}');
    });
    await new Promise<void>((resolve) => control.listen(0, '127.0.0.1', resolve));
    const port = (control.address() as { port: number }).port;

    const rendererDir = await mkdtemp(join(tmpdir(), 'tokens-ui-'));
    dirs.push(rendererDir);
    await writeFile(join(rendererDir, 'index.html'), '<html><head></head></html>');
    const { store: tokens } = store();
    const viewer = (await tokens.create({ name: 'v', role: 'viewer', expiresInDays: null })).secret;
    const operator = (await tokens.create({ name: 'o', role: 'operator', expiresInDays: null }))
      .secret;
    const server = await createWebRemoteServer({
      config: {
        tokenHash: createHash('sha256').update('x').digest(),
        host: '127.0.0.1',
        port: 0,
        allowedHosts: [],
      },
      registry: new IpcRegistry(),
      rendererDir,
      log: () => undefined,
      controlPort: () => port,
      apiTokens: tokens,
    });
    const call = (method: 'GET' | 'POST', url: string, token?: string) =>
      server.app.inject({
        method,
        url,
        headers: token ? { authorization: `Bearer ${token}` } : {},
        payload: method === 'POST' ? {} : undefined,
      });

    expect((await call('GET', '/api/teams', viewer)).statusCode).toBe(200);
    expect((await call('POST', '/api/teams/a/launch', viewer)).statusCode).toBe(403);
    expect((await call('POST', '/api/teams/a/launch', operator)).statusCode).toBe(200);
    expect((await call('POST', '/api/config/update', operator)).statusCode).toBe(403);
    expect((await call('POST', '/api/ssh/connect', operator)).statusCode).toBe(403);
    expect((await call('GET', '/api/teams', 'atk_ffffffffffff.' + 'c'.repeat(43))).statusCode).toBe(
      401
    );
    expect((await call('GET', '/api/teams')).statusCode).toBe(401);
    // a token is not a session: the web bridge and the page refuse it
    expect((await call('GET', '/', viewer)).statusCode).toBe(401);
    expect(seen).toEqual(['GET /api/teams', 'POST /api/teams/a/launch']);

    await server.app.close();
    control.close();
  });
});
