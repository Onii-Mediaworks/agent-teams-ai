import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DEFAULT_WEB_UI_SETTINGS } from '@features/web-remote/core/domain/authSettings';
import { API_TOKEN_CHANNELS } from '@features/web-remote/contracts';
import { apiScopeFor } from '@features/web-remote/core/domain/apiPermissions';
import {
  API_SCOPES,
  assertWithinCreator,
  parseBearer,
  principalForToken,
  tokenPermissions,
  validateNewToken,
} from '@features/web-remote/core/domain/apiTokens';
import { scopeForChannel } from '@features/web-remote/core/domain/channelPermissions';
import { isRemoteChannelAllowed } from '@features/web-remote/core/domain/channelPolicy';
import { permitsToken } from '@features/web-remote/core/domain/tokenPolicy';
import { OWNER, type Principal } from '@features/web-remote/core/domain/roles';
import {
  ApiOriginsStore,
  normalizeOrigin,
} from '@features/web-remote/main/infrastructure/apiOriginsStore';
import { ApiTokenStore } from '@features/web-remote/main/infrastructure/apiTokenStore';
import { afterEach, describe, expect, it } from 'vitest';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
function store(now = () => 1_000_000): { store: ApiTokenStore; file: string } {
  const dir = mkdtempSync(join(tmpdir(), 'tokens-'));
  dirs.push(dir);
  const file = join(dir, 'nested', 'api-tokens.json');
  return { store: new ApiTokenStore(file, now), file };
}

const person = (
  name: string,
  ...permissions: Principal['permissions'] extends ReadonlySet<infer P> ? P[] : never
): Principal => ({
  name,
  permissions: new Set(permissions),
});

describe('a token can never exceed the person who makes it', () => {
  const machine = (scopes: string[]) =>
    validateNewToken({ kind: 'machine', name: 'x', scopes, expiresInDays: null });
  const user = (role: string) =>
    validateNewToken({ kind: 'user', name: 'x', user: 'u', role, expiresInDays: null });

  it('requires a current named external assignment and a known issuer', async () => {
    const { store: tokens } = store();
    const settings = {
      ...DEFAULT_WEB_UI_SETTINGS,
      enabled: true,
      ldap: {
        url: 'ldaps://directory.invalid',
        userDnTemplate: 'uid={user}',
        groupSearchBase: '',
        groupFilter: '',
      },
      assignments: {
        users: {} as Record<string, string>,
        groups: { staff: 'owner' },
        fallback: 'owner',
      },
    };
    const creator = { ...OWNER('operator'), source: 'external' as const };
    const request = { name: 'worker', scopes: ['work'], expiresInDays: null };
    const policy = (record: Parameters<typeof permitsToken>[0]) => permitsToken(record, settings);
    await expect(tokens.create(request, creator, policy)).rejects.toThrow(/role/);
    expect(await tokens.list()).toHaveLength(0);
    settings.assignments.users.operator = 'member';
    const { token, secret } = await tokens.create(request, creator, policy);
    expect(permitsToken({ ...token, issuer: undefined, hash: 'unused' }, settings)).toBe(false);
    const header = 'Bearer ' + secret;
    expect(await tokens.authenticate(header, policy)).not.toBeNull();
    settings.assignments.users.operator = 'viewer';
    expect(tokens.isActive(header, policy)).toBe(false);
    expect(await tokens.authenticate(header, policy)).toBeNull();
  });
  it('refuses scopes the creator lacks', () => {
    const viewer = person('v', 'view');
    expect(() => assertWithinCreator(viewer, machine(['read']))).not.toThrow();
    expect(() => assertWithinCreator(viewer, machine(['read', 'teams:operate']))).toThrow(
      /operate/
    );
    expect(() => assertWithinCreator(viewer, machine(['admin:config']))).toThrow(/admin/);
    expect(() => assertWithinCreator(person('w', 'view', 'work'), machine(['work']))).not.toThrow();
    expect(() =>
      assertWithinCreator(person('o', 'view', 'work', 'operate'), machine(['admin:other']))
    ).toThrow();
  });
  it('refuses a user token for a role beyond the creator, including approving', () => {
    const operatorNoApprove = person('o', 'view', 'work', 'operate');
    expect(() => assertWithinCreator(operatorNoApprove, user('member'))).not.toThrow();
    expect(() => assertWithinCreator(operatorNoApprove, user('operator'))).toThrow(/approve/);
    expect(() => assertWithinCreator(operatorNoApprove, user('owner'))).toThrow();
    expect(() => assertWithinCreator(OWNER('boss'), user('owner'))).not.toThrow();
  });
  it('is enforced by the store, and records who made the token', async () => {
    const { store: s } = store();
    await expect(
      s.create(
        { kind: 'machine', name: 'x', scopes: ['admin:config'], expiresInDays: null },
        person('v', 'view')
      )
    ).rejects.toThrow(/cannot give a token/);
    expect(await s.list()).toHaveLength(0);
    const made = await s.create(
      { kind: 'machine', name: 'mine', scopes: ['read'], expiresInDays: null },
      person('v', 'view')
    );
    expect(made.token.createdBy).toBe('v');
  });
  it('lets people see and revoke only their own tokens, and admins everything', async () => {
    const { store: s } = store();
    const a = await s.create(
      { kind: 'machine', name: 'a', scopes: ['read'], expiresInDays: null },
      person('alice', 'view')
    );
    await s.create(
      { kind: 'machine', name: 'b', scopes: ['read'], expiresInDays: null },
      person('bob', 'view')
    );
    expect((await s.list(person('alice', 'view'))).map((t) => t.name)).toEqual(['a']);
    expect(await s.list(OWNER('admin'))).toHaveLength(2);
    await expect(s.revoke(a.token.id, person('bob', 'view'))).rejects.toThrow(/not yours/);
    await s.revoke(a.token.id, person('alice', 'view'));
    expect(await s.list(OWNER('admin'))).toHaveLength(1);
  });
});

describe('user account tokens', () => {
  it('retain the named role but reserve approvals for signed-in people', () => {
    const record = (role: 'viewer' | 'operator' | 'owner') =>
      principalForToken({
        id: 'x',
        name: 'n',
        kind: 'user',
        scopes: [],
        user: 'alex',
        role,
        createdBy: 'test',
        hash: '',
        createdAt: '',
        expiresAt: null,
        lastUsedAt: null,
      });
    expect(record('owner').name).toBe('user:alex');
    expect(record('owner').permissions.has('approve')).toBe(false);
    expect(record('owner').permissions.has('admin')).toBe(true);
    expect(record('operator').permissions.has('approve')).toBe(false);
    expect(record('operator').permissions.has('admin')).toBe(false);
    expect(record('viewer').permissions.has('approve')).toBe(false);
    expect(record('owner').scopes).toBeUndefined();
  });
  it('needs a user and a known role', () => {
    expect(() =>
      validateNewToken({ kind: 'user', name: 'x', user: '', role: 'owner', expiresInDays: null })
    ).toThrow();
    expect(() =>
      validateNewToken({ kind: 'user', name: 'x', user: 'alex', role: 'root', expiresInDays: null })
    ).toThrow();
    expect(
      validateNewToken({
        kind: 'user',
        name: 'x',
        user: ' alex ',
        role: 'member',
        expiresInDays: 30,
      })
    ).toMatchObject({ kind: 'user', user: 'alex', role: 'member' });
  });
  it('machine tokens never carry approve, even with every scope', () => {
    const p = principalForToken({
      id: 'x',
      name: 'n',
      kind: 'machine',
      scopes: [...API_SCOPES],
      user: null,
      role: null,
      createdBy: 'test',
      hash: '',
      createdAt: '',
      expiresAt: null,
      lastUsedAt: null,
    });
    expect(p.name).toBe('machine:n');
    expect(p.permissions.has('approve')).toBe(false);
  });
});

describe('token scopes', () => {
  it('can include admin but never approve', () => {
    expect(tokenPermissions(['admin:config']).has('admin')).toBe(true);
    for (const scope of API_SCOPES) expect(tokenPermissions([scope]).has('approve')).toBe(false);
    expect(tokenPermissions(['read', 'teams:operate'])).toEqual(new Set(['operate', 'view']));
  });
  it('needs at least one real scope', () => {
    expect(() => validateNewToken({ name: 'x', scopes: [], expiresInDays: null })).toThrow();
    expect(() =>
      validateNewToken({ name: 'x', scopes: ['approve'], expiresInDays: null })
    ).toThrow();
    expect(() => validateNewToken({ name: '', scopes: ['read'], expiresInDays: null })).toThrow();
    expect(() => validateNewToken({ name: 'x', scopes: ['read'], expiresInDays: 0 })).toThrow();
    expect(() => validateNewToken({ name: 'x', scopes: ['read'], expiresInDays: 400 })).toThrow();
    expect(validateNewToken({ name: ' b ', scopes: ['read', 'read'], expiresInDays: 30 })).toEqual({
      kind: 'machine',
      name: 'b',
      scopes: ['read'],
      expiresInDays: 30,
    });
  });
  it('maps calls to the scope they need', () => {
    expect(apiScopeFor('GET', '/api/teams')).toBe('read');
    expect(apiScopeFor('POST', '/api/search')).toBe('read');
    expect(apiScopeFor('POST', '/api/teams/a/launch')).toBe('teams:operate');
    expect(apiScopeFor('POST', '/api/config/update')).toBe('admin:config');
    expect(apiScopeFor('POST', '/api/notifications/read-all')).toBe('admin:notifications');
    expect(apiScopeFor('POST', '/api/something-new')).toBe('admin:other');
    expect(apiScopeFor('POST', '/api/ssh/connect')).toBe('deny');
  });
  it('is not on the remote channel list', () => {
    for (const channel of Object.values(API_TOKEN_CHANNELS)) {
      expect(isRemoteChannelAllowed(channel)).toBe(false);
    }
  });
});

describe('bridge scopes', () => {
  it('maps channels to scopes and never lets a token approve', () => {
    expect(scopeForChannel('team:list')).toBe('read');
    expect(scopeForChannel('team:toolApprovalRespond')).toBe('deny');
    expect(scopeForChannel('team:toolApprovalReadFile')).toBe('deny');
    expect(scopeForChannel('config:update')).toBe('admin:config');
    expect(scopeForChannel('team:launch')).toBe('teams:operate');
  });
});

describe('api origins', () => {
  it('accepts only bare origins', () => {
    expect(normalizeOrigin('https://panel.example.com')).toBe('https://panel.example.com');
    expect(normalizeOrigin('http://localhost:5173/')).toBe('http://localhost:5173');
    for (const bad of [
      'panel.example.com',
      'https://a.example.com/path',
      'ftp://a.example.com',
      // eslint-disable-next-line sonarjs/code-eval -- rejected URL fixture, never executed
      'javascript:alert(1)',
      5,
    ]) {
      expect(() => normalizeOrigin(bad)).toThrow();
    }
  });
  it('keeps the list across a restart and starts empty', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'origins-'));
    dirs.push(dir);
    const file = join(dir, 'o.json');
    const a = new ApiOriginsStore(file);
    expect(await a.list()).toEqual([]);
    expect(await a.allows('https://x.example.com')).toBe(false);
    await a.set(['https://x.example.com', 'https://x.example.com']);
    const b = new ApiOriginsStore(file);
    expect(await b.list()).toEqual(['https://x.example.com']);
    expect(await b.allows('https://x.example.com')).toBe(true);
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
    const { token, secret } = await s.create(
      {
        name: 'bot',
        scopes: ['read', 'teams:operate'],
        expiresInDays: 30,
      },
      OWNER('test')
    );
    const principal = await s.authenticate(`Bearer ${secret}`);
    expect(principal?.name).toBe('machine:bot');
    expect(principal?.permissions.has('operate')).toBe(true);
    expect(principal?.scopes?.has('read')).toBe(true);
    const raw = readFileSync(file, 'utf8');
    expect(raw).not.toContain(secret.split('.')[1]);
    expect(JSON.stringify(await s.list())).not.toContain('hash');
    expect(token.id).toHaveLength(12);
    expect((statSync(file).mode & 0o777).toString(8)).toBe('600');
  });

  it('refuses a wrong secret, an unknown id, a revoked token and an expired one', async () => {
    let now = 1_000_000;
    const { store: s } = store(() => now);
    const { token, secret } = await s.create(
      {
        kind: 'machine',
        name: 'a',
        scopes: ['read'],
        expiresInDays: 1,
      },
      OWNER('test')
    );
    expect(
      await s.authenticate(`Bearer ${secret.replace(/.$/, (c) => (c === 'x' ? 'y' : 'x'))}`)
    ).toBeNull();
    expect(await s.authenticate('Bearer atk_ffffffffffff.' + 'b'.repeat(43))).toBeNull();
    now += 2 * 86_400_000;
    expect(await s.authenticate(`Bearer ${secret}`)).toBeNull();
    now = 1_000_000;
    expect(await s.authenticate(`Bearer ${secret}`)).not.toBeNull();
    await s.revoke(token.id, OWNER('test'));
    expect(await s.authenticate(`Bearer ${secret}`)).toBeNull();
  });

  it('survives a restart', async () => {
    const { store: s, file } = store();
    const { secret } = await s.create(
      {
        kind: 'machine',
        name: 'a',
        scopes: ['read'],
        expiresInDays: null,
      },
      OWNER('test')
    );
    const again = new ApiTokenStore(file, () => 1_000_000);
    expect(await again.authenticate(`Bearer ${secret}`)).not.toBeNull();
    expect((await again.list())[0].expiresAt).toBeNull();
  });
});

describe('server with tokens', () => {
  it('lets a token call the API within its scopes, and nowhere else', async () => {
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
    const viewer = (
      await tokens.create(
        { kind: 'machine', name: 'v', scopes: ['read'], expiresInDays: null },
        OWNER('test')
      )
    ).secret;
    const operator = (
      await tokens.create(
        {
          kind: 'machine',
          name: 'o',
          scopes: ['read', 'teams:operate'],
          expiresInDays: null,
        },
        OWNER('test')
      )
    ).secret;
    const admin = (
      await tokens.create(
        {
          kind: 'machine',
          name: 'adm',
          scopes: ['read', 'admin:config'],
          expiresInDays: null,
        },
        OWNER('test')
      )
    ).secret;
    const owner = (
      await tokens.create(
        {
          kind: 'user',
          name: 'own',
          user: 'alex',
          role: 'owner',
          expiresInDays: null,
        },
        OWNER('test')
      )
    ).secret;
    const viewerUser = (
      await tokens.create(
        {
          kind: 'user',
          name: 'vw',
          user: 'sam',
          role: 'viewer',
          expiresInDays: null,
        },
        OWNER('test')
      )
    ).secret;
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
      apiOrigins: {
        allows: (origin: string) => Promise.resolve(origin === 'https://panel.example.com'),
      },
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
    const quote = await call('POST', '/api/teams/a/launch', operator);
    expect(quote.statusCode).toBe(428);
    expect(
      (
        await server.app.inject({
          method: 'POST',
          url: '/api/teams/a/launch',
          headers: {
            authorization: 'Bearer ' + operator,
            'x-activation-confirmation': quote.json().confirmationId,
          },
          payload: {},
        })
      ).statusCode
    ).toBe(200);
    expect((await call('POST', '/api/config/update', operator)).statusCode).toBe(403);
    expect((await call('POST', '/api/config/update', admin)).statusCode).toBe(200);
    expect((await call('POST', '/api/teams/a/launch', admin)).statusCode).toBe(403);
    expect((await call('POST', '/api/notifications/read-all', admin)).statusCode).toBe(403);
    expect((await call('POST', '/api/ssh/connect', operator)).statusCode).toBe(403);
    expect((await call('GET', '/api/teams', 'atk_ffffffffffff.' + 'c'.repeat(43))).statusCode).toBe(
      401
    );
    expect((await call('GET', '/api/teams')).statusCode).toBe(401);
    // a token is not a session: the web bridge and the page refuse it
    expect((await call('GET', '/', viewer)).statusCode).toBe(401);
    // cross-origin: refused unless the operator listed the page, and then only with a token
    const cross = (
      method: 'GET' | 'OPTIONS',
      token?: string,
      origin = 'https://panel.example.com'
    ) =>
      server.app.inject({
        method,
        url: '/api/teams',
        headers: { origin, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      });
    expect((await cross('GET', viewer)).statusCode).toBe(200);
    expect((await cross('GET', viewer)).headers['access-control-allow-origin']).toBe(
      'https://panel.example.com'
    );
    expect((await cross('GET')).statusCode).toBe(403);
    expect((await cross('GET', viewer, 'https://evil.example.com')).statusCode).toBe(403);
    const preflight = await cross('OPTIONS');
    expect(preflight.statusCode).toBe(204);
    expect(String(preflight.headers['access-control-allow-headers'])).toContain('authorization');
    // the bridge takes a token too, by the same scopes
    const bridge = (channel: string, token: string) =>
      server.app.inject({
        method: 'POST',
        url: '/web-remote/invoke',
        headers: { authorization: `Bearer ${token}`, 'x-web-remote-client': 'client-12345' },
        payload: { channel, args: [] },
      });
    expect((await bridge('team:toolApprovalRespond', admin)).statusCode).toBe(403);
    expect((await bridge('team:toolApprovalRespond', owner)).statusCode).toBe(403);
    expect((await bridge('team:toolApprovalRespond', viewerUser)).statusCode).toBe(403);
    expect((await bridge('team:list', viewer)).statusCode).not.toBe(403);
    expect((await bridge('team:launch', viewer)).statusCode).toBe(403);
    // the two cross-origin reads that were allowed; every refused call never reached the control API
    expect(seen).toEqual([
      'GET /api/teams',
      'POST /api/teams/a/launch',
      'POST /api/config/update',
      'GET /api/teams',
      'GET /api/teams',
    ]);

    await server.app.close();
    control.close();
  });
});

describe('token management by signed-in people', () => {
  it('holds the ceiling over HTTP, scopes the list, and refuses tokens managing tokens', async () => {
    const { createHash } = await import('node:crypto');
    const { mkdtemp, writeFile } = await import('node:fs/promises');
    const { createWebRemoteServer } =
      await import('@features/web-remote/main/infrastructure/createWebRemoteServer');
    const { IpcRegistry } = await import('@features/web-remote/main/infrastructure/ipcRegistry');
    const rendererDir = await mkdtemp(join(tmpdir(), 'tokens-ui2-'));
    dirs.push(rendererDir);
    await writeFile(join(rendererDir, 'index.html'), '<html><head></head></html>');
    const { store: tokens } = store();
    // Sessions are faked: the cookie value names the person who "signed in".
    const people: Record<string, Principal> = {
      viewer: person('viewer-sam', 'view'),
      other: person('other-pat', 'view'),
      boss: OWNER('boss'),
    };
    const fakeSignIn = {
      sessions: { logout: () => undefined },
      offers: { token: true, password: false, oidc: false },
      principalFor: (headers: { cookie?: string }) =>
        headers.cookie && people[headers.cookie]
          ? { ...people[headers.cookie], source: 'local' }
          : null,
    };
    const settings = {
      ...DEFAULT_WEB_UI_SETTINGS,
      enabled: true,
      localUsers: { 'viewer-sam': 'hash', boss: 'hash' },
      assignments: { users: { 'viewer-sam': 'viewer', boss: 'owner' }, groups: {}, fallback: null },
    };
    const server = await createWebRemoteServer({
      config: {
        settings,
        tokenHash: createHash('sha256').update('x').digest(),
        host: '127.0.0.1',
        port: 0,
        allowedHosts: [],
      },
      registry: new IpcRegistry(),
      rendererDir,
      log: () => undefined,
      signIn: fakeSignIn as never,
      apiTokens: tokens,
    });
    const call = (method: 'GET' | 'POST' | 'DELETE', url: string, who: string, payload?: object) =>
      server.app.inject({ method, url, headers: { cookie: who }, payload });

    const tooMuch = await call('POST', '/web-remote/tokens', 'viewer', {
      kind: 'machine',
      name: 'x',
      scopes: ['admin:config'],
      expiresInDays: null,
    });
    expect(tooMuch.statusCode).toBe(403);
    expect(tooMuch.json().error).toMatch(/cannot give a token/);

    const mine = await call('POST', '/web-remote/tokens', 'viewer', {
      kind: 'machine',
      name: 'sam-read',
      scopes: ['read'],
      expiresInDays: 30,
    });
    expect(mine.statusCode).toBe(200);
    const { token, secret } = mine.json();
    expect((await call('GET', '/web-remote/tokens', 'viewer')).json()).toHaveLength(1);
    expect((await call('GET', '/web-remote/tokens', 'other')).json()).toHaveLength(0);
    expect((await call('GET', '/web-remote/tokens', 'boss')).json()).toHaveLength(1);
    expect((await call('DELETE', `/web-remote/tokens/${token.id}`, 'other')).statusCode).toBe(403);

    // a token cannot manage tokens, even a powerful user token
    const bossToken = (
      await tokens.create(
        { kind: 'user', name: 'bt', user: 'boss', role: 'owner', expiresInDays: null },
        OWNER('boss')
      )
    ).secret;
    for (const bearer of [secret, bossToken]) {
      const r = await server.app.inject({
        method: 'POST',
        url: '/web-remote/tokens',
        headers: { authorization: `Bearer ${bearer}` },
        payload: { kind: 'machine', name: 'y', scopes: ['read'], expiresInDays: null },
      });
      expect(r.statusCode).toBe(403);
    }

    const actor = (value: string) =>
      server.app.inject({
        method: 'GET',
        url: '/api/app/actor',
        headers: { authorization: 'Bearer ' + value },
      });
    expect((await actor(bossToken)).json()).toMatchObject({
      kind: 'user-token',
      humanOnlyOperations: false,
    });
    settings.assignments.users.boss = 'viewer';
    expect((await actor(bossToken)).statusCode).toBe(401);
    expect((await actor(secret)).statusCode).toBe(200);
    Reflect.deleteProperty(settings.localUsers, 'viewer-sam');
    expect((await actor(secret)).statusCode).toBe(401);
    expect((await call('DELETE', `/web-remote/tokens/${token.id}`, 'viewer')).statusCode).toBe(204);
    await server.app.close();
  });
});
