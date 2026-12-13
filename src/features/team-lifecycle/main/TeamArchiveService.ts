import type { SetArchivedResult } from '../contracts';

export interface TeamArchivePorts {
  list(): string[];
  save(teamName: string, archived: boolean): boolean;
  isTeamAlive(teamName: string): boolean;
  teamExists(teamName: string): Promise<boolean>;
}

export class TeamArchiveService {
  constructor(private readonly ports: TeamArchivePorts) {}

  list(): string[] {
    return this.ports.list();
  }

  async setArchived(teamName: string, archived: boolean): Promise<SetArchivedResult> {
    // A running team stays visible so it cannot be forgotten while it works.
    if (archived && this.ports.isTeamAlive(teamName)) {
      return { ok: false, error: 'Stop the team before archiving it.' };
    }
    if (archived && !(await this.ports.teamExists(teamName))) {
      return { ok: false, error: 'That team was not found.' };
    }
    return this.ports.save(teamName, archived)
      ? { ok: true }
      : { ok: false, error: 'The change could not be saved.' };
  }
}
