import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { createTaskAttachmentBackupSource } from '@main/services/team/createTaskAttachmentBackupSource';
import { TeamTaskAttachmentStore } from '@main/services/team/TeamTaskAttachmentStore';
import { setAppDataBasePath } from '@main/utils/pathDecoder';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const id = '11111111-1111-4111-8111-111111111111';
const team = 'team';
const task = 'task';
const bytes = Buffer.from('synthetic original');
const relative = `task-attachments/${task}/${id}--attachment`;

async function prepare(store: TeamTaskAttachmentStore) {
  const metadata = await store.saveAttachment(
    team,
    task,
    id,
    'proof.txt',
    'text/plain',
    bytes.toString('base64')
  );
  await store.runTaskTransaction(team, task, async (transaction) => {
    expect(await transaction.prepareAttachmentDeletion(id, 'text/plain')).not.toBeNull();
    // Process termination after the durable prepare would leave exactly this journal state.
  });
  return metadata.filePath!;
}

describe('native attachment deletion backup recovery', () => {
  let root: string;
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'attachment-backup-recovery-'));
    setAppDataBasePath(root);
  });
  afterEach(async () => {
    setAppDataBasePath(null);
    await fs.rm(root, { recursive: true, force: true });
  });
  it('protects a still-referenced prepared generation and filters internal filesystem artifacts', async () => {
    const store = new TeamTaskAttachmentStore();
    const original = await prepare(store);
    const source = createTaskAttachmentBackupSource(
      async () => ({ comments: [{ attachments: [{ id }] }] }),
      async () => true
    );
    expect((await source.collect(team)).files.map((file) => file.relPath)).toEqual([relative]);
    expect(source.collectSync(team).map((file) => file.relPath)).toEqual([relative]);
    await source.reconcilePendingDeletions(team);
    expect(await fs.readFile(original)).toEqual(bytes);
    expect(await source.getPendingTeams()).toEqual(new Set());
  });
  it('recovers an unreferenced prepared deletion, then retains the journal until the backup manifest is persisted', async () => {
    const store = new TeamTaskAttachmentStore();
    const original = await prepare(store);
    const backupDir = path.join(root, 'backup');
    const backedUp = path.join(backupDir, relative);
    await fs.mkdir(path.dirname(backedUp), { recursive: true });
    await fs.writeFile(backedUp, bytes);
    const stats = { [relative]: { size: bytes.length } };
    const source = createTaskAttachmentBackupSource(
      async () => ({ attachments: [] }),
      async () => true
    );
    await source.reconcilePendingDeletions(team);
    await expect(fs.readFile(original)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await source.getPendingTeams()).toEqual(new Set([team]));
    const persisted = vi.fn(async () => false);
    await source.settlePendingDeletions(team, backupDir, stats, {
      publishBackupChange: persisted,
      assertCurrent: async () => {},
    });
    await expect(fs.readFile(backedUp)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(persisted).toHaveBeenCalledTimes(1);
    expect(await source.getPendingTeams()).toEqual(new Set([team]));
    persisted.mockResolvedValueOnce(true);
    await source.settlePendingDeletions(team, backupDir, stats, {
      publishBackupChange: persisted,
      assertCurrent: async () => {},
    });
    expect(await source.getPendingTeams()).toEqual(new Set());
  });
  it('never treats unavailable reference metadata or foreign ownership as proof to delete', async () => {
    const store = new TeamTaskAttachmentStore();
    const original = await prepare(store);
    const foreign = createTaskAttachmentBackupSource(
      async () => ({ attachments: [] }),
      async () => false
    );
    await foreign.reconcilePendingDeletions(team);
    expect(await fs.readFile(original)).toEqual(bytes);
    const missing = createTaskAttachmentBackupSource(
      async () => null,
      async () => true
    );
    await expect(missing.reconcilePendingDeletions(team)).rejects.toThrow(
      'reference source unavailable'
    );
    expect(await fs.readFile(original)).toEqual(bytes);
    expect(await missing.getPendingTeams()).toEqual(new Set([team]));
  });
});
