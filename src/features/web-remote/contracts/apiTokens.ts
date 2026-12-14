import type { ApiScope, ApiTokenKind, ApiTokenView, UserTokenRole } from '../core/domain/apiTokens';

/** Desktop IPC only. Browser sessions have separate authenticated token routes. */
export const API_TOKEN_CHANNELS = {
  getPaidActivation: 'webUiApiTokens:getPaidActivation',
  setPaidActivation: 'webUiApiTokens:setPaidActivation',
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
      teamName?: string;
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
  getPaidActivation?: () => Promise<boolean>;
  setPaidActivation?: (enabled: boolean) => Promise<boolean>;
  /** The browser uses authenticated HTTP for these three operations. */
  listApiTokens?: () => Promise<ApiTokenView[]>;
  createApiToken?: (request: CreateApiTokenRequest) => Promise<CreatedApiToken>;
  revokeApiToken?: (id: string) => Promise<void>;
  /** Web pages on other origins that may call the API with a token. */
  getApiOrigins?: () => Promise<string[]>;
  setApiOrigins?: (origins: string[]) => Promise<string[]>;
}
