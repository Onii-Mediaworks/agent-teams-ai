import { apiUrlProblem } from '../../core/domain/settings';

const TIMEOUT_MS = 30_000;
const MAX_BYTES = 2_000_000;

export type Fetch = typeof fetch;

/** The end of a long text, which in a log is where the failure is. */
export async function readTail(response: Response, limit: number): Promise<string> {
  const text = await response.text();
  return text.length > limit ? text.slice(-limit) : text;
}

export function githubRequest(apiUrl: string, credential: string, fetcher: Fetch) {
  const problem = apiUrlProblem(apiUrl);
  if (problem) throw new Error(problem);
  const base = apiUrl.replace(/\/+$/, '');

  const send = (path: string, method: string, body?: unknown): Promise<Response> =>
    fetcher(`${base}${path}`, {
      method,
      // Following a redirect would send the credential wherever it points.
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${credential}`,
        'user-agent': 'agent-teams',
        'x-github-api-version': '2022-11-28',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

  const failure = async (response: Response): Promise<Error> => {
    let message = '';
    try {
      message = String(((await response.json()) as { message?: unknown }).message ?? '');
    } catch {
      // The status alone will have to do.
    }
    return new Error(`GitHub refused the request (${response.status}${message && `: ${message}`})`);
  };

  return {
    async json(path: string, method = 'GET', body?: unknown): Promise<unknown> {
      const response = await send(path, method, body);
      if (!response.ok) throw await failure(response);
      const text = await response.text();
      if (text.length > MAX_BYTES) throw new Error('GitHub sent more than can be handled.');
      return text ? (JSON.parse(text) as unknown) : null;
    },
    /** Logs live elsewhere, behind a signed address that needs no credential. */
    async download(path: string, limit: number): Promise<string> {
      const response = await send(path, 'GET');
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        const target = new URL(location);
        if (target.protocol !== 'https:') throw new Error('GitHub pointed to an unsafe address.');
        const file = await fetcher(target, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!file.ok) throw new Error(`The log could not be downloaded (${file.status}).`);
        return readTail(file, limit);
      }
      if (!response.ok) throw await failure(response);
      return readTail(response, limit);
    },
  };
}
