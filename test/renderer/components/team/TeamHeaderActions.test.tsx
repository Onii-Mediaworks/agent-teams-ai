import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

import { TeamHeaderMenu, TeamViewButtons } from '@renderer/components/team/TeamHeaderActions';
import { TooltipProvider } from '@renderer/components/ui/tooltip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@features/localization/renderer', () => ({
  useAppTranslation: () => ({ t: (key: string) => key }),
}));

// The header's controls look the desktop api up after mount; there is none here.
vi.mock('@renderer/api', () => ({ api: {} }));

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;

async function render(node: React.ReactNode): Promise<void> {
  await act(async () => root.render(<TooltipProvider>{node}</TooltipProvider>));
}

async function openMenu(): Promise<HTMLElement[]> {
  const trigger = host.querySelector<HTMLButtonElement>('[data-testid="team-header-menu"]')!;
  await act(async () => {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await Promise.resolve();
  });
  return [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}

describe('team header actions', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('shows a text label on each view button', async () => {
    await render(<TeamViewButtons onOpenEditor={vi.fn()} onOpenUsage={vi.fn()} />);
    expect([...host.querySelectorAll('button')].map((button) => button.textContent)).toEqual([
      'detail.actions.editCode',
      'detail.actions.usage',
    ]);
  });

  it('keeps edit and delete behind the More menu', async () => {
    const onDelete = vi.fn();
    await render(<TeamHeaderMenu teamName="demo" onEdit={vi.fn()} onDelete={onDelete} />);
    expect(document.body.querySelector('[role="menuitem"]')).toBeNull();

    const items = await openMenu();
    expect(items.map((item) => item.textContent)).toEqual([
      'detail.tooltips.editTeam',
      'list.actions.copyTeam',
      'archive.archive',
      'list.moveToTrash.title',
    ]);
    await act(async () => items[3].click());
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('says why editing is unavailable', async () => {
    await render(
      <TeamHeaderMenu
        teamName="demo"
        onEdit={vi.fn()}
        editUnavailableReason="Stop the team first"
        onDelete={vi.fn()}
      />
    );
    const items = await openMenu();
    expect(items[0].getAttribute('aria-disabled')).toBe('true');
    expect(document.body.textContent).toContain('Stop the team first');
  });
});
