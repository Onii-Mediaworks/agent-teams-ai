import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ArchivedTeamsStore } from '@features/team-lifecycle/main/ArchivedTeamsStore';
import { TeamArchiveService } from '@features/team-lifecycle/main/TeamArchiveService';
import { afterEach, describe, expect, it } from 'vitest';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function store(): { store: ArchivedTeamsStore; file: string } {
  const dir = mkdtempSync(join(tmpdir(), 'archive-'));
  dirs.push(dir);
  const file = join(dir, 'nested', 'archived.json');
  const s = new ArchivedTeamsStore();
  s.persistTo(file);
  return { store: s, file };
}

describe('ArchivedTeamsStore', () => {
  it('keeps archived teams across a restart', () => {
    const { store: s, file } = store();
    expect(s.set('b', true)).toBe(true);
    expect(s.set('a', true)).toBe(true);
    const again = new ArchivedTeamsStore();
    again.persistTo(file);
    expect(again.list()).toEqual(['a', 'b']);
    expect(s.set('a', false)).toBe(true);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(['b']);
  });
  it('saves nothing until told where', () => {
    expect(new ArchivedTeamsStore().set('a', true)).toBe(false);
  });
});

describe('TeamArchiveService', () => {
  const base = (over = {}) =>
    new TeamArchiveService({
      list: () => [],
      save: () => true,
      isTeamAlive: () => false,
      teamExists: async () => true,
      ...over,
    });
  it('will not archive a running team', async () => {
    expect((await base({ isTeamAlive: () => true }).setArchived('a', true)).ok).toBe(false);
  });
  it('will not archive an unknown team', async () => {
    expect((await base({ teamExists: async () => false }).setArchived('a', true)).ok).toBe(false);
  });
  it('can always unarchive, even a team that is gone', async () => {
    const service = base({ isTeamAlive: () => true, teamExists: async () => false });
    expect((await service.setArchived('a', false)).ok).toBe(true);
  });
  it('reports a failed save', async () => {
    expect((await base({ save: () => false }).setArchived('a', true)).ok).toBe(false);
  });
});
