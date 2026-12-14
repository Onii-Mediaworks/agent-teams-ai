/** Browser-facing server. Resolve local access only at the HTTP boundary. */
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
import { permissionFor, scopeForChannel } from '../../core/domain/channelPermissions';
import { isRemoteChannelAllowed } from '../../core/domain/channelPolicy';
import { permitsToken } from '../../core/domain/tokenPolicy';

import { type ActivationGate, createActivationGate, keyType } from './activation';
import { registerApiProxy } from './apiProxy';
import { type ControlWriter, registerControlCalls } from './controlHttp';
import { createRemoteSender, type IpcRegistry } from './ipcRegistry';
import { localClientPrincipal } from './localClientPrincipal';
import { continuePage, loginPage } from './loginPage';
import { type LoginResult, readCookie, SESSION_COOKIE } from './sessionAuth';
import { SignIn } from './signIn';
import { LOOPBACK_HOSTS, type WebRemoteConfig } from './webRemoteConfig';

import type { ApiTokenRecord } from '../../core/domain/apiTokens';
import type { Principal } from '../../core/domain/roles';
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
  /** Replaced in tests. */
  signIn?: SignIn;
  /** The local control API's port, so it can be hosted behind the sign-in. */
  paidActivation?: () => boolean;
  setPaidActivation?: (enabled: boolean) => Promise<boolean>;
  writer?: () => ControlWriter | undefined;
  controlPort?: () => number | null;
  /** Bearer tokens for tools; valid on the API only. */
  apiTokens?: {
    authenticate(
      header: string | undefined,
      policy: (record: ApiTokenRecord) => boolean
    ): Promise<Principal | null>;
    isActive(header: string | undefined, policy: (record: ApiTokenRecord) => boolean): boolean;
    list(creator?: Principal): Promise<unknown>;
    create(
      input: Record<string, unknown>,
      creator: Principal,
      policy: (record: ApiTokenRecord) => boolean
    ): Promise<unknown>;
    revoke(id: string, creator: Principal): Promise<void>;
  };
  /** Pages on other origins that may call the API with a token. */
  apiOrigins?: { allows(origin: string): Promise<boolean> };
}

const SIGN_IN_PATHS = new Set<string>([
  WEB_REMOTE_ROUTES.login,
  WEB_REMOTE_ROUTES.oidc,
  WEB_REMOTE_ROUTES.oidcCallback,
]);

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

/** A token has exactly the scopes it was given; a signed-in person has a role. */
function mayCall(principal: Principal | undefined, channel: string): boolean {
  if (!principal || principal.teamName) return false;
  if (channel === 'teamSetup:draft' && !principal.scopes)
    return (
      !principal.viaToken &&
      (principal.source === 'local' || principal.source === 'external') &&
      principal.permissions.has('operate')
    );
  const permission = permissionFor(channel);
  const humanOnly =
    permission === 'approve' ||
    (!principal.scopes &&
      (channel === 'schedule:delete' || channel === 'team:permanentlyDeleteTeam'));
  if (
    humanOnly &&
    (principal.viaToken ||
      principal.source === 'loopback' ||
      principal.source === 'bootstrap' ||
      !principal.permissions.has('approve'))
  )
    return false;
  if (principal.scopes) return principal.scopes.has(scopeForChannel(channel));
  return principal.permissions.has(permission);
}

function sessionCookie(request: FastifyRequest, value: string, maxAge?: number): string {
  // Anything not on loopback is expected to arrive through a TLS reverse proxy.
  const secure = LOOPBACK_HOSTS.includes(hostName(request.headers.host) ?? '') ? '' : '; Secure';
  const age = maxAge === undefined ? '' : `; Max-Age=${maxAge}`;
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict${secure}${age}`;
}

const OIDC_COOKIE = 'agent_teams_oidc';

function sendHtml(reply: FastifyReply, status: number, html: string): FastifyReply {
  return reply.code(status).type('text/html; charset=utf-8').send(html);
}

export async function createWebRemoteServer(deps: WebRemoteServerDeps): Promise<WebRemoteServer> {
  const { config, registry, rendererDir, log } = deps;
  const checkCost = createActivationGate(registry);
  const signIn = deps.signIn ?? new SignIn(config);
  const auth = signIn.sessions;
  const sessionFor = (request: FastifyRequest): Principal | null =>
    signIn.principalFor(request.headers) ?? localClientPrincipal(request, config.settings);
  const policy = (record: ApiTokenRecord): boolean => permitsToken(record, config.settings);
  const principals = new WeakMap<FastifyRequest, Principal>();
  const current = (request: FastifyRequest) => {
    const original = principals.get(request);
    if (original?.viaToken)
      return deps.apiTokens?.isActive(request.headers.authorization, policy) ? original : undefined;
    return sessionFor(request) ?? undefined;
  };
  const paidActivation = () =>
    deps.paidActivation?.() ?? config.settings?.allowAutomatedPaidActivation === true;
  const automaticPaidActivation = (actor: Principal) =>
    keyType(actor) === 'machine' && paidActivation();
  const activation: ActivationGate = async (request, reply, actor, channel, args) => {
    if (!automaticPaidActivation(actor) && !(await checkCost(request, reply, actor, channel, args)))
      return false;
    // Provider lookup can outlive a session or a token revocation.
    const active = current(request);
    if (
      !active ||
      active.tokenId !== actor.tokenId ||
      active.source !== actor.source ||
      active.name !== actor.name
    ) {
      reply.code(401).send({ error: 'Sign in required' });
      return false;
    }
    return true;
  };
  const sendLoginPage = (reply: FastifyReply, status: number, message?: string): FastifyReply =>
    sendHtml(reply, status, loginPage(signIn.offers, message));
  const clients = new Map<string, Set<ServerResponse>>();
  const app = Fastify({ logger: false, bodyLimit: BODY_LIMIT_BYTES });

  const streamChecks = new WeakMap<ServerResponse, () => boolean>();
  const canWrite = (response: ServerResponse): boolean => {
    if (response.destroyed || response.writableEnded) return false;
    if (streamChecks.get(response)?.()) return true;
    response.end();
    return false;
  };
  const write = (response: ServerResponse, channel: string, args: unknown[]): void => {
    if (!canWrite(response)) return;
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
    const path = request.url.split('?', 1)[0];
    if (origin !== undefined && !sameOrigin(origin, request.headers.host!)) {
      // A page on another origin is allowed only on the API and the bridge, only if the operator
      // listed it, and only with a token: a browser's cookies are never accepted across origins.
      const onApi = path.startsWith('/api/') || path.startsWith('/web-remote/');
      if (!onApi || !(await deps.apiOrigins?.allows(origin))) {
        return reply.code(403).send({ error: 'Cross-origin request refused' });
      }
      reply.header('Access-Control-Allow-Origin', origin);
      reply.header('Vary', 'Origin');
      if (request.method === 'OPTIONS') {
        return reply
          .header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
          .header(
            'Access-Control-Allow-Headers',
            `authorization, content-type, idempotency-key, x-activation-confirmation, ${WEB_REMOTE_CLIENT_HEADER}`
          )
          .header('Access-Control-Max-Age', '600')
          .code(204)
          .send();
      }
      if (!/^Bearer\s/i.test(request.headers.authorization ?? '')) {
        return reply.code(403).send({ error: 'Cross-origin requests need an API token' });
      }
    }

    if (SIGN_IN_PATHS.has(path)) return;
    // A bearer token works on the API only, and one that is wrong is refused, not retried as a session.
    const authorization = request.headers.authorization;
    if (
      (path.startsWith('/api/') || path.startsWith('/web-remote/')) &&
      authorization !== undefined
    ) {
      const tokenPrincipal = await deps.apiTokens?.authenticate(authorization, policy);
      if (tokenPrincipal) {
        principals.set(request, tokenPrincipal);
        return;
      }
      return reply.code(401).send({ error: 'Invalid or expired token' });
    }
    const principal = sessionFor(request);
    if (principal) {
      principals.set(request, principal);
      return;
    }
    if (request.method === 'GET' && request.headers.accept?.includes('text/html')) {
      return reply.redirect(WEB_REMOTE_ROUTES.login, 303);
    }
    return reply.code(401).send({ error: 'Sign in required' });
  });

  app.get(WEB_REMOTE_ROUTES.login, (_request, reply) => sendLoginPage(reply, 200));

  interface LoginBody {
    token?: unknown;
    username?: unknown;
    password?: unknown;
  }
  app.post<{ Body: LoginBody }>(WEB_REMOTE_ROUTES.login, async (request, reply) => {
    const { token, username, password } = request.body ?? {};
    let result: LoginResult;
    try {
      result =
        typeof username === 'string' && typeof password === 'string'
          ? await signIn.withPassword(username.trim(), password)
          : auth.login(token);
    } catch (error) {
      log(`Web UI sign-in failed: ${error instanceof Error ? error.message : String(error)}`);
      return sendLoginPage(reply, 502, 'Sign-in is not working right now.');
    }
    if (result.status !== 'ok') {
      log(`Web UI sign-in ${result.status} from ${request.ip}`);
      return result.status === 'throttled'
        ? sendLoginPage(reply, 429, 'Too many attempts. Wait a minute.')
        : sendLoginPage(reply, 401, 'That sign-in is not correct.');
    }
    log(`Web UI sign-in from ${request.ip}`);
    return reply.header('Set-Cookie', sessionCookie(request, result.sessionId)).redirect('/', 303);
  });

  app.get(WEB_REMOTE_ROUTES.oidc, async (request, reply) => {
    if (!signIn.oidc) return reply.code(404).send({ error: 'Not set up' });
    try {
      const { url, state } = await signIn.oidc.begin();
      // Lax, because the provider sends the browser back from another site.
      const cookie = `${OIDC_COOKIE}=${state}; Path=/login; HttpOnly; SameSite=Lax; Max-Age=600`;
      return reply.header('Set-Cookie', cookie).redirect(url, 303);
    } catch (error) {
      log(`Web UI OAuth failed: ${error instanceof Error ? error.message : String(error)}`);
      return sendLoginPage(reply, 502, 'The sign-in provider could not be reached.');
    }
  });

  app.get<{ Querystring: { code?: string; state?: string } }>(
    WEB_REMOTE_ROUTES.oidcCallback,
    async (request, reply) => {
      const { code, state } = request.query;
      // The state must be the one this browser was given.
      if (
        !signIn.oidc ||
        !code ||
        !state ||
        readCookie(request.headers.cookie, OIDC_COOKIE) !== state
      ) {
        return sendLoginPage(reply, 401, 'That sign-in did not complete. Try again.');
      }
      try {
        const result = signIn.admit(await signIn.oidc.finish(code, state));
        if (result.status !== 'ok') {
          return sendLoginPage(reply, 403, 'Your account has no role here.');
        }
        log(`Web UI OAuth sign-in from ${request.ip}`);
        reply.header('Set-Cookie', sessionCookie(request, result.sessionId));
        return sendHtml(reply, 200, continuePage());
      } catch (error) {
        log(`Web UI OAuth failed: ${error instanceof Error ? error.message : String(error)}`);
        return sendLoginPage(reply, 401, 'That sign-in did not complete. Try again.');
      }
    }
  );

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
    } else if (!mayCall(principals.get(request), body.channel)) {
      const refusal: WebRemoteReply = { ok: false, error: 'Your role does not allow this.' };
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
    if (!(await activation(request, reply, principals.get(request)!, call.channel, call.args)))
      return reply;
    try {
      const value = await registry.invoke(call.channel, senderFor(call.clientId), call.args);
      return { ok: true, value: encodeWire(value) } satisfies WebRemoteReply;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, error: message } satisfies WebRemoteReply;
    }
  });

  app.post(WEB_REMOTE_ROUTES.send, async (request, reply) => {
    const call = readCall(request, reply);
    if (!call) return reply;
    if (!(await activation(request, reply, principals.get(request)!, call.channel, call.args)))
      return reply;
    registry.emit(call.channel, senderFor(call.clientId), call.args);
    return reply.code(204).send();
  });

  app.get<{ Querystring: { client?: string } }>(WEB_REMOTE_ROUTES.events, (request, reply) => {
    const clientId = request.query.client ?? '';
    if (!CLIENT_ID.test(clientId)) return reply.code(400).send({ error: 'Missing client id' });
    const viewer = principals.get(request);
    if (
      viewer?.teamName ||
      !(viewer?.scopes ? viewer.scopes.has('read') : viewer?.permissions.has('view'))
    ) {
      return reply.code(403).send({ error: 'Your role does not allow this.' });
    }
    reply.hijack();
    const response = reply.raw;
    // Pin the authentication method. A cookie must never rescue a revoked bearer stream.
    streamChecks.set(response, () =>
      viewer?.viaToken
        ? deps.apiTokens?.isActive(request.headers.authorization, policy) === true
        : sessionFor(request)?.permissions.has('view') === true
    );
    // Hijacking bypasses Fastify's normal CORS and security header flush.
    for (const [key, value] of Object.entries(reply.getHeaders())) {
      if (value !== undefined) response.setHeader(key, value);
    }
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
      if (canWrite(response)) response.write(': keepalive\n\n');
    }, KEEPALIVE_MS);
    response.on('close', () => {
      clearInterval(keepalive);
      connections.delete(response);
      if (connections.size === 0) clients.delete(clientId);
    });
    return reply;
  });

  // A signed-in person makes and revokes their own tokens, never beyond their own permissions.
  // A token cannot make tokens.
  const tokenOwner = (request: FastifyRequest, reply: FastifyReply): Principal | null => {
    reply.header('Cache-Control', 'no-store');
    const principal = principals.get(request);
    if (
      !principal ||
      principal.viaToken ||
      principal.source === 'bootstrap' ||
      principal.source === 'loopback' ||
      !deps.apiTokens
    ) {
      void reply.code(403).send({ error: 'Sign in to manage tokens.' });
      return null;
    }
    return principal;
  };
  app.get(WEB_REMOTE_ROUTES.tokens, async (request, reply) => {
    const owner = tokenOwner(request, reply);
    return owner ? deps.apiTokens!.list(owner) : reply;
  });
  app.post(WEB_REMOTE_ROUTES.tokens, async (request, reply) => {
    const owner = tokenOwner(request, reply);
    if (!owner) return reply;
    try {
      return await deps.apiTokens!.create(
        (request.body ?? {}) as Record<string, unknown>,
        { ...owner, source: owner.source ?? 'external' },
        policy
      );
    } catch (error) {
      return reply
        .code(403)
        .send({ error: error instanceof Error ? error.message : String(error) });
    }
  });
  app.delete<{ Params: { id: string } }>(
    `${WEB_REMOTE_ROUTES.tokens}/:id`,
    async (request, reply) => {
      const owner = tokenOwner(request, reply);
      if (!owner) return reply;
      try {
        await deps.apiTokens!.revoke(request.params.id, owner);
        return reply.code(204).send();
      } catch (error) {
        return reply
          .code(403)
          .send({ error: error instanceof Error ? error.message : String(error) });
      }
    }
  );

  app.route({
    url: WEB_REMOTE_ROUTES.paidActivation,
    method: ['GET', 'POST'],
    async handler(request, reply) {
      reply.header('Cache-Control', 'no-store');
      const actor = principals.get(request);
      if (
        !actor ||
        !(actor.scopes ? actor.scopes.has('admin:config') : actor.permissions.has('admin'))
      )
        return reply.code(403).send({ error: 'Configuration access required.' });
      if (request.method === 'GET') return paidActivation();
      const enabled = (request.body as { enabled?: unknown } | null)?.enabled;
      if (typeof enabled !== 'boolean')
        return reply.code(400).send({ error: 'Expected a boolean.' });
      if (!deps.setPaidActivation) return reply.code(503).send({ error: 'Settings unavailable.' });
      return deps.setPaidActivation(enabled);
    },
  });

  app.get('/api/app/actor', async (request, reply) => {
    const actor = principals.get(request);
    if (!actor) return reply.code(401).send({ code: 'authentication_required' });
    reply.header('Cache-Control', 'no-store');
    const human = !actor.viaToken && actor.source !== 'loopback' && actor.source !== 'bootstrap';
    return {
      kind: keyType(actor),
      automaticPaidActivation: automaticPaidActivation(actor),
      name: actor.name,
      teamName: actor.teamName ?? null,
      permissions: [...actor.permissions].filter((p) => p !== 'approve' || human),
      scopes: actor.scopes ? [...actor.scopes] : null,
      humanOnlyOperations: human && actor.permissions.has('approve'),
    };
  });
  registerControlCalls(app, {
    activation,
    registry,
    principalOf: (request) => principals.get(request),
    writer: deps.writer,
    noSignIn: config.settings?.noSignIn,
    current,
  });
  registerApiProxy(app, {
    activation,
    principalOf: (request) => principals.get(request),
    controlPort: deps.controlPort ?? (() => null),
    log,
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
