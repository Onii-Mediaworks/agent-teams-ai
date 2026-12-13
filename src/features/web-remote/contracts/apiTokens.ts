import type { ApiTokenView, TokenRole } from '../core/domain/apiTokens';

/** Outside the remote channel list: tokens are made and revoked at the desktop only. */
export const API_TOKEN_CHANNELS = {
  list: 'webUiApiTokens:list',
  create: 'webUiApiTokens:create',
  revoke: 'webUiApiTokens:revoke',
} as const;

export type { ApiTokenView, TokenRole };

export interface CreateApiTokenRequest {
  name: string;
  role: TokenRole;
  /** Null: the token does not expire until it is revoked. */
  expiresInDays: number | null;
}

export interface CreatedApiToken {
  token: ApiTokenView;
  /** Shown once. It cannot be read back later. */
  secret: string;
}

export interface ApiTokensApi {
  /** Desktop only; absent in the browser client. */
  listApiTokens?: () => Promise<ApiTokenView[]>;
  createApiToken?: (request: CreateApiTokenRequest) => Promise<CreatedApiToken>;
  revokeApiToken?: (id: string) => Promise<void>;
}
