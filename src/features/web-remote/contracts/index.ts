export const WEB_REMOTE_ROUTES = {
  login: '/login',
  logout: '/logout',
  oidc: '/login/oidc',
  oidcCallback: '/login/oidc/callback',
  invoke: '/web-remote/invoke',
  send: '/web-remote/send',
  events: '/web-remote/events',
} as const;

/** Identifies one browser tab, so replies to it do not reach the others. */
export const WEB_REMOTE_CLIENT_HEADER = 'x-web-remote-client';

export const WEB_REMOTE_BRIDGE_FILE = 'web-remote-bridge.js';

export interface WebRemoteCall {
  channel: string;
  /** Arguments, encoded with `encodeWire`. */
  args: unknown;
}

export type WebRemoteReply = { ok: true; value: unknown } | { ok: false; error: string };

export interface WebRemoteEvent {
  channel: string;
  args: unknown;
}

export { MAX_EXPIRY_DAYS, TOKEN_ROLES } from '../core/domain/apiTokens';
export {
  DEFAULT_WEB_UI_SETTINGS,
  hasSignInMethod,
  type LdapSettings,
  type OidcSettings,
  type ProxyAuthSettings,
  webUiProblem,
  type WebUiSettings,
} from '../core/domain/authSettings';
export { BUILT_IN_ROLES } from '../core/domain/roles';
export {
  API_TOKEN_CHANNELS,
  type ApiTokensApi,
  type ApiTokenView,
  type CreateApiTokenRequest,
  type CreatedApiToken,
  type TokenRole,
} from './apiTokens';
export {
  WEB_UI_SETTINGS_CHANNELS,
  type WebUiSettingsApi,
  type WebUiSettingsUpdate,
  type WebUiSettingsView,
} from './settings';
export { decodeWire, encodeWire } from './wire';
