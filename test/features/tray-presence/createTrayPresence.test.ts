// @vitest-environment node
import { createTrayPresence } from '@features/tray-presence/main/createTrayPresence';
import { describe, expect, it, vi } from 'vitest';

function setup(enabled = true) {
  const listeners: Record<string, () => void> = {};
  const window = {
    hide: vi.fn(),
    show: vi.fn(),
    focus: vi.fn(),
    restore: vi.fn(),
    isMinimized: () => false,
    isDestroyed: () => false,
    on: (event: string, listener: () => void) => {
      listeners[event] = listener;
    },
  };
  const state = { enabled };
  const tray = { destroy: vi.fn() };
  const deps = {
    isEnabled: () => state.enabled,
    createTray: vi.fn((_actions: { open: () => void; quit: () => void }) => tray),
    notify: vi.fn(),
    quit: vi.fn(),
  };
  const presence = createTrayPresence(deps);
  presence.attach(window);
  return { presence, window, listeners, state, tray, deps };
}

describe('minimize to tray', () => {
  it('leaves the window alone while the setting is off', () => {
    const { presence, window, deps } = setup(false);
    expect(presence.hideOnClose(window)).toBe(false);
    expect(window.hide).not.toHaveBeenCalled();
    expect(deps.createTray).not.toHaveBeenCalled();
  });

  it('hides on close and on minimize, and explains it once', () => {
    const { presence, window, listeners, deps } = setup();
    expect(presence.hideOnClose(window)).toBe(true);
    listeners.minimize();
    expect(window.hide).toHaveBeenCalledTimes(2);
    expect(deps.notify).toHaveBeenCalledTimes(1);
    expect(deps.createTray).toHaveBeenCalledTimes(1);
  });

  it('shows the window again from the tray, also before quitting', () => {
    const { window, deps } = setup();
    const actions = deps.createTray.mock.calls[0][0];
    actions.open();
    actions.quit();
    expect(window.show).toHaveBeenCalledTimes(2);
    expect(deps.quit).toHaveBeenCalledTimes(1);
  });

  it('removes the icon when the setting is turned off', () => {
    const { listeners, state, tray } = setup();
    state.enabled = false;
    listeners.blur();
    expect(tray.destroy).toHaveBeenCalled();
  });

  it('never hides the window when there is no tray to bring it back', () => {
    const { presence, window, deps, state } = setup(false);
    state.enabled = true;
    deps.createTray.mockImplementation(() => {
      throw new Error('no tray');
    });
    expect(presence.hideOnClose(window)).toBe(false);
    expect(window.hide).not.toHaveBeenCalled();
  });
});
