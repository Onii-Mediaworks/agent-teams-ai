// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { WebUiSection } from '@features/web-remote/renderer';

const api = vi.hoisted(() => ({
  listApiTokens: vi.fn(),
  getApiOrigins: undefined as undefined | (() => void),
  getPaidActivation: vi.fn(),
  setPaidActivation: vi.fn(),
  webUiSettings: { get: vi.fn().mockResolvedValue({ settings: { enabled: false } }) },
}));
vi.mock('@renderer/api', () => ({ api }));
vi.mock('@features/localization/renderer', () => ({
  useAppTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@features/web-remote/renderer/SignInDialog', () => ({ SignInDialog: () => null }));
vi.mock('@features/web-remote/renderer/ApiTokensSection', () => ({ ApiTokensSection: () => null }));

it.each(['desktop', 'browser'])(
  'saves the shared paid activation switch in the %s panel',
  async (mode) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.clearAllMocks();
    api.getApiOrigins = mode === 'desktop' ? vi.fn() : undefined;
    let enabled = false;
    api.getPaidActivation.mockImplementation(() => Promise.resolve(enabled));
    api.setPaidActivation.mockImplementation((value: boolean) => {
      enabled = value;
      return Promise.resolve(value);
    });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      await act(async () => root.render(<WebUiSection />));
      const toggle = host.querySelector<HTMLButtonElement>('#web-ui-paid-activation');
      expect(toggle?.getAttribute('aria-checked')).toBe('false');
      await act(async () => toggle?.click());
      expect(api.setPaidActivation).toHaveBeenCalledWith(true);
      expect(toggle?.getAttribute('aria-checked')).toBe('true');
      if (mode === 'browser') expect(api.webUiSettings.get).not.toHaveBeenCalled();
    } finally {
      act(() => root.unmount());
      host.remove();
      vi.unstubAllGlobals();
    }
  }
);
