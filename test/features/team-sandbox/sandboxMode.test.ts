// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  modeChangeProblem,
  modeForTeam,
} from '../../../src/features/team-sandbox/core/domain/sandboxMode';

describe('a team sandbox mode', () => {
  it('is the one set for the team, or none', () => {
    const settings = { teams: { alpha: 'idle' } };
    expect(modeForTeam(settings, 'alpha')).toBe('idle');
    expect(modeForTeam(settings, 'beta')).toBeNull();
    expect(modeForTeam(settings, 'toString')).toBeNull();
    expect(modeForTeam({}, 'alpha')).toBeNull();
  });

  it.each([[{ teams: { alpha: 'off' } }], [{ team: {} }], [{ teams: [] }], ['idle']])(
    'is refused when the file says %j',
    (settings) => {
      expect(() => modeForTeam(settings, 'alpha')).toThrow();
    }
  );

  it.each([
    ['idle', 'active'],
    ['active', 'idle'],
  ] as const)('can go from %s to %s while the team runs', (from, to) => {
    expect(modeChangeProblem(from, to, true)).toBeNull();
  });

  it.each([
    ['disabled', 'idle'],
    ['disabled', 'active'],
    ['idle', 'disabled'],
    ['active', 'disabled'],
  ] as const)('cannot go from %s to %s while the team runs', (from, to) => {
    expect(modeChangeProblem(from, to, true)).not.toBeNull();
    expect(modeChangeProblem(from, to, false)).toBeNull();
  });
});
