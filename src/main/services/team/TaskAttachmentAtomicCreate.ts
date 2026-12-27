import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { syncFile } from '@main/utils/durableFileSync';

import { hasTrustworthyDurablePathIdentity } from './TaskAttachmentIdentity';

type AtomicWriteDirectorySyncOutcome =
  | 'durable'
  | 'unsupported-platform'
  | 'best-effort-unavailable'
  | 'failed-after-publish';

export interface AtomicCreateResult {
  dev: number;
  ino: number;
  birthtimeMs: number;
  size: number;
  /** Transaction-owned hardlink that pins the published inode until commit/rollback. */
  pinPath?: string;
}

export async function createPinnedTaskAttachmentFile(
  targetPath: string,
  data: string | Buffer,
  options: { mode?: number; retainPin?: boolean; requireTrustworthyIdentity?: boolean } = {}
): Promise<AtomicCreateResult> {
  const dir = path.dirname(targetPath);
  const tmpPath = path.join(dir, `.review-create.${randomUUID()}.tmp`);
  let directorySync: DirectorySyncPreparation | null = null;
  try {
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(tmpPath, data, {
      ...(typeof data === 'string' ? { encoding: 'utf8' as const } : {}),
      flag: 'wx',
      ...(options.mode === undefined ? {} : { mode: options.mode }),
    });

    await syncFile(tmpPath, true);
    const identity = await fs.promises.lstat(tmpPath);
    if (options.requireTrustworthyIdentity && !hasTrustworthyDurablePathIdentity(identity)) {
      throw new Error('Atomic create identity is not trustworthy enough for publication');
    }
    // Probe directory fsync before publish; after link, durability uncertainty is terminal success
    // because callers can neither roll back nor safely retry a create they believe failed.
    directorySync = await prepareDirectorySync(dir, true);
    await fs.promises.link(tmpPath, targetPath);
    if (!options.retainPin) {
      try {
        await fs.promises.unlink(tmpPath);
      } catch {
        // The target is already a fully synced hardlink. Keep terminal success; a later
        // authorization pass removes this reserved sibling link.
      }
    }
    await finishDirectorySyncAfterPublish(directorySync);
    return {
      dev: identity.dev,
      ino: identity.ino,
      birthtimeMs: identity.birthtimeMs,
      size: identity.size,
      ...(options.retainPin ? { pinPath: tmpPath } : {}),
    };
  } catch (error) {
    await closeDirectorySync(directorySync);
    await fs.promises.unlink(tmpPath).catch(() => undefined);
    throw error;
  }
}

type DirectorySyncPreparation =
  | { readonly status: 'ready'; readonly handle: fs.promises.FileHandle }
  | { readonly status: 'unsupported-platform' | 'best-effort-unavailable' };

const UNSUPPORTED_DIRECTORY_SYNC_CODES = new Set(['EINVAL', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP']);

function isUnsupportedDirectorySyncError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  if (code && UNSUPPORTED_DIRECTORY_SYNC_CODES.has(code)) return true;
  return (
    process.platform === 'win32' &&
    (code === 'EACCES' || code === 'EPERM' || code === 'EISDIR' || code === 'EBADF')
  );
}

async function prepareDirectorySync(
  dirPath: string,
  strict: boolean
): Promise<DirectorySyncPreparation> {
  // Node cannot reliably open directory handles on Windows. File fsync plus atomic rename remains
  // the strongest supported behavior there; treating that platform limitation as a failed write
  // would break callers even though their target was publishable.
  if (process.platform === 'win32') {
    return { status: 'unsupported-platform' };
  }

  let fd: fs.promises.FileHandle | null = null;
  try {
    fd = await fs.promises.open(dirPath, 'r');
    // Probe support before publication. This also persists the temporary directory entry.
    await fd.sync();
    return { status: 'ready', handle: fd };
  } catch (error) {
    await fd?.close().catch(() => undefined);
    if (isUnsupportedDirectorySyncError(error)) {
      return { status: 'unsupported-platform' };
    }
    if (strict) {
      throw error instanceof Error
        ? error
        : new Error('Directory synchronization failed with a non-Error value', { cause: error });
    }
    return { status: 'best-effort-unavailable' };
  }
}

async function closeDirectorySync(preparation: DirectorySyncPreparation | null): Promise<void> {
  if (preparation?.status !== 'ready') return;
  await preparation.handle.close().catch(() => undefined);
}

async function finishDirectorySyncAfterPublish(
  preparation: DirectorySyncPreparation | null
): Promise<AtomicWriteDirectorySyncOutcome | null> {
  if (!preparation) return null;
  if (preparation.status !== 'ready') return preparation.status;

  try {
    await preparation.handle.sync();
    return 'durable';
  } catch {
    // rename already published the complete file. Do not turn a durability uncertainty into a
    // misleading publication failure; a later write can safely retry the same current snapshot.
    return 'failed-after-publish';
  } finally {
    await closeDirectorySync(preparation);
  }
}
