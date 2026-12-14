import { API_SCOPES, permissionsForScopes } from '../../core/domain/apiPermissions';

import { readCookie, SESSION_COOKIE } from './sessionAuth';
import { LOOPBACK_HOSTS } from './webRemoteConfig';

import type { WebUiSettings } from '../../core/domain/authSettings';
import type { Principal } from '../../core/domain/roles';
import type { FastifyRequest } from 'fastify';

// eslint-disable-next-line sonarjs/no-hardcoded-ip -- exact loopback addresses, including IPv4-mapped IPv6
const LOCAL_PEERS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

// Use the TCP peer, never an address supplied by the caller. A local relay
// that strips forwarding metadata is indistinguishable from a local client.
export function localClientPrincipal(
  request: FastifyRequest,
  settings?: WebUiSettings
): Principal | null {
  if (!settings?.noSignIn && !settings?.allowLocalWithoutSignIn) return null;
  const { headers, socket } = request;
  if (!LOCAL_PEERS.has(socket.remoteAddress ?? '')) return null;
  const host = headers.host?.toLowerCase().replace(/:\d+$/, '');
  if (!host || !LOOPBACK_HOSTS.includes(host)) return null;
  if (headers.authorization !== undefined || readCookie(headers.cookie, SESSION_COOKIE) !== null)
    return null;
  if (
    headers['sec-fetch-site'] &&
    !['same-origin', 'none'].includes(String(headers['sec-fetch-site']))
  )
    return null;
  if (
    Object.keys(headers).some(
      (h) =>
        h === 'forwarded' ||
        h === 'via' ||
        h.startsWith('x-forwarded-') ||
        h === 'x-real-ip' ||
        h === 'cf-connecting-ip'
    )
  )
    return null;
  const proxy = settings.proxy;
  if (
    proxy &&
    [proxy.userHeader, proxy.groupsHeader, proxy.secretHeader].some(
      (key) => key && headers[key.toLowerCase()] !== undefined
    )
  )
    return null;
  const scopes = new Set(API_SCOPES);
  return {
    name: 'local client',
    source: 'loopback',
    scopes,
    permissions: permissionsForScopes(scopes),
  };
}
