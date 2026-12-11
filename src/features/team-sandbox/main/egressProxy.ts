import { lookup } from 'node:dns/promises';
import http from 'node:http';
import net from 'node:net';

import { isHostAllowed, parseAllowedHosts } from '../core/domain/egressRules';

import type { Duplex } from 'node:stream';

export const ALLOW_HOSTS_ENV = 'AGENT_TEAMS_SANDBOX_ALLOW_HOSTS';
const HTTPS_PORT = 443;

/* eslint-disable sonarjs/no-hardcoded-ip -- the reserved ranges the proxy refuses */
const PRIVATE_V4 = new net.BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const) {
  PRIVATE_V4.addSubnet(address, prefix, 'ipv4');
}
const GLOBAL_V6 = new net.BlockList();
GLOBAL_V6.addSubnet('2000::', 3, 'ipv6');
/* eslint-enable sonarjs/no-hardcoded-ip */

/** An allowed name must not lead back to this machine or its network. */
export function isPublicAddress(address: string): boolean {
  if (net.isIPv4(address)) return !PRIVATE_V4.check(address, 'ipv4');
  return net.isIPv6(address) && GLOBAL_V6.check(address, 'ipv6');
}

async function dialPublic(host: string): Promise<net.Socket> {
  const found = await lookup(host, { all: true });
  const target = found.find((entry) => isPublicAddress(entry.address));
  if (!target) throw new Error(`${host} has no public address`);
  return net.connect(HTTPS_PORT, target.address);
}

/** An HTTPS-only proxy (CONNECT) that reaches the listed hosts and nothing else. */
export function createEgressProxy(
  allowed: readonly string[],
  dial: (host: string) => Promise<net.Socket> = dialPublic
): http.Server {
  const server = http.createServer((_request, response) => {
    response.writeHead(405).end('Only HTTPS is allowed from a sandboxed team\n');
  });

  server.on('connect', (request: http.IncomingMessage, client: Duplex, head: Buffer) => {
    client.on('error', () => client.destroy());
    const refuse = (status: string): void => {
      client.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    };
    const [, host, port] = /^([^:]+):(\d+)$/.exec(request.url ?? '') ?? [];
    if (!host || Number(port) !== HTTPS_PORT || !isHostAllowed(host, allowed)) {
      refuse('403 Forbidden');
      return;
    }
    dial(host).then(
      (upstream) => {
        upstream.on('error', () => client.destroy());
        client.on('close', () => upstream.destroy());
        upstream.once('connect', () => {
          client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
          upstream.write(head);
          upstream.pipe(client);
          client.pipe(upstream);
        });
      },
      () => refuse('502 Bad Gateway')
    );
  });
  return server;
}

let listeningPort: number | null = null;
let starting: Promise<void> | null = null;

export function egressProxyPort(): number | null {
  return listeningPort;
}

/** Starts the proxy once, if the sandbox is on and a host list is set. */
export function startTeamEgressProxy(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const list = env[ALLOW_HOSTS_ENV];
  if (env.AGENT_TEAMS_SANDBOX !== '1' || list === undefined) return Promise.resolve();
  starting ??= new Promise<void>((resolve, reject) => {
    const server = createEgressProxy(parseAllowedHosts(list));
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      listeningPort = (server.address() as net.AddressInfo).port;
      server.unref();
      resolve();
    });
  });
  return starting;
}
