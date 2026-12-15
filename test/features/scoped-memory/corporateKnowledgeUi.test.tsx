import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { createOrganizationsBridge } from '../../../src/features/organizations/preload';
import { MemoryWorkspace } from '../../../src/features/organizations/renderer/ui/MemoryWorkspace';
import { registerDesktopMemoryChat } from '../../../src/features/scoped-memory/main/desktopIpc';

import type { OrganizationsFeatureFacade } from '../../../src/features/organizations/main';
import type { IpcMain, IpcMainInvokeEvent, IpcRenderer, WebContents } from 'electron';

const paths = vi.hoisted(() => ({ root: '' }));
vi.mock('@main/utils/pathDecoder', () => ({ getAppDataPath: () => paths.root }));
it('opens the workspace and reads a live ACL-filtered source through the preload and host handlers', async () => {
  paths.root = mkdtempSync(join(tmpdir(), 'live-knowledge-ui-'));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const handlers = new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>();
  const ipc = {
    handle: (
      channel: string,
      handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown
    ) => handlers.set(channel, handler),
  } as unknown as IpcMain;
  const url = 'https://desktop.example.invalid/';
  const frame = { url };
  const contents = { mainFrame: frame } as unknown as WebContents;
  const event = { sender: contents, senderFrame: frame } as IpcMainInvokeEvent;
  const orgs = {
    configuredOrganizationForTeam: async (team: string) => (team === 'design' ? 'media' : null),
  } as OrganizationsFeatureFacade;
  const origin = 'https://kb.example.invalid';
  const entry = { id: 'manual', title: 'Synthetic manual', url: origin + '/manual' };
  let canRead = true;
  const results = vi.fn(async () => (canRead ? [entry] : []));
  const read = vi.fn(async () => (canRead ? { ...entry, text: 'Live fixture body' } : null));
  registerDesktopMemoryChat(
    ipc,
    orgs,
    { getTeamData: vi.fn(), createTask: vi.fn() },
    { contents: () => contents, rendererUrl: () => url, local: () => true },
    {
      canonicalOrigin: origin,
      authorizedSession: async (scope) =>
        scope.organization === 'media' && scope.team === 'design'
          ? { searchVisible: results, readVisible: read }
          : null,
    }
  );
  const renderer = {
    invoke: async (channel: string, ...args: unknown[]) => handlers.get(channel)!(event, ...args),
  } as IpcRenderer;
  const bridge = createOrganizationsBridge(renderer);
  vi.stubGlobal('electronAPI', { organizations: bridge });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const click = async (label: string) => {
    await act(async () => {
      const button = Array.from(document.querySelectorAll('button')).find(
        (b) => b.textContent === label
      );
      expect(button).toBeDefined();
      button!.click();
    });
  };
  try {
    await act(async () => root.render(<MemoryWorkspace team="design" />));
    await click('Open memory workspace');
    const input = document.querySelector('input[aria-label="Search memory"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        'manual'
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('Search corporate knowledge');
    expect(results).toHaveBeenCalledWith('manual');
    expect(document.querySelector('a')?.href).toBe(entry.url);
    await click('Read source');
    expect(document.querySelector('article')?.textContent).toContain('Live fixture body');
    canRead = false;
    await click('Search corporate knowledge');
    expect(document.querySelector('article')).toBeNull();
    expect(document.querySelector('a')).toBeNull();
    await expect(
      bridge.knowledgeLookup!('design', { scope: 'team', action: 'read', id: 'manual' })
    ).rejects.toThrow('revoked');
    await expect(
      bridge.knowledgeLookup!('other', { scope: 'team', action: 'search', query: 'manual' })
    ).rejects.toThrow();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    rmSync(paths.root, { recursive: true, force: true });
  }
});
