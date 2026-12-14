import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useProviderUsageRefresh } from './useProviderUsageRefresh';

import type { ReactNode } from 'react';

interface Sample {
  status: 'ok' | 'missing-key' | 'rate-limited';
}
const flush = async (): Promise<void> => {
  await Promise.resolve();
};

describe('useProviderUsageRefresh', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let visibility: DocumentVisibilityState;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function mount(request: () => Promise<Sample>, revision = 0): void {
    const Probe = (): ReactNode => {
      const { refresh, snapshot } = useProviderUsageRefresh(request, revision);
      return (
        <button type="button" onClick={refresh}>
          {snapshot?.status ?? 'checking'}
        </button>
      );
    };
    act(() => root.render(<Probe />));
  }

  it('loads immediately and every minute only while visible', async () => {
    const request = vi.fn<() => Promise<Sample>>().mockResolvedValue({ status: 'ok' });
    mount(request);
    await act(flush);
    expect(request).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(request).toHaveBeenCalledTimes(2);
    visibility = 'hidden';
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    await act(() => vi.advanceTimersByTimeAsync(180_000));
    expect(request).toHaveBeenCalledTimes(2);
    visibility = 'visible';
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await flush();
    });
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('stops auto-polling on a missing key and still allows an explicit retry', async () => {
    const request = vi.fn<() => Promise<Sample>>().mockResolvedValue({ status: 'missing-key' });
    mount(request);
    await act(flush);
    expect(host.textContent).toBe('missing-key');
    await act(() => vi.advanceTimersByTimeAsync(180_000));
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => {
      host.querySelector('button')?.click();
      await flush();
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('backs off when the provider rate-limits the usage endpoint', async () => {
    const request = vi.fn<() => Promise<Sample>>().mockResolvedValue({ status: 'rate-limited' });
    mount(request);
    await act(flush);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(request).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(request).toHaveBeenCalledTimes(2);
  });
});
