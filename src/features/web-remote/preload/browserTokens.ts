import {
  WEB_REMOTE_ROUTES,
  type ApiTokensApi,
  type ApiTokenView,
  type CreatedApiToken,
} from '../contracts';

/** Named browser sessions use the web server's own token routes. Desktop IPC stays closed. */
export function browserTokens(send: typeof fetch): ApiTokensApi {
  async function call<T>(method: string, suffix = '', body?: unknown): Promise<T> {
    const response = await send(WEB_REMOTE_ROUTES.tokens + suffix, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      ...(body === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const problem = (await response.json().catch(() => null)) as { error?: unknown } | null;
      throw new Error(
        typeof problem?.error === 'string' ? problem.error : 'Token request refused.'
      );
    }
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
  }
  return {
    listApiTokens: () => call<ApiTokenView[]>('GET'),
    createApiToken: (request) => call<CreatedApiToken>('POST', '', request),
    revokeApiToken: (id) => call<void>('DELETE', '/' + encodeURIComponent(id)),
  };
}
