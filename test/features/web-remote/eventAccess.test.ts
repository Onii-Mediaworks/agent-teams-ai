// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { OWNER } from '@features/web-remote/core/domain/roles';
import { ApiTokenStore } from '@features/web-remote/main/infrastructure/apiTokenStore';
import { createWebRemoteServer } from '@features/web-remote/main/infrastructure/createWebRemoteServer';
import { IpcRegistry } from '@features/web-remote/main/infrastructure/ipcRegistry';
import { SignIn } from '@features/web-remote/main/infrastructure/signIn';
import { describe, expect, it, vi } from 'vitest';

describe('event stream access', () => {
  it.each(['revoke', 'expire', 'idle', 'logout'] as const)(
    'checks stream access at heartbeat and before delivery (%s)',
    async (action) => {
      const dir = await mkdtemp(join(tmpdir(), 'event-access-'));
      let now = 1_000_000;
      const tokens = new ApiTokenStore(join(dir, 'tokens.json'), () => now);
      const owner = OWNER('test');
      const { secret, token } = await tokens.create(
        { name: 'monitor', scopes: ['read'], expiresInDays: 1 },
        owner
      );
      const signIn = new SignIn({});
      const session = vi
        .spyOn(signIn, 'principalFor')
        .mockReturnValue(action === 'revoke' || action === 'logout' ? owner : null);
      const origin = 'https://monitor.example.com';
      const server = await createWebRemoteServer({
        config: { host: '127.0.0.1', port: 0, allowedHosts: [] },
        registry: new IpcRegistry(),
        rendererDir: dir,
        apiTokens: tokens,
        apiOrigins: { allows: (value) => Promise.resolve(value === origin) },
        signIn,
        log: () => undefined,
      });
      await server.app.ready();
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      try {
        const result = server.app
          .inject({
            method: 'GET',
            url: '/web-remote/events?client=monitor123',
            headers:
              action === 'logout'
                ? { cookie: 'session=test' }
                : { authorization: `Bearer ${secret}`, origin },
          })
          .then((response) => response);
        await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(0));
        vi.advanceTimersByTime(25_000);
        server.broadcast('team:update', ['visible']);
        if (action === 'revoke') await tokens.revoke(token.id, owner);
        else if (action === 'logout') session.mockReturnValue(null);
        else now += 86_400_000;
        if (action !== 'idle') server.broadcast('team:update', ['hidden']);
        vi.advanceTimersByTime(25_000);
        const response = await result;
        expect(response.statusCode).toBe(200);
        if (action !== 'logout')
          expect(response.headers['access-control-allow-origin']).toBe(origin);
        expect(response.body).toContain(': keepalive');
        expect(response.body).toContain('visible');
        expect(response.body).not.toContain('hidden');
        if (action !== 'logout') expect(session).not.toHaveBeenCalled();
      } finally {
        await server.app.close();
        vi.useRealTimers();
        await rm(dir, { recursive: true, force: true });
      }
    }
  );
});
