// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  DEFAULT_WEB_UI_SETTINGS,
  parseWebUiSettings,
} from '@features/web-remote/core/domain/authSettings';
import { API_SCOPES } from '@features/web-remote/core/domain/apiPermissions';
import { OWNER } from '@features/web-remote/core/domain/roles';
import { ApiTokenStore } from '@features/web-remote/main/infrastructure/apiTokenStore';
import { createWebRemoteServer } from '@features/web-remote/main/infrastructure/createWebRemoteServer';
import {
  IpcRegistry,
  type CapturableIpcMain,
} from '@features/web-remote/main/infrastructure/ipcRegistry';
import { SESSION_COOKIE } from '@features/web-remote/main/infrastructure/sessionAuth';
import { SignIn } from '@features/web-remote/main/infrastructure/signIn';
import { browserTokens } from '@features/web-remote/preload/browserTokens';
import { draftFrom, updateFrom } from '@features/web-remote/renderer/signInDraft';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

it('keeps local access disabled until explicitly saved in the desktop form', () => {
  const draft = draftFrom(DEFAULT_WEB_UI_SETTINGS);
  expect(draft.allowLocalWithoutSignIn).toBe(false);
  const { settings } = updateFrom(
    { ...draft, method: 'local', allowLocalWithoutSignIn: true },
    DEFAULT_WEB_UI_SETTINGS
  );
  expect(draftFrom(parseWebUiSettings(settings)).allowLocalWithoutSignIn).toBe(true);
  expect(
    parseWebUiSettings({ ...settings, allowLocalWithoutSignIn: 'false' }).allowLocalWithoutSignIn
  ).toBe(false);
  expect(
    updateFrom({ ...draft, method: 'none', allowLocalWithoutSignIn: true }, DEFAULT_WEB_UI_SETTINGS)
      .settings.allowLocalWithoutSignIn
  ).toBe(false);
});

describe('direct local access on a web origin with named sign-in', () => {
  const settings = {
    ...DEFAULT_WEB_UI_SETTINGS,
    enabled: true,
    localUsers: { viewer: 'synthetic' },
    assignments: { users: { viewer: 'viewer' }, groups: {}, fallback: null },
  };
  let tokens: ApiTokenStore;
  const handler = vi.fn(() => ({ ok: true }));
  const signIn = new SignIn({ settings });
  let server: Awaited<ReturnType<typeof createWebRemoteServer>>;
  let dir: string;
  const get = (
    remoteAddress = '127.0.0.1',
    headers: Record<string, string> = {},
    url = '/api/app/actor'
  ) => server.app.inject({ url, remoteAddress, headers: { host: 'localhost:3470', ...headers } });
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'local-access-'));
    tokens = new ApiTokenStore(join(dir, 'tokens.json'));
    const registry = new IpcRegistry();
    const ipc: CapturableIpcMain = {
      handle: vi.fn(),
      on: vi.fn(),
      removeHandler: vi.fn(),
      removeAllListeners: vi.fn(),
    };
    registry.capture(ipc);
    ipc.handle('teamSetup:draft', handler);
    server = await createWebRemoteServer({
      config: { host: '0.0.0.0', port: 3470, allowedHosts: ['teams.example'], settings },
      registry,
      rendererDir: dir,
      log: vi.fn(),
      signIn,
      apiTokens: tokens,
      setPaidActivation: (enabled) =>
        Promise.resolve((settings.allowAutomatedPaidActivation = enabled)),
    });
  });
  afterAll(async () => {
    await server.app.close();
    await rm(dir, { recursive: true, force: true });
  });
  it('allows automated paid activation independently of local sign-in and workflow approvals', async () => {
    expect(settings.allowAutomatedPaidActivation).toBe(false);
    expect(
      parseWebUiSettings({ allowAutomatedPaidActivation: 'true' }).allowAutomatedPaidActivation
    ).toBe(false);
    const { secret } = await tokens.create(
      { name: 'service', scopes: [...API_SCOPES], expiresInDays: null },
      OWNER('test')
    );
    const machine = { authorization: 'Bearer ' + secret };
    const invoke = (headers: Record<string, string>, channel = 'teamSetup:draft') =>
      server.app.inject({
        method: 'POST',
        url: '/web-remote/invoke',
        remoteAddress: '127.0.0.1',
        headers: { host: 'localhost:3470', 'x-web-remote-client': 'machine-local', ...headers },
        payload: { channel, args: [{ goal: 'plan', providerId: 'codex' }] },
      });
    expect((await invoke(machine)).statusCode).toBe(428);
    const browser = browserTokens(async (url, init) => {
      const result = await server.app.inject({
        method: init?.method as 'GET' | 'POST',
        url: String(url),
        headers: { ...machine, ...(init?.headers as Record<string, string>) },
        payload: init?.body as string | undefined,
      });
      return new Response(result.body, { status: result.statusCode });
    });
    expect(await browser.getPaidActivation?.()).toBe(false);
    expect(await browser.setPaidActivation?.(true)).toBe(true);
    expect(await browser.getPaidActivation?.()).toBe(true);
    try {
      expect((await invoke({})).statusCode).toBe(401);
      settings.allowLocalWithoutSignIn = true;
      for (const headers of [machine, {}]) {
        expect((await get(undefined, headers)).json().automaticPaidActivation).toBe(true);
        expect((await invoke(headers)).statusCode).toBe(200);
        expect((await invoke(headers, 'team:toolApprovalRespond')).statusCode).toBe(403);
      }
      expect(handler).toHaveBeenCalledTimes(2);
    } finally {
      await browser.setPaidActivation?.(false);
      settings.allowLocalWithoutSignIn = false;
    }
    expect((await invoke(machine)).statusCode).toBe(428);
  });
  it('accepts only a direct local peer with a loopback host when enabled', async () => {
    expect((await get()).statusCode).toBe(401);
    settings.allowLocalWithoutSignIn = true;
    try {
      for (const addr of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
        expect((await get(addr)).json()).toMatchObject({
          name: 'local client',
          kind: 'machine',
          scopes: [...API_SCOPES],
          permissions: ['view', 'work', 'operate', 'admin'],
          humanOnlyOperations: false,
        });
      }
      expect((await get('192.0.2.1')).statusCode).toBe(401);
      expect((await get('192.0.2.1', { 'x-forwarded-for': '127.0.0.1' })).statusCode).toBe(401);
      const deniedHeaders: Record<string, string>[] = [
        { host: 'teams.example' },
        { 'x-forwarded-for': '192.0.2.1' },
        { forwarded: 'for=192.0.2.1' },
        { 'sec-fetch-site': 'cross-site' },
        { authorization: 'Bearer invalid' },
        { cookie: SESSION_COOKIE + '=stale' },
      ];
      for (const headers of deniedHeaders) {
        expect((await get(undefined, headers)).statusCode).toBe(401);
      }
      expect((await get(undefined, { origin: 'https://other.example' })).statusCode).toBe(403);
      expect((await get(undefined, {}, '/web-remote/tokens')).statusCode).toBe(403);
      const invoke = (channel: string) =>
        server.app.inject({
          method: 'POST',
          url: '/web-remote/invoke',
          remoteAddress: '127.0.0.1',
          headers: { host: 'localhost:3470', 'x-web-remote-client': 'machine-local' },
          payload: { channel, args: [] },
        });
      expect((await invoke('team:toolApprovalRespond')).statusCode).toBe(403);
      expect((await invoke('teamSetup:draft')).statusCode).toBe(428);
      const result = signIn.sessions.start({
        name: 'viewer',
        source: 'local',
        permissions: new Set(['view']),
      });
      if (result.status !== 'ok') throw Error('No session');
      for (const peer of ['127.0.0.1', '192.0.2.1']) {
        expect(
          (await get(peer, { cookie: SESSION_COOKIE + '=' + result.sessionId })).json()
        ).toMatchObject({ name: 'viewer', permissions: ['view'] });
      }
    } finally {
      settings.allowLocalWithoutSignIn = false;
    }
    expect((await get()).statusCode).toBe(401);
  });
});

it('requires explicit tokenless mode on a loopback controller and never falls back', async () => {
  const { createWebControls } = createRequire(import.meta.url)(
    '../../../agent-teams-controller/src/webControls.js'
  );
  const send = vi
    .fn<(url: URL, init: RequestInit) => Promise<Response>>()
    .mockResolvedValue(Response.json({ name: 'local client' }));
  const options = { baseUrl: 'http://127.0.0.1:3470', fetch: send };
  expect(() => createWebControls(options)).toThrow('API token required');
  const local = { ...options, localWithoutSignIn: true };
  expect(() => createWebControls({ ...local, baseUrl: 'https://teams.example' })).toThrow();
  expect(() => createWebControls({ ...local, token: 'example' })).toThrow();
  await createWebControls(local).getActor();
  expect(send.mock.calls[0][1].headers).not.toHaveProperty('authorization');
  expect(send.mock.calls[0][1].credentials).toBe('omit');
  send.mockResolvedValueOnce(Response.json({ error: 'Unauthorized' }, { status: 401 }));
  await expect(
    createWebControls({ ...options, token: 'invalid' }).getActor()
  ).rejects.toMatchObject({ status: 401 });
  expect(send).toHaveBeenCalledTimes(2);
});
