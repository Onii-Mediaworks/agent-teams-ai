/**
 * Records the handlers the app registers on `ipcMain`, so a remote session can
 * call the same code the desktop UI calls.
 */
type Handler = (event: unknown, ...args: unknown[]) => unknown;

export interface RemoteSender {
  /** Negative, so it can never match a real WebContents id. */
  readonly id: number;
  isDestroyed(): boolean;
  send(channel: string, ...args: unknown[]): void;
  once(): void;
  on(): void;
  removeListener(): void;
}

export function createRemoteSender(send: RemoteSender['send']): RemoteSender {
  const ignore = (): void => undefined;
  return {
    id: -1,
    isDestroyed: () => false,
    send,
    once: ignore,
    on: ignore,
    removeListener: ignore,
  };
}

export interface CapturableIpcMain {
  handle(channel: string, handler: Handler): void;
  removeHandler(channel: string): void;
  on(channel: string, listener: Handler): unknown;
  removeAllListeners(channel?: string): unknown;
}

export class IpcRegistry {
  private readonly handlers = new Map<string, Handler>();
  private readonly listeners = new Map<string, Handler[]>();

  /** Wraps `ipcMain` in place. Must run before the app registers its handlers. */
  capture(ipcMain: CapturableIpcMain): void {
    const handle = ipcMain.handle.bind(ipcMain);
    const removeHandler = ipcMain.removeHandler.bind(ipcMain);
    const on = ipcMain.on.bind(ipcMain);
    const removeAllListeners = ipcMain.removeAllListeners.bind(ipcMain);

    ipcMain.handle = (channel, handler) => {
      handle(channel, handler);
      this.handlers.set(channel, handler);
    };
    ipcMain.removeHandler = (channel) => {
      removeHandler(channel);
      this.handlers.delete(channel);
    };
    ipcMain.on = (channel, listener) => {
      this.listeners.set(channel, [...(this.listeners.get(channel) ?? []), listener]);
      return on(channel, listener);
    };
    ipcMain.removeAllListeners = (channel) => {
      if (channel === undefined) this.listeners.clear();
      else this.listeners.delete(channel);
      return removeAllListeners(channel);
    };
  }

  hasHandler(channel: string): boolean {
    return this.handlers.has(channel);
  }

  async invoke(channel: string, sender: RemoteSender, args: unknown[]): Promise<unknown> {
    const handler = this.handlers.get(channel);
    if (!handler) throw new Error(`No handler registered for '${channel}'`);
    return handler({ sender, senderFrame: null }, ...args);
  }

  emit(channel: string, sender: RemoteSender, args: unknown[]): void {
    for (const listener of this.listeners.get(channel) ?? []) {
      listener({ sender, senderFrame: null }, ...args);
    }
  }
}
