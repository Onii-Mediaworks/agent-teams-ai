// @vitest-environment node
import { foldersForTeam } from '@features/team-sandbox/core/domain/folderSettings';
import { describe, expect, it } from 'vitest';

const settings = {
  allTeams: { read: ['~/reference'] },
  teams: {
    alpha: { write: ['/srv/shared'] },
    beta: { write: ['/srv/beta-only'] },
  },
};

describe('per-team folder settings', () => {
  it('gives a team the common folders and its own, no one else’s', () => {
    expect(foldersForTeam(settings, 'alpha', '/home/u')).toEqual({
      read: ['/home/u/reference'],
      write: ['/srv/shared'],
    });
    expect(foldersForTeam(settings, 'gamma', '/home/u').write).toEqual([]);
  });

  it.each([
    ['a relative path', { allTeams: { read: ['reference'] } }],
    ['a misspelled key', { allTeams: { reed: [] } }],
    ['a misspelled section', { allteams: {} }],
    ['a folder that is not a list', { teams: { beta: { write: '/srv' } } }],
    ['something else entirely', []],
  ])('rejects %s', (_name, bad) => {
    expect(() => foldersForTeam(bad, 'alpha', '/home/u')).toThrow();
  });

  it('does not treat built-in object keys as teams', () => {
    expect(foldersForTeam({ teams: {} }, 'constructor', '/home/u')).toEqual({
      read: [],
      write: [],
    });
  });
});
