// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { DEFAULT_WEB_UI_SETTINGS } from '../../../src/features/web-remote/core/domain/authSettings';
import {
  draftFrom,
  nobodyCanSignIn,
  parseRoleLines,
  updateFrom,
} from '../../../src/features/web-remote/renderer/signInDraft';

describe('sign-in form', () => {
  it('reads who gets which role', () => {
    expect(parseRoleLines('ann = owner\ngroup:cn=staff = member\nnonsense')).toEqual({
      users: { ann: 'owner' },
      groups: { 'cn=staff': 'member' },
    });
  });

  it('makes the first local account an owner', () => {
    const draft = draftFrom(DEFAULT_WEB_UI_SETTINGS);
    const update = updateFrom(
      {
        ...draft,
        method: 'local',
        fields: { ...draft.fields, localName: 'ann', localPassword: 'synthetic-test-password' },
      },
      DEFAULT_WEB_UI_SETTINGS
    );
    expect(update.settings.assignments.users).toEqual({ ann: 'owner' });
    expect(update.settings.enabled).toBe(true);
    expect(nobodyCanSignIn(update)).toBe(false);
  });

  it('notices when nobody could sign in', () => {
    expect(
      nobodyCanSignIn(updateFrom(draftFrom(DEFAULT_WEB_UI_SETTINGS), DEFAULT_WEB_UI_SETTINGS))
    ).toBe(true);
  });
});
