import type { ApiScope, ApiTokenKind, ApiTokenView, UserTokenRole } from '../core/domain/apiTokens';

/** Outside the remote channel list: tokens are made and revoked at the desktop only. */
export const API_TOKEN_CHANNELS = {
  list: 'webUiApiTokens:list',
  create: 'webUiApiTokens:create',
  revoke: 'webUiApiTokens:revoke',
  getOrigins: 'webUiApiTokens:getOrigins',
  setOrigins: 'webUiApiTokens:setOrigins',
} as const;

export type { ApiScope, ApiTokenKind, ApiTokenView, UserTokenRole };

export type CreateApiTokenRequest =
  | {
      kind: 'machine';
      name: string;
      scopes: ApiScope[];
      /** Null: the token does not expire until it is revoked. */
      expiresInDays: number | null;
    }
  | {
      kind: 'user';
      name: string;
      /** The person the token acts as. */
      user: string;
      role: UserTokenRole;
      expiresInDays: number | null;
    };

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
  /** Web pages on other origins that may call the API with a token. */
  getApiOrigins?: () => Promise<string[]>;
  setApiOrigins?: (origins: string[]) => Promise<string[]>;
}
