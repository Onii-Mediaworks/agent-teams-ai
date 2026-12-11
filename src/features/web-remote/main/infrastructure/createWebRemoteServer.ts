/**
 * The browser-facing server. It is separate from the local control API (which has
 * no authentication and must stay on loopback): everything here except the sign-in
 * page requires a session.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';

import {
  decodeWire,
  encodeWire,
  WEB_REMOTE_BRIDGE_FILE,
  WEB_REMOTE_CLIENT_HEADER,
  WEB_REMOTE_ROUTES,
  type WebRemoteCall,
  type WebRemoteReply,
} from '../../contracts';
import { isRemoteChannelAllowed } from '../../core/domain/channelPolicy';

import { createRemoteSender, type IpcRegistry } from './ipcRegistry';
import { SESSION_COOKIE, SessionAuth } from './sessionAuth';
import { LOOPBACK_HOSTS, type WebRemoteConfig } from './webRemoteConfig';

import type { ServerResponse } from 'node:http';

/** Task attachments travel inside calls. */
const BODY_LIMIT_BYTES = 30 * 1024 * 1024;
const KEEPALIVE_MS = 25_000;
const CLIENT_ID = /^[A-Za-z0-9-]{8,64}$/;

export interface WebRemoteServer {
  app: FastifyInstance;
  /** Pushes an app event to every connected browser. */
  broadcast(channel: string, args: unknown[]): void;
}

export interface WebRemoteServerDeps {
  config: WebRemoteConfig;
  registry: IpcRegistry;
  rendererDir: string;
  log: (message: string) => void;
}

function loginPage(message = ''): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in · Agent Teams</title>
<style>
body{font:16px system-ui,sans-serif;background:#121218;color:#e8e8ee;display:grid;place-items:center;min-height:100vh;margin:0}
form{width:min(20rem,90vw);display:grid;gap:.75rem}
input,button{font:inherit;padding:.7rem;border-radius:.5rem;border:1px solid #3a3a48;background:#1c1c26;color:inherit}
button{background:#4f46e5;border:0;cursor:pointer}
p{color:#f87171;margin:0;min-height:1.2em}
</style></head><body>
<form method="post" action="${WEB_REMOTE_ROUTES.login}">
<h1>Agent Teams</h1><p>${message}</p>
<label for="token">Access token</label>
<input id="token" name="token" type="password" autocomplete="current-password" required autofocus>
<button type="submit">Sign in</button>
</form></body></html>`;
}

function hostName(hostHeader: string | undefined): string | null {
  if (!hostHeader) return null;
  try {
    return new URL(`http://${hostHeader}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function sameOrigin(origin: string, hostHeader: string): boolean {
  try {
    return new URL(origin).host.toLowerCase() === hostHeader.toLowerCase();
  } catch {
    return false;
  }
}

function sessionCookie(request: FastifyRequest, value: string, maxAge?: number): string {
  // Anything not on loopback is expected to arrive through a TLS reverse proxy.
  const secure = LOOPBACK_HOSTS.includes(hostName(request.headers.host) ?? '') ? '' : '; Secure';
  const age = maxAge === undefined ? '' : `; Max-Age=${maxAge}`;
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict${secure}${age}`;
}

function sendLoginPage(reply: FastifyReply, status: number, message?: string): FastifyReply {
  return reply.code(status).type('text/html; charset=utf-8').send(loginPage(message));
}

export async function createWebRemoteServer(deps: WebRemoteServerDeps): Promise<WebRemoteServer> {
  const { config, registry, rendererDir, log } = deps;
  const auth = new SessionAuth(config.tokenHash);
  const clients = new Map<string, Set<ServerResponse>>();
  const app = Fastify({ logger: false, bodyLimit: BODY_LIMIT_BYTES });

  const write = (response: ServerResponse, channel: string, args: unknown[]): void => {
    response.write(`data: ${JSON.stringify({ channel, args: encodeWire(args) })}\n\n`);
  };
  const sendTo = (clientId: string, channel: string, args: unknown[]): void => {
    if (!isRemoteChannelAllowed(channel)) return;
    for (const response of clients.get(clientId) ?? []) write(response, channel, args);
  };

  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string', bodyLimit: 4096 },
    (_request, body, done) => done(null, Object.fromEntries(new URLSearchParams(body as string)))
  );

  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Frame-Options', 'DENY');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'same-origin');

    // Host check defeats DNS rebinding; Origin check defeats cross-site requests.
    const host = hostName(request.headers.host);
    if (!host || ![...LOOPBACK_HOSTS, ...config.allowedHosts].includes(host)) {
      return reply.code(403).send({ error: 'Unrecognized host' });
    }
    const origin = request.headers.origin;
    if (origin !== undefined && !sameOrigin(origin, request.headers.host!)) {
      return reply.code(403).send({ error: 'Cross-origin request refused' });
    }

    if (request.url.split('?', 1)[0] === WEB_REMOTE_ROUTES.login) return;
    if (auth.accept(request.headers.cookie)) return;
    if (request.method === 'GET' && request.headers.accept?.includes('text/html')) {
      return reply.redirect(WEB_REMOTE_ROUTES.login, 303);
    }
    return reply.code(401).send({ error: 'Sign in required' });
  });

  app.get(WEB_REMOTE_ROUTES.login, (_request, reply) => sendLoginPage(reply, 200));

  app.post<{ Body: { token?: unknown } }>(WEB_REMOTE_ROUTES.login, (request, reply) => {
    const result = auth.login(request.body?.token);
    if (result.status !== 'ok') {
      log(`Web UI sign-in ${result.status} from ${request.ip}`);
      return result.status === 'throttled'
        ? sendLoginPage(reply, 429, 'Too many attempts. Wait a minute.')
        : sendLoginPage(reply, 401, 'That token is not correct.');
    }
    log(`Web UI sign-in from ${request.ip}`);
    return reply.header('Set-Cookie', sessionCookie(request, result.sessionId)).redirect('/', 303);
  });

  app.post(WEB_REMOTE_ROUTES.logout, (request, reply) => {
    auth.logout(request.headers.cookie);
    return reply
      .header('Set-Cookie', sessionCookie(request, '', 0))
      .redirect(WEB_REMOTE_ROUTES.login, 303);
  });

  /** Validates a call and returns its parts, or replies with the refusal. */
  const readCall = (
    request: FastifyRequest,
    reply: FastifyReply
  ): { channel: string; args: unknown[]; clientId: string } | null => {
    const clientId = request.headers[WEB_REMOTE_CLIENT_HEADER];
    const body = request.body as Partial<WebRemoteCall> | undefined;
    const args = decodeWire(body?.args);
    if (typeof clientId !== 'string' || !CLIENT_ID.test(clientId)) {
      void reply.code(400).send({ error: 'Missing client id' });
    } else if (typeof body?.channel !== 'string' || !Array.isArray(args)) {
      void reply.code(400).send({ error: 'channel and args are required' });
    } else if (!isRemoteChannelAllowed(body.channel)) {
      const refusal: WebRemoteReply = {
        ok: false,
        error: 'This action is only available in the desktop app.',
      };
      void reply.code(403).send(refusal);
    } else {
      return { channel: body.channel, args, clientId };
    }
    return null;
  };

  const senderFor = (clientId: string) =>
    createRemoteSender((channel, ...args) => sendTo(clientId, channel, args));

  app.post(WEB_REMOTE_ROUTES.invoke, async (request, reply) => {
    const call = readCall(request, reply);
    if (!call) return reply;
    try {
      const value = await registry.invoke(call.channel, senderFor(call.clientId), call.args);
      return { ok: true, value: encodeWire(value) } satisfies WebRemoteReply;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, error: message } satisfies WebRemoteReply;
    }
  });

  app.post(WEB_REMOTE_ROUTES.send, (request, reply) => {
    const call = readCall(request, reply);
    if (!call) return reply;
    registry.emit(call.channel, senderFor(call.clientId), call.args);
    return reply.code(204).send();
  });

  app.get<{ Querystring: { client?: string } }>(WEB_REMOTE_ROUTES.events, (request, reply) => {
    const clientId = request.query.client ?? '';
    if (!CLIENT_ID.test(clientId)) return reply.code(400).send({ error: 'Missing client id' });
    reply.hijack();
    const response = reply.raw;
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      // Reverse proxies such as nginx buffer event streams unless told not to.
      'X-Accel-Buffering': 'no',
    });
    const connections = clients.get(clientId) ?? new Set<ServerResponse>();
    clients.set(clientId, connections.add(response));
    response.write(': connected\n\n');
    const keepalive = setInterval(() => {
      // A signed-out or expired session stops receiving events.
      if (auth.accept(request.headers.cookie)) response.write(': keepalive\n\n');
      else response.end();
    }, KEEPALIVE_MS);
    response.on('close', () => {
      clearInterval(keepalive);
      connections.delete(response);
      if (connections.size === 0) clients.delete(clientId);
    });
    return reply;
  });

  app.addHook('preClose', async () => {
    for (const connections of clients.values()) {
      for (const response of connections) response.end();
    }
  });

  const sendIndex = async (_request: FastifyRequest, reply: FastifyReply) => {
    const html = await readFile(join(rendererDir, 'index.html'), 'utf8');
    const bridge = `<script src="./${WEB_REMOTE_BRIDGE_FILE}"></script>`;
    return reply
      .header('Cache-Control', 'no-store')
      .type('text/html; charset=utf-8')
      .send(html.replace('</head>', () => `${bridge}</head>`));
  };
  app.get('/', sendIndex);
  app.get('/index.html', sendIndex);
  await app.register(fastifyStatic, { root: rendererDir, index: false });

  return {
    app,
    broadcast(channel, args) {
      if (!isRemoteChannelAllowed(channel)) return;
      for (const connections of clients.values()) {
        for (const response of connections) write(response, channel, args);
      }
    },
  };
}
