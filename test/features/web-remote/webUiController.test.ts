// @vitest-environment node
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_WEB_UI_SETTINGS } from '../../../src/features/web-remote/core/domain/authSettings';
import { createWebUiController } from '../../../src/features/web-remote/main/composition/webUiController';

let dir: string;
const close = vi.fn(async () => undefined);
const start = vi.fn(async () => ({ address: 'http://127.0.0.1:3470', close }));
const make = () =>
  createWebUiController({
    settingsFile: () => join(dir, 'settings.json'),
    environment: null,
    start,
    log: () => undefined,
  });

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'web-ui-'));
  vi.clearAllMocks();
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const enabled = {
  ...DEFAULT_WEB_UI_SETTINGS,
  enabled: true,
  localUsers: { ann: '' },
  assignments: { users: { ann: 'owner' }, groups: {}, fallback: null },
};
const password = 'synthetic-test-password';

describe('web UI settings', () => {
  it('stays off until turned on', async () => {
    await make().apply();
    expect(start).not.toHaveBeenCalled();
  });

  it('stores only a hash, never returns it, and starts the server', async () => {
    const view = await make().save({ settings: enabled, newPasswords: { ann: password } });
    expect(view.address).toBe('http://127.0.0.1:3470');
    expect(view.settings.localUsers).toEqual({ ann: '' });
    const stored = await readFile(join(dir, 'settings.json'), 'utf8');
    expect(stored).toContain('scrypt$');
    expect(stored).not.toContain(password);
  });

  it('will not turn on without a way to sign in', async () => {
    await expect(
      make().save({ settings: { ...enabled, localUsers: {} }, newPasswords: {} })
    ).rejects.toThrow('sign in');
    expect(start).not.toHaveBeenCalled();
  });

  it('stops the server when turned off, keeping the password', async () => {
    const controller = make();
    await controller.save({ settings: enabled, newPasswords: { ann: password } });
    const view = await controller.save({
      settings: { ...enabled, enabled: false },
      newPasswords: {},
    });
    expect(close).toHaveBeenCalled();
    expect(view.address).toBeNull();
  });
});

it('persists paid activation without restarting and keeps stale sign-in edits from resetting it', async () => {
  const controller = make();
  const initial = await controller.save({ settings: enabled, newPasswords: { ann: password } });
  expect(controller.paidActivation()).toBe(false);
  await controller.setPaidActivation(true);
  expect(controller.paidActivation()).toBe(true);
  expect(close).not.toHaveBeenCalled();
  expect((await controller.view()).settings.allowAutomatedPaidActivation).toBe(true);
  await controller.save({ settings: initial.settings, newPasswords: {} });
  const reopened = make();
  await reopened.apply();
  expect(reopened.paidActivation()).toBe(true);
  await reopened.setPaidActivation(false);
  expect((await controller.view()).settings.allowAutomatedPaidActivation).toBe(false);
});
