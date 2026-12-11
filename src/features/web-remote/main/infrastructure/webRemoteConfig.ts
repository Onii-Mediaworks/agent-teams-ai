import type { WebUiSettings } from '../../core/domain/authSettings';

export interface WebRemoteConfig {
  /** SHA-256 of the access token. The token itself is never stored by the app. */
  tokenHash?: Buffer;
  /** Sign-in and roles chosen in the app; absent when set up by environment. */
  settings?: WebUiSettings;
  host: string;
  port: number;
  /** Host names the server answers to, besides loopback. */
  allowedHosts: string[];
}

export const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '[::1]'];

const DEFAULT_PORT = 3470;

/**
 * Returns null when the web UI is not configured (the default). Throws when it is
 * configured in a way that would be unsafe or cannot work.
 */
export function readWebRemoteConfig(env: NodeJS.ProcessEnv): WebRemoteConfig | null {
  const hash = env.AGENT_TEAMS_WEB_UI_TOKEN_SHA256?.trim();
  if (!hash) return null;
  if (!/^[0-9a-f]{64}$/i.test(hash)) {
    throw new Error('AGENT_TEAMS_WEB_UI_TOKEN_SHA256 must be 64 hexadecimal characters');
  }
  const port = Number(env.AGENT_TEAMS_WEB_UI_PORT ?? DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('AGENT_TEAMS_WEB_UI_PORT must be a port number');
  }
  const host = env.AGENT_TEAMS_WEB_UI_HOST?.trim() || '127.0.0.1';
  const allowedHosts = (env.AGENT_TEAMS_WEB_UI_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
  if (!['127.0.0.1', 'localhost', '::1'].includes(host) && allowedHosts.length === 0) {
    throw new Error(
      'AGENT_TEAMS_WEB_UI_ALLOWED_HOSTS is required when the web UI listens beyond loopback'
    );
  }
  return { tokenHash: Buffer.from(hash, 'hex'), host, port, allowedHosts };
}
