import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { createLogger } from '@shared/utils/logger';

const logger = createLogger('Service:ArchivedTeamsStore');

/**
 * Which teams the user has put away. Archiving only hides a team from the main list; the team,
 * its files and its history are untouched, and un-archiving brings it straight back.
 */
export class ArchivedTeamsStore {
  private readonly names = new Set<string>();
  private file: string | null = null;

  persistTo(file: string): void {
    this.file = file;
    this.names.clear();
    try {
      const stored = JSON.parse(readFileSync(file, 'utf8')) as unknown;
      if (Array.isArray(stored)) {
        for (const name of stored) if (typeof name === 'string' && name) this.names.add(name);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        logger.warn(`Could not read archived teams: ${String(error)}`);
      }
    }
  }

  list(): string[] {
    return [...this.names].sort();
  }

  /** False when the change could not be saved, so the list never shows what was not kept. */
  set(teamName: string, archived: boolean): boolean {
    if (!this.file) return false;
    const had = this.names.has(teamName);
    if (archived) this.names.add(teamName);
    else this.names.delete(teamName);
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      const temporary = `${this.file}.tmp`;
      writeFileSync(temporary, JSON.stringify(this.list(), null, 2), { mode: 0o600 });
      renameSync(temporary, this.file);
      return true;
    } catch (error) {
      logger.warn(`Could not save archived teams: ${String(error)}`);
      if (had) this.names.add(teamName);
      else this.names.delete(teamName);
      return false;
    }
  }
}
