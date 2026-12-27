import {
  atomicCreateAsync,
  type DurablePathRemovalProofHooks,
  removePathWithIdentityFenceAsync,
} from '@main/utils/atomicWrite';
import { getAppDataPath } from '@main/utils/pathDecoder';
import { createLogger } from '@shared/utils/logger';
import * as fs from 'fs';
import * as path from 'path';

import { NodeTaskAttachmentMutationCoordinator } from './TaskAttachmentMutationCoordinator';

import type { AttachmentMediaType, TaskAttachmentMeta } from '@shared/types';

const logger = createLogger('Service:TeamTaskAttachmentStore');
const taskAttachmentMutations = new NodeTaskAttachmentMutationCoordinator();

const MAX_ATTACHMENT_SIZE = 20 * 1024 * 1024; // 20 MB
const TEAM_TASK_ATTACHMENT_DELETE_OPTIONS = {
  recursive: true,
  force: true,
  maxRetries: 5,
  retryDelay: 50,
} as const;

export class TeamTaskAttachmentStore {
  private assertSafePathSegment(label: string, value: string): void {
    if (
      value.length === 0 ||
      value.trim().length === 0 ||
      value === '.' ||
      value === '..' ||
      value.includes('/') ||
      value.includes('\\') ||
      value.includes('..') ||
      value.includes('\0')
    ) {
      throw new Error(`Invalid ${label}`);
    }
  }

  /** Returns the directory for a specific task's attachments. */
  private getTaskDir(teamName: string, taskId: string): string {
    this.assertSafePathSegment('teamName', teamName);
    this.assertSafePathSegment('taskId', taskId);
    return path.join(getAppDataPath(), 'task-attachments', teamName, taskId);
  }

  async deleteTeamAttachments(
    teamName: string,
    isDeletionTargetCurrent: (detachedPath?: string) => Promise<boolean> = async () => true,
    proofHooks?: DurablePathRemovalProofHooks
  ): Promise<boolean> {
    this.assertSafePathSegment('teamName', teamName);
    const attachmentsDir = path.join(getAppDataPath(), 'task-attachments');
    const removal = await removePathWithIdentityFenceAsync(path.join(attachmentsDir, teamName), {
      ...TEAM_TASK_ATTACHMENT_DELETE_OPTIONS,
      durability: 'strict',
      reservePublicDirectory: true,
      validateDetached: (detachedPath) => isDeletionTargetCurrent(detachedPath),
      ...(proofHooks ? { proofHooks } : {}),
    });
    return proofHooks ? removal === 'deleted' : removal !== 'changed';
  }

  /** Stable ID-only target prevents different filenames racing to create the same identity. */
  private getStoredFilePath(teamName: string, taskId: string, attachmentId: string): string {
    this.assertSafePathSegment('attachmentId', attachmentId);
    return path.join(this.getTaskDir(teamName, taskId), `${attachmentId}--attachment`);
  }

  private getTaskMutationKey(teamName: string, taskId: string): string {
    this.assertSafePathSegment('teamName', teamName);
    this.assertSafePathSegment('taskId', taskId);
    return path.join(getAppDataPath(), 'task-attachment-mutation-locks', teamName, taskId);
  }

  private async findAttachmentFilePath(
    teamName: string,
    taskId: string,
    attachmentId: string,
    _mimeType?: string
  ): Promise<string | null> {
    const dir = this.getTaskDir(teamName, taskId);

    // Canonical format: "<id>--<filename>"
    try {
      const entries = await fs.promises.readdir(dir);
      const prefix = `${attachmentId}--`;
      const matches = entries.filter((e) => e.startsWith(prefix));
      if (matches.length > 1) {
        throw new Error(`Ambiguous task attachment ID: ${attachmentId}`);
      }
      if (matches.length === 1) {
        return path.join(dir, matches[0]);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      // Non-directory or other IO errors should surface.
      throw error;
    }

    return null;
  }

  /**
   * Save an attachment to disk. Data is expected as a base64-encoded string.
   * Returns metadata for the saved attachment.
   */
  async saveAttachment(
    teamName: string,
    taskId: string,
    attachmentId: string,
    filename: string,
    mimeType: AttachmentMediaType,
    base64Data: string
  ): Promise<TaskAttachmentMeta> {
    const trimmed = base64Data.trim();
    // Avoid allocating huge Buffers for obviously too-large payloads.
    // Base64 decoded size is roughly 3/4 of the string length minus padding.
    const padding = trimmed.endsWith('==') ? 2 : trimmed.endsWith('=') ? 1 : 0;
    const estimatedBytes = Math.max(0, Math.floor((trimmed.length * 3) / 4) - padding);
    if (estimatedBytes > MAX_ATTACHMENT_SIZE) {
      throw new Error(
        `Attachment too large: ${(estimatedBytes / (1024 * 1024)).toFixed(1)} MB (max ${MAX_ATTACHMENT_SIZE / (1024 * 1024)} MB)`
      );
    }

    const buffer = Buffer.from(trimmed, 'base64');
    if (buffer.length > MAX_ATTACHMENT_SIZE) {
      throw new Error(
        `Attachment too large: ${(buffer.length / (1024 * 1024)).toFixed(1)} MB (max ${MAX_ATTACHMENT_SIZE / (1024 * 1024)} MB)`
      );
    }

    const filePath = this.getStoredFilePath(teamName, taskId, attachmentId);
    return taskAttachmentMutations.run(this.getTaskMutationKey(teamName, taskId), async (guard) => {
      if (await this.findAttachmentFilePath(teamName, taskId, attachmentId)) {
        throw new Error(`Task attachment already exists: ${attachmentId}`);
      }
      // Publish a fully written, synced file without overwriting any existing target.
      guard.assertHealthy();
      await atomicCreateAsync(filePath, buffer);
      guard.markCommitted();
      const meta: TaskAttachmentMeta = {
        id: attachmentId,
        filename,
        mimeType,
        size: buffer.length,
        addedAt: new Date().toISOString(),
        filePath,
      };
      logger.debug(`[${teamName}] Saved task attachment ${attachmentId} for task #${taskId}`);
      return meta;
    });
  }

  /**
   * Read an attachment file and return its base64 data.
   */
  async getAttachment(
    teamName: string,
    taskId: string,
    attachmentId: string,
    mimeType: AttachmentMediaType
  ): Promise<string | null> {
    const filePath = await this.findAttachmentFilePath(teamName, taskId, attachmentId, mimeType);
    if (!filePath) return null;

    try {
      const buffer = await fs.promises.readFile(filePath);
      return buffer.toString('base64');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  /**
   * Delete an attachment file from disk.
   */
  async deleteAttachment(
    teamName: string,
    taskId: string,
    attachmentId: string,
    mimeType: AttachmentMediaType
  ): Promise<void> {
    const dir = this.getTaskDir(teamName, taskId);
    await taskAttachmentMutations.run(this.getTaskMutationKey(teamName, taskId), async (guard) => {
      const filePath = await this.findAttachmentFilePath(teamName, taskId, attachmentId, mimeType);
      if (!filePath) return;
      try {
        guard.assertHealthy();
        await fs.promises.unlink(filePath);
        guard.markCommitted();
        logger.debug(`[${teamName}] Deleted task attachment ${attachmentId} for task #${taskId}`);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      // A writer in another process can create a file before cleanup. Let the
      // filesystem decide emptiness atomically; never delete the entire tree.
      try {
        await fs.promises.rmdir(dir);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== 'ENOENT' && code !== 'ENOTEMPTY' && code !== 'EEXIST') {
          logger.warn(
            `[${teamName}] Failed to clean task attachment directory for task #${taskId}`
          );
        }
      }
    });
  }
}
