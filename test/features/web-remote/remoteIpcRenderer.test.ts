import { describe, expect, it, vi } from 'vitest';

import {
  createRemoteIpcRenderer,
  type EventStream,
} from '../../../src/features/web-remote/preload/remoteIpcRenderer';

function setup(reply: unknown, confirmActivation?: (message: string) => boolean) {
  const stream: EventStream = { readyState: 0, onopen: null, onerror: null, onmessage: null };
  const fetch = vi.fn(() => Promise.resolve(new Response(JSON.stringify(reply))));
  const reload = vi.fn();
  const ipc = createRemoteIpcRenderer({
    clientId: 'client-1',
    confirmActivation,
    openEvents: () => stream,
    fetch,
    reload,
  });
  return { ipc, stream, fetch, reload };
}

describe('browser ipcRenderer', () => {
  it('waits for the event stream before calling, then returns the result', async () => {
    const { ipc, stream, fetch } = setup({ ok: true, value: 7 });
    const result = ipc.invoke('team:list');
    await Promise.resolve();
    expect(fetch).not.toHaveBeenCalled();
    stream.onopen?.();
    await expect(result).resolves.toBe(7);
  });

  it.each([true, false])(
    'only retries the quoted launch on explicit acceptance (%s)',
    async (accepted) => {
      const confirm = vi.fn(() => accepted);
      const { ipc, stream, fetch } = setup({ ok: true, value: 7 }, confirm);
      fetch.mockResolvedValueOnce(
        Response.json(
          {
            code: 'activation_confirmation_required',
            error: 'Cost confirmation needed',
            confirmationId: 'quoted',
            operation: 'team:launch',
            models: [{ provider: 'codex', model: 'm', billing: 'api' }],
          },
          { status: 428 }
        )
      );
      stream.onopen?.();
      const call = ipc.invoke('team:launch', { teamName: 'alpha' });
      if (accepted) {
        await expect(call).resolves.toBe(7);
        expect(fetch).toHaveBeenLastCalledWith(
          expect.any(String),
          expect.objectContaining({
            headers: expect.objectContaining({ 'x-activation-confirmation': 'quoted' }),
          })
        );
      } else {
        await expect(call).rejects.toThrow('Cost confirmation needed');
        expect(fetch).toHaveBeenCalledOnce();
      }
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining('codex · m · api'));
    }
  );
  it('rejects with the server message when a call is refused', async () => {
    const { ipc, stream } = setup({ ok: false, error: 'only in the desktop app' });
    stream.onopen?.();
    await expect(ipc.invoke('terminal:spawn')).rejects.toThrow('only in the desktop app');
  });

  it('delivers events to listeners until they are removed', () => {
    const { ipc, stream } = setup(null);
    const listener = vi.fn();
    ipc.on('team:change', listener);
    stream.onmessage?.({ data: JSON.stringify({ channel: 'team:change', args: [1] }) });
    ipc.removeListener('team:change', listener);
    stream.onmessage?.({ data: JSON.stringify({ channel: 'team:change', args: [2] }) });
    expect(listener.mock.calls).toEqual([[{}, 1]]);
  });

  it('reloads after a reconnect, because events were missed', () => {
    const { stream, reload } = setup(null);
    stream.onopen?.();
    expect(reload).not.toHaveBeenCalled();
    stream.onopen?.();
    expect(reload).toHaveBeenCalledOnce();
  });
});

it('manages browser tokens through same-origin REST without exposing desktop settings', async () => {
  const { browserTokens } = await import('../../../src/features/web-remote/preload/browserTokens');
  const send = vi
    .fn()
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json({ secret: 'shown-once' }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ error: 'Sign in required' }, { status: 403 }));
  const api = browserTokens(send);
  const request = {
    kind: 'machine' as const,
    name: 'reader',
    scopes: ['read' as const],
    teamName: 'alpha',
    expiresInDays: 1,
  };
  expect(await api.listApiTokens?.()).toEqual([]);
  expect(await api.createApiToken?.(request)).toMatchObject({ secret: 'shown-once' });
  expect(send).toHaveBeenCalledWith(
    '/web-remote/tokens',
    expect.objectContaining({
      method: 'POST',
      credentials: 'same-origin',
      body: JSON.stringify(request),
    })
  );
  await api.revokeApiToken?.('id');
  expect(send).toHaveBeenCalledWith(
    '/web-remote/tokens/id',
    expect.objectContaining({ method: 'DELETE' })
  );
  await expect(api.listApiTokens?.()).rejects.toThrow('Sign in required');
  expect(api.setApiOrigins).toBeUndefined();
});
