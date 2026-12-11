// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SavedApprovalSettings } from '@main/services/team/approvals/SavedApprovalSettings';
import { DEFAULT_TOOL_APPROVAL_SETTINGS } from '@shared/types/team';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'approval-settings-'));
  file = join(dir, 'approvals', 'settings.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('saved approval settings', () => {
  const chosen = { ...DEFAULT_TOOL_APPROVAL_SETTINGS, autoAllowFileEdits: true };

  it('survives a restart', () => {
    const before = new SavedApprovalSettings();
    before.persistTo(file);
    before.set('alpha', chosen);

    const after = new SavedApprovalSettings();
    after.persistTo(file);
    expect(after.get('alpha')).toEqual(chosen);
    expect(after.get('beta')).toBeUndefined();
  });

  it('keeps nothing until told where to save', () => {
    const settings = new SavedApprovalSettings();
    settings.set('alpha', chosen);
    expect(settings.get('alpha')).toBeUndefined();
  });

  it('ignores entries it cannot trust', () => {
    const settings = new SavedApprovalSettings();
    settings.persistTo(join(dir, 'broken.json'));
    writeFileSync(join(dir, 'broken.json'), '{"alpha":{"autoAllowAll":"yes"}}');
    settings.persistTo(join(dir, 'broken.json'));
    expect(settings.get('alpha')).toBeUndefined();
  });
});
