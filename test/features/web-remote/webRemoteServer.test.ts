// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { decodeWire, encodeWire } from '../../../src/features/web-remote/contracts';
import { DEFAULT_WEB_UI_SETTINGS } from '../../../src/features/web-remote/core/domain/authSettings';
import { isRemoteChannelAllowed } from '../../../src/features/web-remote/core/domain/channelPolicy';
import {
  createWebRemoteServer,
  type WebRemoteServer,
} from '../../../src/features/web-remote/main/infrastructure/createWebRemoteServer';
import { IpcRegistry } from '../../../src/features/web-remote/main/infrastructure/ipcRegistry';
import { SessionAuth } from '../../../src/features/web-remote/main/infrastructure/sessionAuth';
import { readWebRemoteConfig } from '../../../src/features/web-remote/main/infrastructure/webRemoteConfig';

const TOKEN = 'synthetic-test-token';
const TOKEN_HASH = createHash('sha256').update(TOKEN).digest();
const CLIENT = { 'x-web-remote-client': 'test-client-1' };

describe('web remote server', () => {
  let rendererDir: string;
  let server: WebRemoteServer;
  const calls: string[] = [];

  beforeAll(async () => {
    rendererDir = await mkdtemp(join(tmpdir(), 'web-remote-'));
    await writeFile(join(rendererDir, 'index.html'), '<html><head></head><body>app</body></html>');
    const registry = new IpcRegistry();
    const ipcMain = {
      handle: () => undefined,
      removeHandler: () => undefined,
      on: () => undefined,
      removeAllListeners: () => undefined,
    };
    registry.capture(ipcMain);
    const capture = ipcMain as unknown as Parameters<IpcRegistry['capture']>[0];
    capture.handle('team:list', (_event, filter) => {
      calls.push('team:list');
      return { success: true, data: [filter] };
    });
    capture.handle('terminal:spawn', () => {
      calls.push('terminal:spawn');
    });
    server = await createWebRemoteServer({
      config: { tokenHash: TOKEN_HASH, host: '127.0.0.1', port: 0, allowedHosts: [] },
      registry,
      rendererDir,
      log: () => undefined,
    });
  });

  afterAll(async () => {
    await server.app.close();
    await rm(rendererDir, { recursive: true, force: true });
  });

  const signIn = async (): Promise<string> => {
    const response = await server.app.inject({
      method: 'POST',
      url: '/login',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: `token=${TOKEN}`,
    });
    expect(response.statusCode).toBe(303);
    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    return cookie.split(';')[0];
  };

  const invoke = (channel: string, headers: Record<string, string>) =>
    server.app.inject({
      method: 'POST',
      url: '/web-remote/invoke',
      headers: { ...CLIENT, ...headers },
      payload: { channel, args: ['x'] },
    });

  it.each(['/', '/index.html', '/web-remote-bridge.js', '/web-remote/events?client=abcdefgh'])(
    'serves nothing at %s without a session',
    async (url) => {
      const response = await server.app.inject({ method: 'GET', url });
      expect(response.statusCode).toBe(401);
    }
  );

  it('refuses calls without a session, or with a made-up one', async () => {
    expect((await invoke('team:list', {})).statusCode).toBe(401);
    expect((await invoke('team:list', { cookie: 'agent_teams_session=guess' })).statusCode).toBe(
      401
    );
    expect(calls).toEqual([]);
  });

  it('refuses a wrong token', async () => {
    const response = await server.app.inject({
      method: 'POST',
      url: '/login',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'token=wrong',
    });
    expect(response.statusCode).toBe(401);
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('runs an allowed call for a signed-in browser', async () => {
    const response = await invoke('team:list', { cookie: await signIn() });
    expect(response.statusCode).toBe(200);
    expect(decodeWire(response.json().value)).toEqual({ success: true, data: ['x'] });
  });

  it('refuses desktop-only calls even when signed in', async () => {
    const response = await invoke('terminal:spawn', { cookie: await signIn() });
    expect(response.statusCode).toBe(403);
    expect(calls).not.toContain('terminal:spawn');
  });

  it('refuses cross-origin requests and unknown host names', async () => {
    const cookie = await signIn();
    expect(
      (await invoke('team:list', { cookie, origin: 'https://attacker.example' })).statusCode
    ).toBe(403);
    expect((await invoke('team:list', { cookie, host: 'attacker.example' })).statusCode).toBe(403);
  });

  it('adds the bridge script to the desktop page', async () => {
    const response = await server.app.inject({
      method: 'GET',
      url: '/',
      headers: { cookie: await signIn() },
    });
    expect(response.body).toContain('<script src="./web-remote-bridge.js"></script></head>');
  });
});

describe('web remote roles', () => {
  it('lets a viewer read but not act', async () => {
    const rendererDir = await mkdtemp(join(tmpdir(), 'web-remote-'));
    await writeFile(join(rendererDir, 'index.html'), '<html></html>');
    const registry = new IpcRegistry();
    const server = await createWebRemoteServer({
      config: {
        host: '127.0.0.1',
        port: 0,
        allowedHosts: [],
        settings: {
          ...DEFAULT_WEB_UI_SETTINGS,
          proxy: {
            userHeader: 'x-user',
            groupsHeader: '',
            secretHeader: 'x-secret',
            secret: 'synthetic-proxy-secret',
          },
          assignments: { users: { vic: 'viewer' }, groups: {}, fallback: null },
        },
      },
      registry,
      rendererDir,
      log: () => undefined,
    });
    const call = (channel: string) =>
      server.app.inject({
        method: 'POST',
        url: '/web-remote/invoke',
        headers: { ...CLIENT, 'x-user': 'vic', 'x-secret': 'synthetic-proxy-secret' },
        payload: { channel, args: [] },
      });

    expect((await call('team:launch')).statusCode).toBe(403);
    // Allowed through; there is simply no handler in this test.
    expect((await call('team:list')).statusCode).toBe(200);

    await server.app.close();
    await rm(rendererDir, { recursive: true, force: true });
  });
});

describe('web remote sign-in', () => {
  it('throttles repeated failures, then recovers', () => {
    let now = 0;
    const auth = new SessionAuth(TOKEN_HASH, () => now);
    for (let attempt = 0; attempt < 10; attempt++) auth.login('wrong');
    expect(auth.login(TOKEN).status).toBe('throttled');
    now = 61_000;
    expect(auth.login(TOKEN).status).toBe('ok');
  });

  it('expires idle sessions', () => {
    let now = 0;
    const auth = new SessionAuth(TOKEN_HASH, () => now);
    const result = auth.login(TOKEN);
    const cookie = `agent_teams_session=${result.status === 'ok' ? result.sessionId : ''}`;
    expect(auth.accept(cookie)).toBe(true);
    now = 13 * 60 * 60_000;
    expect(auth.accept(cookie)).toBe(false);
  });
});

describe('web remote configuration', () => {
  const hash = TOKEN_HASH.toString('hex');

  it('is off unless a token hash is set', () => {
    expect(readWebRemoteConfig({})).toBeNull();
  });

  it('listens on loopback by default', () => {
    expect(readWebRemoteConfig({ AGENT_TEAMS_WEB_UI_TOKEN_SHA256: hash })?.host).toBe('127.0.0.1');
  });

  it('refuses a plain token in place of a hash', () => {
    expect(() => readWebRemoteConfig({ AGENT_TEAMS_WEB_UI_TOKEN_SHA256: TOKEN })).toThrow();
  });

  it('refuses to listen beyond loopback without named hosts', () => {
    expect(() =>
      readWebRemoteConfig({
        AGENT_TEAMS_WEB_UI_TOKEN_SHA256: hash,
        AGENT_TEAMS_WEB_UI_HOST: '0.0.0.0',
      })
    ).toThrow(/ALLOWED_HOSTS/);
  });
});

describe('web remote channel policy', () => {
  it.each([
    'terminal:spawn',
    'editor:writeFile',
    'shell:openPath',
    'apiKeys:lookup',
    'updater:install',
    'cliInstaller:install',
    'window:close',
    'config:selectFolders',
    'config:openInEditor',
    'some-new-channel',
  ])('keeps %s on the desktop', (channel) => {
    expect(isRemoteChannelAllowed(channel)).toBe(false);
  });

  it.each(['team:list', 'team:toolApprovalRespond', 'team:toolApprovalEvent', 'schedule:list'])(
    'allows %s',
    (channel) => {
      expect(isRemoteChannelAllowed(channel)).toBe(true);
    }
  );
});

describe('web remote wire format', () => {
  it('keeps the values JSON would lose', () => {
    const value = {
      missing: undefined,
      when: new Date(0),
      bytes: new Uint8Array([0, 127, 255]),
      map: new Map([['a', new Set([1])]]),
      lookalike: { $wire: 'date', data: 'not a date' },
    };
    expect(decodeWire(JSON.parse(JSON.stringify(encodeWire(value))))).toEqual(value);
  });
});
