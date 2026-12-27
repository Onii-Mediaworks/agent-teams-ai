import type { TaskAttachmentBackupSource } from './TaskAttachmentBackupSource';

export async function settleTaskAttachmentBackup(input: {
  source: TaskAttachmentBackupSource;
  teamName: string;
  backupDirectory: string;
  fileStats: Record<string, unknown>;
  current: () => boolean;
  assertPublicationCurrent: () => Promise<void>;
  persistManifest: (assertCurrent: () => Promise<void>) => Promise<void>;
}): Promise<void> {
  if (!(await input.source.getPendingTeams()).has(input.teamName)) return;
  const assertCurrent = async () => {
    if (!input.current()) throw new Error('Task attachment backup settlement interrupted');
    await input.assertPublicationCurrent();
  };
  await input.source.settlePendingDeletions(input.teamName, input.backupDirectory, input.fileStats, {
    assertCurrent,
    canComplete: input.current,
    publishBackupChange: async () => {
      await assertCurrent();
      await input.persistManifest(assertCurrent);
      return input.current();
    },
  });
}
