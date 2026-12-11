/**
 * With "minimize to tray" on, closing or minimizing the window hides it and the
 * app keeps running: teams carry on and notifications still arrive.
 */
export interface TrayWindow {
  hide(): void;
  show(): void;
  focus(): void;
  restore(): void;
  isMinimized(): boolean;
  isDestroyed(): boolean;
  on(event: 'minimize' | 'blur', listener: () => void): unknown;
}

export interface TrayPresenceDeps {
  isEnabled(): boolean;
  /** Puts the icon in the tray. `open` and `quit` are its menu. */
  createTray(actions: { open: () => void; quit: () => void }): { destroy(): void };
  notify(message: { title: string; body: string }, onClick: () => void): void;
  quit(): void;
}

export function revealWindow(window: TrayWindow | null): void {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

export function createTrayPresence(deps: TrayPresenceDeps) {
  let tray: { destroy(): void } | null = null;
  let current: TrayWindow | null = null;
  let explained = false;

  /** Adds or removes the icon to match the setting. */
  const sync = (): void => {
    if (!deps.isEnabled()) {
      tray?.destroy();
      tray = null;
      return;
    }
    tray ??= deps.createTray({
      open: () => revealWindow(current),
      quit: () => {
        // Quitting may need a confirmation, which has to be visible.
        revealWindow(current);
        deps.quit();
      },
    });
  };

  /** True when the window went to the tray, so it must not be closed. */
  const hideToTray = (window: TrayWindow): boolean => {
    try {
      sync();
    } catch {
      return false; // No tray, so hiding would leave no way back.
    }
    if (!tray) return false;
    window.hide();
    if (!explained) {
      explained = true;
      deps.notify(
        {
          title: 'Agent Teams is still running',
          body: 'It is in the system tray. Use the tray icon to open or quit it.',
        },
        () => revealWindow(window)
      );
    }
    return true;
  };

  return {
    attach(window: TrayWindow): void {
      current = window;
      const refresh = (): void => {
        try {
          sync();
        } catch {
          // A desktop without a tray: the window keeps behaving normally.
        }
      };
      refresh();
      // The setting is changed in the window, so leaving it is when to catch up.
      window.on('blur', refresh);
      window.on('minimize', () => void hideToTray(window));
    },
    hideOnClose: hideToTray,
  };
}
