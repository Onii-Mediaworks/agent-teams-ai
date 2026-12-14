// @vitest-environment node
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';

import { registerTeamApiGuard } from '@features/team-sandbox/main';
import { OWNER } from '@features/web-remote/core/domain/roles';
import { createActivationGate } from '@features/web-remote/main/infrastructure/activation';
import {
  IpcRegistry,
  type CapturableIpcMain,
} from '@features/web-remote/main/infrastructure/ipcRegistry';
import { registerApiProxy } from '@features/web-remote/main/infrastructure/apiProxy';
import Fastify from 'fastify';
import { it, expect, vi } from 'vitest';

const send = vi.hoisted(() => vi.fn());
vi.mock('node:http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:http')>()),
  request: send,
}));

it('passes an authorized write through the desktop guard without browser credentials', async () => {
  const local = Fastify();
  registerTeamApiGuard(local, {});
  local.post('/api/config/update', async (req) => ({ saved: req.body }));
  const proxy = Fastify();
  registerApiProxy(proxy, {
    principalOf: () => OWNER('operator'),
    controlPort: () => 1234,
    log: vi.fn(),
  });
  forwardTo(local);
  try {
    const url = '/api/config/update?demo=true';
    const response = await proxy.inject({
      method: 'POST',
      url,
      headers: {
        cookie: 'session=example',
        authorization: 'Bearer example',
        'x-agent-teams-ticket': 'untrusted',
      },
      payload: { example: true },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ saved: { example: true } });
    const { headers } = send.mock.calls[0][0];
    expect(headers.authorization).toBeUndefined();
    expect(headers.cookie).toBeUndefined();
    expect(headers['x-agent-teams-ticket']).not.toBe('untrusted');
    expect(
      (await local.inject({ method: 'POST', url, headers, payload: { example: true } })).statusCode
    ).toBe(401);
  } finally {
    await proxy.close();
    await local.close();
  }
});

function forwardTo(local: import('fastify').FastifyInstance) {
  send.mockImplementation(({ method, path, headers }, respond) => {
    const stream = new EventEmitter();
    return Object.assign(stream, {
      destroy: vi.fn(),
      end: async (payload: string) => {
        const result = await local.inject({ method, url: path, headers, payload });
        respond(
          Object.assign(Readable.from([result.body]), {
            headers: result.headers,
            statusCode: result.statusCode,
          })
        );
      },
    });
  });
}

it('quotes the saved mixed roster before issuing a launch ticket and consumes the quote once', async () => {
  const registry = new IpcRegistry();
  const ipc: CapturableIpcMain = {
    handle: vi.fn(),
    on: vi.fn(),
    removeHandler: vi.fn(),
    removeAllListeners: vi.fn(),
  };
  registry.capture(ipc);
  ipc.handle('team:getSavedRequest', () => ({
    success: true,
    data: {
      providerId: 'codex',
      model: 'included',
      syncModelsWithLead: true,
      members: [{ providerId: 'anthropic', model: 'metered' }],
    },
  }));
  ipc.handle('cliInstaller:getProviderStatus', (_, providerId) => ({
    success: true,
    data: {
      providerId,
      authenticated: true,
      verificationState: 'verified',
      authMethod: providerId === 'codex' ? 'chatgpt' : 'api_key',
      modelCatalog: {
        providerId,
        status: 'ready',
        staleAt: new Date(Date.now() + 600000).toISOString(),
        models: [{ id: 'included' }, { id: 'metered' }],
      },
    },
  }));
  const local = Fastify();
  const proxy = Fastify();
  registerTeamApiGuard(local, {});
  local.post('/api/teams/alpha/launch', async () => ({ started: true }));
  registerApiProxy(proxy, {
    activation: createActivationGate(registry),
    principalOf: () => OWNER('operator'),
    controlPort: () => 1234,
    log: vi.fn(),
  });
  send.mockClear();
  forwardTo(local);
  const call = (id?: string) =>
    proxy.inject({
      method: 'POST',
      url: '/api/teams/alpha/launch',
      headers: id ? { 'x-activation-confirmation': id } : {},
      payload: { members: [] },
    });
  try {
    const quote = await call();
    expect(quote.statusCode).toBe(428);
    expect(quote.json()).toMatchObject({
      models: [
        { model: 'included', billing: 'subscription' },
        { model: 'metered', billing: 'api' },
      ],
    });
    expect(send).not.toHaveBeenCalled();
    expect((await call(quote.json().confirmationId)).json()).toEqual({ started: true });
    expect((await call(quote.json().confirmationId)).statusCode).toBe(428);
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0].headers['x-activation-confirmation']).toBeUndefined();
  } finally {
    await proxy.close();
    await local.close();
  }
});
