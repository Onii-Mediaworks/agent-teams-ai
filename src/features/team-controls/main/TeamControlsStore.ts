import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { createLogger } from '@shared/utils/logger';

const logger = createLogger('Service:TeamControlsStore');

/** Per-team run-time limits, kept across restarts. Unreadable data means no limit is lost silently: it is logged. */
export class TeamControlsStore {
  private readonly limits = new Map<string, number>();
  private file: string | null = null;

  persistTo(file: string): void {
    this.file = file;
    this.limits.clear();
    try {
      const stored = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      for (const [team, minutes] of Object.entries(stored)) {
        if (typeof minutes === 'number' && Number.isInteger(minutes) && minutes > 0) {
          this.limits.set(team, minutes);
        }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        logger.warn(`Could not read team limits: ${String(error)}`);
      }
    }
  }

  getLimit(teamName: string): number | null {
    return this.limits.get(teamName) ?? null;
  }

  /** Returns false when the change could not be saved, so a limit is never shown but not kept. */
  setLimit(teamName: string, minutes: number | null): boolean {
    if (!this.file) return false;
    const previous = this.limits.get(teamName);
    if (minutes === null) this.limits.delete(teamName);
    else this.limits.set(teamName, minutes);
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      const temporary = `${this.file}.tmp`;
      writeFileSync(temporary, JSON.stringify(Object.fromEntries(this.limits), null, 2), {
        mode: 0o600,
      });
      renameSync(temporary, this.file);
      return true;
    } catch (error) {
      logger.warn(`Could not save team limits: ${String(error)}`);
      if (previous === undefined) this.limits.delete(teamName);
      else this.limits.set(teamName, previous);
      return false;
    }
  }
}
