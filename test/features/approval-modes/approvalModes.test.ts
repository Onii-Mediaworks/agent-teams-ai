import { approvalModeOf, needsConfirmation, settingsForMode } from '@features/approval-modes/core';
import { describe, expect, it } from 'vitest';

describe('approval modes', () => {
  it.each(['ask', 'safe', 'all'] as const)('round-trips %s', (mode) => {
    expect(approvalModeOf(settingsForMode(mode))).toBe(mode);
  });
  it('reports mixed switches as custom', () => {
    expect(
      approvalModeOf({ autoAllowAll: false, autoAllowFileEdits: true, autoAllowSafeBash: false })
    ).toBe('custom');
  });
  it('treats the default settings as ask', () => {
    expect(
      approvalModeOf({ autoAllowAll: false, autoAllowFileEdits: false, autoAllowSafeBash: false })
    ).toBe('ask');
  });
  it('only asks before approving everything', () => {
    expect(needsConfirmation('ask', 'all')).toBe(true);
    expect(needsConfirmation('safe', 'all')).toBe(true);
    expect(needsConfirmation('all', 'all')).toBe(false);
    expect(needsConfirmation('all', 'ask')).toBe(false);
    expect(needsConfirmation('ask', 'safe')).toBe(false);
  });
});
