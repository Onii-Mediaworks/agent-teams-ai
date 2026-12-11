import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { EMPTY_SETTINGS, parseSettings } from '../../core/domain/settings';

import type { PipelineRecord, PipelineSettings } from '../../contracts';

/** Encrypts with the operating system's keychain. */
export interface SecretBox {
  available(): boolean;
  encrypt(value: string): Buffer;
  decrypt(value: Buffer): string;
}

async function readIfPresent(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function replaceFile(file: string, content: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(`${file}.tmp`, content, { mode: 0o600 });
  await rename(`${file}.tmp`, file);
}

/**
 * Connections, grants, credentials and history, kept in the app's own data
 * folder, which sandboxed teams cannot read or write.
 */
export function pipelineFiles(directory: string, secrets: SecretBox) {
  const settingsFile = join(directory, 'settings.json');
  const credentialsFile = join(directory, 'credentials.json');
  const historyFile = join(directory, 'history.jsonl');
  let writes: Promise<unknown> = Promise.resolve();
  const inOrder = <T>(operation: () => Promise<T>): Promise<T> => {
    const result = writes.then(operation, operation);
    writes = result.catch(() => undefined);
    return result;
  };

  const credentials = async (): Promise<Record<string, string>> =>
    JSON.parse((await readIfPresent(credentialsFile)) ?? '{}') as Record<string, string>;

  const readSettings = async (): Promise<PipelineSettings> => {
    const text = await readIfPresent(settingsFile);
    return text === null ? EMPTY_SETTINGS : parseSettings(JSON.parse(text));
  };
  const writeSettings = (next: PipelineSettings): Promise<void> =>
    replaceFile(settingsFile, `${JSON.stringify(next, null, 2)}\n`);

  return {
    settings: readSettings,
    saveSettings(next: PipelineSettings): Promise<void> {
      const checked = parseSettings(next);
      return inOrder(() => writeSettings(checked));
    },
    /** Reads and writes in one step, so two changes cannot overwrite each other. */
    updateSettings(change: (current: PipelineSettings) => PipelineSettings): Promise<void> {
      return inOrder(async () => writeSettings(parseSettings(change(await readSettings()))));
    },
    /** Which connections have a saved credential, without reading any. */
    async credentialIds(): Promise<string[]> {
      return Object.keys(await credentials());
    },
    async credential(connectionId: string): Promise<string | null> {
      const stored = (await credentials())[connectionId];
      return stored && secrets.available() ? secrets.decrypt(Buffer.from(stored, 'base64')) : null;
    },
    /** An empty value removes the credential. */
    saveCredential(connectionId: string, value: string): Promise<void> {
      return inOrder(async () => {
        const all = await credentials();
        if (!value) delete all[connectionId];
        else if (!secrets.available())
          throw new Error('No system keychain is available, so the credential was not saved.');
        else all[connectionId] = secrets.encrypt(value).toString('base64');
        await replaceFile(credentialsFile, JSON.stringify(all));
      });
    },
    record(entry: Omit<PipelineRecord, 'at'>): Promise<void> {
      return inOrder(async () => {
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const line = JSON.stringify({ at: new Date().toISOString(), ...entry });
        await appendFile(historyFile, `${line}\n`, { mode: 0o600 });
      });
    },
    /** Newest first. */
    async history(limit: number): Promise<PipelineRecord[]> {
      const lines = ((await readIfPresent(historyFile)) ?? '').split('\n').filter(Boolean);
      return lines
        .slice(-limit)
        .reverse()
        .flatMap((line) => {
          try {
            return [JSON.parse(line) as PipelineRecord];
          } catch {
            return [];
          }
        });
    },
  };
}

export type PipelineFiles = ReturnType<typeof pipelineFiles>;
