import { createHash, timingSafeEqual } from 'node:crypto';

import type { ProxyAuthSettings } from '../../core/domain/authSettings';
import type { IncomingHttpHeaders } from 'node:http';

/** Who the reverse proxy says this is, if the request really came through it. */
export function userFromProxy(
  settings: ProxyAuthSettings,
  headers: IncomingHttpHeaders
): { name: string; groups: string[] } | null {
  const read = (header: string): string => {
    const value = headers[header.toLowerCase()];
    return typeof value === 'string' ? value.trim() : '';
  };
  const digest = (value: string): Buffer => createHash('sha256').update(value).digest();
  if (!timingSafeEqual(digest(read(settings.secretHeader)), digest(settings.secret))) return null;
  const name = read(settings.userHeader);
  if (!name) return null;
  const groups = settings.groupsHeader ? read(settings.groupsHeader) : '';
  // Authentik separates groups with "|", most other proxies with ",".
  const separator = groups.includes('|') ? '|' : ',';
  return {
    name,
    groups: groups
      .split(separator)
      .map((group) => group.trim())
      .filter(Boolean),
  };
}
