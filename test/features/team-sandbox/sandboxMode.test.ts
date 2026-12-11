// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  blockedModes,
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

  const running = (
    mode: 'disabled' | 'idle' | 'active',
    launched: 'disabled' | 'fixed' | 'switchable'
  ) => blockedModes({ mode, running: true, launched, networkLimited: false });

  it('moves between idle and active while the team runs, but cannot be removed', () => {
    expect(running('idle', 'switchable')).toEqual({ disabled: 'running-with' });
    expect(running('active', 'switchable')).toEqual({ disabled: 'running-with' });
  });

  it('cannot be added to a team that is running without one', () => {
    expect(running('disabled', 'disabled')).toEqual({
      idle: 'running-without',
      active: 'running-without',
    });
  });

  it('needs a restart when the running sandbox cannot be switched, or is unknown', () => {
    expect(running('active', 'fixed')).toEqual({
      disabled: 'restart-needed',
      idle: 'restart-needed',
    });
    expect(blockedModes({ mode: 'active', running: true, networkLimited: false })).toEqual({
      disabled: 'restart-needed',
      idle: 'restart-needed',
    });
  });

  it('is free to change while the team is stopped, except to idle under a network limit', () => {
    expect(blockedModes({ mode: 'active', running: false, networkLimited: false })).toEqual({});
    expect(blockedModes({ mode: 'active', running: false, networkLimited: true })).toEqual({
      idle: 'network-limit',
    });
  });
});
