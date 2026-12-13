import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export const MAX_API_ORIGINS = 20;

/** `https://app.example.com` or `http://localhost:5173`: scheme, host and port only. */
export function normalizeOrigin(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Each origin must be text.');
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(`“${String(value).slice(0, 80)}” is not a web address.`);
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.origin === 'null') {
    throw new Error('Origins must start with http:// or https://.');
  }
  if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error(`Use only the scheme, host and port, like ${url.origin}.`);
  }
  return url.origin;
}

/**
 * Web pages on other origins that may call the API with a token. Empty by default, so a page on
 * another site cannot call it. Cookies are never accepted across origins.
 */
export class ApiOriginsStore {
  private origins: string[] | null = null;

  constructor(private readonly file: string) {}

  private async load(): Promise<string[]> {
    if (this.origins) return this.origins;
    try {
      const parsed: unknown = JSON.parse(await readFile(this.file, 'utf8'));
      this.origins = Array.isArray(parsed)
        ? parsed.flatMap((entry) => {
            try {
              return [normalizeOrigin(entry)];
            } catch {
              return [];
            }
          })
        : [];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      this.origins = [];
    }
    return this.origins;
  }

  async list(): Promise<string[]> {
    return [...(await this.load())];
  }

  async allows(origin: string): Promise<boolean> {
    return (await this.load()).includes(origin);
  }

  async set(values: unknown): Promise<string[]> {
    if (!Array.isArray(values)) throw new Error('Origins must be a list.');
    const next = [...new Set(values.map(normalizeOrigin))];
    if (next.length > MAX_API_ORIGINS) throw new Error(`At most ${MAX_API_ORIGINS} origins.`);
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
    const temporary = `${this.file}.tmp`;
    await writeFile(temporary, JSON.stringify(next, null, 2), { mode: 0o600 });
    await rename(temporary, this.file);
    this.origins = next;
    return [...next];
  }
}
