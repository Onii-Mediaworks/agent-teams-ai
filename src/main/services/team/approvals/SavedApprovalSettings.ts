/**
 * Each team's approval settings, kept across restarts. Without this a restarted
 * app is back to its defaults until the window happens to send them again.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { createLogger } from '@shared/utils/logger';

import type { ToolApprovalSettings } from '@shared/types/team';

const logger = createLogger('Service:SavedApprovalSettings');

export class SavedApprovalSettings {
  private readonly byTeam = new Map<string, ToolApprovalSettings>();
  private file: string | null = null;

  /** Loads what was saved and saves every change from now on. */
  persistTo(file: string): void {
    this.file = file;
    this.byTeam.clear();
    try {
      const stored = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      for (const [team, settings] of Object.entries(stored)) {
        // Anything unreadable falls back to the defaults, which ask first.
        if (isSettings(settings)) this.byTeam.set(team, settings);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        logger.warn(`Could not read saved approval settings: ${String(error)}`);
      }
    }
  }

  get(teamName: string): ToolApprovalSettings | undefined {
    return this.byTeam.get(teamName);
  }

  set(teamName: string, settings: ToolApprovalSettings): void {
    if (!this.file) return;
    this.byTeam.set(teamName, settings);
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      const temporary = `${this.file}.tmp`;
      writeFileSync(temporary, JSON.stringify(Object.fromEntries(this.byTeam), null, 2), {
        mode: 0o600,
      });
      renameSync(temporary, this.file);
    } catch (error) {
      logger.warn(`Could not save approval settings: ${String(error)}`);
    }
  }
}

function isSettings(value: unknown): value is ToolApprovalSettings {
  if (typeof value !== 'object' || value === null) return false;
  const settings = value as Partial<ToolApprovalSettings>;
  return (
    typeof settings.autoAllowAll === 'boolean' &&
    typeof settings.autoAllowFileEdits === 'boolean' &&
    typeof settings.autoAllowSafeBash === 'boolean' &&
    ['allow', 'deny', 'wait'].includes(settings.timeoutAction ?? '') &&
    typeof settings.timeoutSeconds === 'number'
  );
}

/** Does nothing until the app tells it where to save. */
export const savedApprovalSettings = new SavedApprovalSettings();
