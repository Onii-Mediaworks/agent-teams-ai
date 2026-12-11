import path from 'node:path';

/**
 * Folders the operator opens to teams, beyond what every team gets:
 *
 *   {
 *     "allTeams": { "read": ["~/reference"] },
 *     "teams": { "backend": { "write": ["~/work/shared-library"] } }
 *   }
 */
export interface FolderGrants {
  read: string[];
  write: string[];
}

/** What `teamName` gets. Throws on anything it does not understand. */
export function foldersForTeam(settings: unknown, teamName: string, homeDir: string): FolderGrants {
  const root = record(settings, 'the file', ['allTeams', 'teams']);
  const teams = record(root.teams ?? {}, '"teams"');
  const entries = [
    grants(root.allTeams, '"allTeams"', homeDir),
    // Every team is checked, so a typo shows up at the next launch of any team.
    ...Object.entries(teams).map(([name, value]) => {
      const parsed = grants(value, `team "${name}"`, homeDir);
      return name === teamName ? parsed : { read: [], write: [] };
    }),
  ];
  return {
    read: entries.flatMap((entry) => entry.read),
    write: entries.flatMap((entry) => entry.write),
  };
}

function grants(value: unknown, where: string, homeDir: string): FolderGrants {
  const entry = record(value ?? {}, where, ['read', 'write']);
  const list = (key: 'read' | 'write'): string[] => {
    const folders = entry[key] ?? [];
    if (!Array.isArray(folders)) throw new Error(`"${key}" in ${where} must be a list of folders`);
    return folders.map((folder: unknown) => {
      if (typeof folder === 'string') {
        const full = folder.startsWith('~/') ? path.join(homeDir, folder.slice(2)) : folder;
        if (path.isAbsolute(full)) return path.normalize(full);
      }
      throw new Error(
        `${JSON.stringify(folder)} in ${where} is not a full path (start with / or ~/)`
      );
    });
  };
  return { read: list('read'), write: list('write') };
}

function record(value: unknown, where: string, keys?: string[]): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${where} must be an object`);
  }
  const stray = keys && Object.keys(value).find((key) => !keys.includes(key));
  if (stray) throw new Error(`"${stray}" in ${where} is not a setting`);
  return value as Record<string, unknown>;
}
