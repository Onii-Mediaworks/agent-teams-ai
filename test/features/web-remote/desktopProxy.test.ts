// @vitest-environment node
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';

import { registerTeamApiGuard } from '@features/team-sandbox/main';
import { OWNER } from '@features/web-remote/core/domain/roles';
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
