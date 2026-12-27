import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { TeamTaskAttachmentStore } from '@main/services/team/TeamTaskAttachmentStore';
import { getAppDataPath, setAppDataBasePath } from '@main/utils/pathDecoder';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const encoded = (value: string) => Buffer.from(value).toString('base64');
const dir = () => path.join(getAppDataPath(), 'task-attachments', 'team', 'task');
const save = (store: TeamTaskAttachmentStore, filename: string, data: string) =>
  store.saveAttachment('team', 'task', 'attachment', filename, 'text/plain', encoded(data));

describe('native task attachment publication', () => {
  let root: string;
  beforeEach(async () => {
    root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'task-attachment-storage-'));
    setAppDataBasePath(root);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    setAppDataBasePath(null);
    await fs.promises.rm(root, { recursive: true, force: true });
  });
  it('refuses duplicate IDs with identical or different filenames and preserves original bytes', async () => {
    const store = new TeamTaskAttachmentStore();
    await save(store, 'original.txt', 'original');
    await expect(save(store, 'original.txt', 'replacement')).rejects.toThrow('already exists');
    await expect(save(store, 'renamed.txt', 'replacement')).rejects.toThrow('already exists');
    expect(await fs.promises.readdir(dir())).toEqual(['attachment--original.txt']);
    expect(await store.getAttachment('team', 'task', 'attachment', 'text/plain')).toBe(
      encoded('original')
    );
  });
  it('serializes competing duplicate IDs across separate instances in this process', async () => {
    const results = await Promise.allSettled([
      save(new TeamTaskAttachmentStore(), 'first.txt', 'first'),
      save(new TeamTaskAttachmentStore(), 'second.txt', 'second'),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(await fs.promises.readdir(dir())).toHaveLength(1);
  });
  it('does not clobber a different process publishing the exact filename first', async () => {
    const link = fs.promises.link.bind(fs.promises);
    vi.spyOn(fs.promises, 'link').mockImplementationOnce(async (source, target) => {
      await fs.promises.writeFile(target, 'other-process', { flag: 'wx' });
      await link(source, target);
    });
    await expect(
      save(new TeamTaskAttachmentStore(), 'original.txt', 'our-data')
    ).rejects.toMatchObject({ code: 'EEXIST' });
    expect(await fs.promises.readdir(dir())).toEqual(['attachment--original.txt']);
    expect(await fs.promises.readFile(path.join(dir(), 'attachment--original.txt'), 'utf8')).toBe(
      'other-process'
    );
  });

  it('uses atomically empty-only cleanup even if another writer arrives just before removal', async () => {
    const store = new TeamTaskAttachmentStore();
    await save(store, 'original.txt', 'original');
    const rmdir = fs.promises.rmdir.bind(fs.promises);
    vi.spyOn(fs.promises, 'rmdir').mockImplementationOnce(async (target) => {
      await fs.promises.writeFile(path.join(dir(), 'new--new.txt'), 'new-concurrent');
      return rmdir(target);
    });
    await store.deleteAttachment('team', 'task', 'attachment', 'text/plain');
    expect(await fs.promises.readFile(path.join(dir(), 'new--new.txt'), 'utf8')).toBe(
      'new-concurrent'
    );
  });
  it('fails closed rather than choosing arbitrary bytes for an already ambiguous attachment ID', async () => {
    await fs.promises.mkdir(dir(), { recursive: true });
    await fs.promises.writeFile(path.join(dir(), 'attachment--first.txt'), 'first');
    await fs.promises.writeFile(path.join(dir(), 'attachment--second.txt'), 'second');
    const store = new TeamTaskAttachmentStore();
    await expect(store.getAttachment('team', 'task', 'attachment', 'text/plain')).rejects.toThrow(
      'Ambiguous'
    );
    await expect(
      store.deleteAttachment('team', 'task', 'attachment', 'text/plain')
    ).rejects.toThrow('Ambiguous');
    expect(await fs.promises.readdir(dir())).toHaveLength(2);
  });
});
