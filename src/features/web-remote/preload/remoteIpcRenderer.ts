/**
 * Stands in for Electron's `ipcRenderer` in a browser: calls travel as HTTP
 * requests and app events arrive on a server-sent event stream.
 */
import {
  decodeWire,
  encodeWire,
  WEB_REMOTE_CLIENT_HEADER,
  WEB_REMOTE_ROUTES,
  type WebRemoteEvent,
  type WebRemoteReply,
} from '../contracts';

const RECONNECT_DELAY_MS = 3000;
const EVENT_SOURCE_CLOSED = 2;

type Listener = (event: unknown, ...args: unknown[]) => void;

export interface EventStream {
  readonly readyState: number;
  onopen: (() => void) | null;
  onerror: (() => void) | null;
  onmessage: ((message: { data: string }) => void) | null;
}

export interface BrowserEnvironment {
  clientId: string;
  confirmActivation?: (message: string) => boolean;
  openEvents(url: string): EventStream;
  fetch(url: string, init: RequestInit): Promise<Response>;
  /** Reloading re-reads all state; a signed-out session lands on the sign-in page. */
  reload(): void;
}

export function createRemoteIpcRenderer(env: BrowserEnvironment) {
  const listeners = new Map<string, Set<Listener>>();
  let connectedBefore = false;
  let markConnected: () => void = () => undefined;
  // Replies can arrive as events, so nothing is sent until the stream is open.
  const connected = new Promise<void>((resolve) => {
    markConnected = resolve;
  });

  const stream = env.openEvents(`${WEB_REMOTE_ROUTES.events}?client=${env.clientId}`);
  stream.onopen = () => {
    // Events were missed while disconnected.
    if (connectedBefore) env.reload();
    connectedBefore = true;
    markConnected();
  };
  stream.onerror = () => {
    // The browser retries by itself unless the server rejected the stream.
    if (stream.readyState === EVENT_SOURCE_CLOSED) setTimeout(env.reload, RECONNECT_DELAY_MS);
  };
  stream.onmessage = ({ data }) => {
    const event = JSON.parse(data) as WebRemoteEvent;
    const args = decodeWire(event.args) as unknown[];
    for (const listener of [...(listeners.get(event.channel) ?? [])]) listener({}, ...args);
  };

  const post = async (
    url: string,
    channel: string,
    args: unknown[],
    confirmationId?: string
  ): Promise<Response> => {
    await connected;
    const response = await env.fetch(url, {
      method: 'POST',
      headers: {
        ...(confirmationId ? { 'x-activation-confirmation': confirmationId } : {}),
        'content-type': 'application/json',
        [WEB_REMOTE_CLIENT_HEADER]: env.clientId,
      },
      body: JSON.stringify({ channel, args: encodeWire(args) }),
    });
    if (response.status === 428 && !confirmationId && env.confirmActivation) {
      const quote = (await response.clone().json()) as {
        code: string;
        confirmationId: string;
        operation: string;
        models: { provider: string; model: string; billing: string }[];
      };
      if (
        quote.code === 'activation_confirmation_required' &&
        env.confirmActivation(
          [
            'This activation may incur charges. Continue?',
            quote.operation,
            ...quote.models.map((m) =>
              [m.provider || 'Unknown provider', m.model || 'Default model', m.billing].join(' · ')
            ),
          ].join('\n')
        )
      )
        return post(url, channel, args, quote.confirmationId);
    }
    if (response.status === 401) env.reload();
    return response;
  };

  const ipcRenderer = {
    async invoke(channel: string, ...args: unknown[]): Promise<unknown> {
      const response = await post(WEB_REMOTE_ROUTES.invoke, channel, args);
      const reply = (await response.json()) as WebRemoteReply & { error?: string };
      if (!reply.ok) throw new Error(reply.error ?? `Request failed (${response.status})`);
      return decodeWire(reply.value);
    },
    send(channel: string, ...args: unknown[]): void {
      // Like Electron's send, there is no result to report a failure to.
      void post(WEB_REMOTE_ROUTES.send, channel, args).catch(() => undefined);
    },
    on(channel: string, listener: Listener) {
      listeners.set(channel, (listeners.get(channel) ?? new Set()).add(listener));
      return ipcRenderer;
    },
    once(channel: string, listener: Listener) {
      const wrapper: Listener = (event, ...args) => {
        ipcRenderer.removeListener(channel, wrapper);
        listener(event, ...args);
      };
      return ipcRenderer.on(channel, wrapper);
    },
    removeListener(channel: string, listener: Listener) {
      listeners.get(channel)?.delete(listener);
      return ipcRenderer;
    },
    off(channel: string, listener: Listener) {
      return ipcRenderer.removeListener(channel, listener);
    },
    removeAllListeners(channel?: string) {
      if (channel === undefined) listeners.clear();
      else listeners.delete(channel);
      return ipcRenderer;
    },
  };
  return ipcRenderer;
}
