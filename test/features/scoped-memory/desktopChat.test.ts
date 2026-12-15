import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

import { createDesktopChat } from '../../../src/features/scoped-memory/main/desktopChat';

it('uses saved organization membership and routes task commands to the existing owner', async () => {
  const root = mkdtempSync(join(tmpdir(), 'desktop-memory-'));
  const services = {
    organizationFor: async (team: string) =>
      new Map([
        ['design', 'onii'],
        ['infra', 'onii'],
        ['home', 'personal'],
      ]).get(team) ?? null,
    tasks: vi.fn(async () => [
      { id: 'existing', subject: 'Fixture task', owner: 'alice', status: 'pending' },
    ]),
    createTask: vi.fn(async () => ({ id: 'created' })),
  };
  try {
    const chat = createDesktopChat(root, services);
    expect(await chat('design', '/tasks')).toContain('existing · pending · alice · Fixture task');
    expect(await chat('design', '/task Review fixture')).toContain('created');
    expect(services.createTask).toHaveBeenCalledWith('design', 'Review fixture');
    await chat('design', '/save organization evidence synthetic report');
    const reopened = createDesktopChat(root, services);
    expect(await reopened('infra', '/find organization synthetic')).toContain('synthetic report');
    expect(await reopened('home', '/find organization synthetic')).toBe('No matching records.');
    expect(await reopened('design', '/find team synthetic')).toBe('No matching records.');
    expect(await reopened('home', '/find global synthetic')).toBe('No matching records.');
    await expect(chat('design', '/save global note denied')).rejects.toThrow();
    await chat('design', '/publish global decision synthetic public record');
    expect(await reopened('home', '/find global synthetic')).toContain('synthetic public record');
    await expect(chat('unassigned', '/task Denied')).rejects.toThrow('Assign');
    await expect(chat('design', '/find scratch alice')).rejects.toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
