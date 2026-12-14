/**
 * Hosts the local control API behind the web server's sign-in. The control API itself stays on this
 * computer's loopback address for the app's own agents; people and remote tools reach it only here,
 * with a session, a role that covers the call, and nothing of the browser's identity passed on.
 */
import { request as httpRequest } from 'node:http';

import { issueProxyTicket } from '@features/team-sandbox/main';

import { apiAccessFor, apiScopeFor } from '../../core/domain/apiPermissions';

import type { ActivationGate } from './activation';
import type { Principal } from '../../core/domain/roles';
import type { FastifyInstance, FastifyRequest } from 'fastify';

export interface ApiProxyDeps {
  activation?: ActivationGate;
  principalOf(request: FastifyRequest): Principal | undefined;
  /** The loopback port of the local control API, or null when it is not running. */
  controlPort(): number | null;
  log(message: string): void;
}

/** Only these travel to the control API; cookies, credentials and origins never do. */
const FORWARDED_REQUEST_HEADERS = ['accept', 'content-type'];
const FORWARDED_RESPONSE_HEADERS = ['content-type', 'cache-control', 'x-accel-buffering'];

export function registerApiProxy(app: FastifyInstance, deps: ApiProxyDeps): void {
  app.all('/api/*', async (request, reply) => {
    const access = apiAccessFor(request.method, request.url);
    if (access === 'deny') {
      return reply.code(403).send({ error: 'This is only available in the desktop app.' });
    }
    const principal = deps.principalOf(request);
    // A token has exactly the scopes it was given; a signed-in person has a role.
    const allowed = principal?.scopes
      ? principal.scopes.has(apiScopeFor(request.method, request.url))
      : principal?.permissions.has(access);
    if (!allowed || principal?.teamName) {
      return reply.code(403).send({ error: 'Your role does not allow this.' });
    }
    const port = deps.controlPort();
    if (!port) return reply.code(503).send({ error: 'The local control API is not running.' });

    const launch = /^\/api\/teams\/([^/]+)\/launch\/*$/.exec(
      decodeURIComponent(request.url.split('?')[0])
    );
    if (request.method === 'POST' && launch && deps.activation) {
      const payload = { ...(request.body as object), teamName: launch[1] };
      if (!(await deps.activation(request, reply, principal!, 'team:launch', [payload])))
        return reply;
    }
    const headers: Record<string, string> = { host: `127.0.0.1:${port}` };
    headers['x-agent-teams-ticket'] = issueProxyTicket(request.method, request.url);
    for (const name of FORWARDED_REQUEST_HEADERS) {
      const value = request.headers[name];
      if (typeof value === 'string') headers[name] = value;
    }
    const hasBody = request.body !== undefined && request.body !== null;
    const body = hasBody ? JSON.stringify(request.body) : undefined;
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = String(Buffer.byteLength(body));
    }

    reply.hijack();
    const upstream = httpRequest(
      { host: '127.0.0.1', port, method: request.method, path: request.url, headers },
      (response) => {
        // Headers already set on the reply (security headers, CORS) must survive the hijack.
        const out: Record<string, string | number | string[]> = {
          ...(reply.getHeaders() as Record<string, string | number | string[]>),
        };
        for (const name of FORWARDED_RESPONSE_HEADERS) {
          const value = response.headers[name];
          if (typeof value === 'string') out[name] = value;
        }
        reply.raw.writeHead(response.statusCode ?? 502, out);
        response.pipe(reply.raw);
      }
    );
    upstream.on('error', (error) => {
      deps.log(`Control API request failed: ${error.message}`);
      if (!reply.raw.headersSent) {
        reply.raw.writeHead(502, { 'content-type': 'application/json' });
        reply.raw.end(JSON.stringify({ error: 'The local control API did not answer.' }));
      } else {
        reply.raw.end();
      }
    });
    reply.raw.on('close', () => upstream.destroy());
    upstream.end(body);
  });
}
