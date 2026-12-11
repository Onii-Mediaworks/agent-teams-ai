// @vitest-environment node
import net from 'node:net';

import {
  isHostAllowed,
  limitedNetwork,
  parseAllowedHosts,
} from '@features/team-sandbox/core/domain/egressRules';
import { createEgressProxy, isPublicAddress } from '@features/team-sandbox/main/egressProxy';
import { afterEach, describe, expect, it } from 'vitest';

const servers: net.Server[] = [];
const sockets: net.Socket[] = [];

function listen(server: net.Server): Promise<number> {
  servers.push(server);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve((server.address() as net.AddressInfo).port));
  });
}

/** Sends a request line to the proxy and collects the reply until `until` appears. */
function ask(port: number, request: string, until: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1', () => socket.write(request));
    sockets.push(socket);
    let reply = '';
    socket.on('data', (data) => {
      reply += data.toString();
      if (reply.includes('200 Connection Established\r\n\r\n') && !reply.includes('ping')) {
        socket.write('ping');
      }
      if (reply.includes(until)) resolve(reply);
    });
    socket.on('error', reject);
  });
}

afterEach(() => {
  sockets.splice(0).forEach((socket) => socket.destroy());
  servers.splice(0).forEach((server) => server.close());
});

describe('hosts a sandboxed team may reach', () => {
  const allowed = parseAllowedHosts('api.example.com, .openai.com');

  it('matches exact names and subdomains, nothing that merely looks alike', () => {
    expect(isHostAllowed('API.example.com.', allowed)).toBe(true);
    expect(isHostAllowed('api.openai.com', allowed)).toBe(true);
    expect(isHostAllowed('example.com', allowed)).toBe(false);
    expect(isHostAllowed('api.example.com.evil.net', allowed)).toBe(false);
    expect(isHostAllowed('evilopenai.com', allowed)).toBe(false);
    expect(isHostAllowed('127.0.0.1', allowed)).toBe(false);
  });

  it('rejects a list it cannot honour', () => {
    expect(() => parseAllowedHosts('*')).toThrow(/not a host name/);
    expect(() => parseAllowedHosts('10.0.0.1')).toThrow(/not a host name/);
  });

  it('never connects to this machine or its network', () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '169.254.169.254', '::1']) {
      expect(isPublicAddress(address)).toBe(false);
    }
    expect(isPublicAddress('::ffff:127.0.0.1')).toBe(false);
    expect(isPublicAddress('fd00::1')).toBe(false);
    expect(isPublicAddress('93.184.216.34')).toBe(true);
    expect(isPublicAddress('2606:4700::1')).toBe(true);
  });

  it('opens only the proxy and the app API to the launcher', () => {
    expect(limitedNetwork(4000, 'http://127.0.0.1:3456').launcherArgs).toEqual([
      '--net',
      'allow out tcp loopback port 4000',
      '--net',
      'allow out tcp loopback port 3456',
    ]);
  });
});

describe('the proxy', () => {
  async function proxy(): Promise<number> {
    const echo = await listen(net.createServer((socket) => socket.pipe(socket)));
    return listen(createEgressProxy(['allowed.example.com'], async () => net.connect(echo)));
  }

  it('passes traffic through to an allowed host', async () => {
    const reply = await ask(
      await proxy(),
      'CONNECT allowed.example.com:443 HTTP/1.1\r\nHost: allowed.example.com\r\n\r\n',
      'ping'
    );
    expect(reply).toContain('200 Connection Established');
  });

  it.each([
    ['another host', 'CONNECT other.example.com:443'],
    ['another port', 'CONNECT allowed.example.com:22'],
  ])('refuses %s', async (_name, line) => {
    const reply = await ask(await proxy(), `${line} HTTP/1.1\r\n\r\n`, '\r\n\r\n');
    expect(reply).toContain('403 Forbidden');
  });
});
