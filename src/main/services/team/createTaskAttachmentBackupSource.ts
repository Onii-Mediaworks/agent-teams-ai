import { TaskAttachmentBackupSource } from './TaskAttachmentBackupSource';
import { TeamTaskAttachmentStore } from './TeamTaskAttachmentStore';

export interface TaskAttachmentReferenceView {
  attachments?: ReadonlyArray<{ id: string }>;
  comments?: ReadonlyArray<{ attachments?: ReadonlyArray<{ id: string }> }>;
}
export function createTaskAttachmentBackupSource(
  getTask:
    | ((teamName: string, taskId: string) => Promise<TaskAttachmentReferenceView | null>)
    | undefined,
  ownsTeam: (teamName: string) => Promise<boolean>
): TaskAttachmentBackupSource {
  if (!getTask) return new TaskAttachmentBackupSource();
  const store = new TeamTaskAttachmentStore();
  const isReferenced = async (teamName: string, taskId: string, id: string): Promise<boolean> => {
    if (!(await ownsTeam(teamName)))
      throw new Error('Task attachment reference ownership unavailable');
    const task = await getTask(teamName, taskId);
    if (!task) throw new Error('Task attachment reference source unavailable');
    return Boolean(
      task.attachments?.some((item) => item.id === id) ||
      task.comments?.some((comment) => comment.attachments?.some((item) => item.id === id))
    );
  };
  return new TaskAttachmentBackupSource({
    reconcilePendingDeletions: async (requestedTeam) => {
      for (const teamName of await store.getPendingTaskAttachmentDeletionTeams()) {
        if (requestedTeam !== undefined && requestedTeam !== teamName) continue;
        if (await ownsTeam(teamName))
          await store.reconcilePendingAttachmentDeletions(isReferenced, teamName);
      }
    },
    getBackupExclusions: (name) => store.getTaskAttachmentBackupExclusions(name, isReferenced),
    getPendingTeams: () => store.getPendingTaskAttachmentDeletionTeams(),
    getCompletionCandidates: (name) => store.getTaskAttachmentDeletionCompletionCandidates(name),
    completePendingDeletions: (name, ids, replacements, canComplete) =>
      store.completePendingTaskAttachmentDeletions(
        name,
        isReferenced,
        replacements,
        ids,
        canComplete
      ),
  });
}
