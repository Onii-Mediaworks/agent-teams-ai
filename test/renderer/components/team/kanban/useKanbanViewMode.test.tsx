import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

import { useKanbanViewMode } from '@renderer/components/team/kanban/useKanbanViewMode';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let current: ReturnType<typeof useKanbanViewMode>;
const Probe = (): null => {
  current = useKanbanViewMode();
  return null;
};

async function mount(): Promise<() => Promise<void>> {
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Probe />));
  return async () => act(async () => root.unmount());
}

describe('board layout', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    window.localStorage.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('starts as one row of columns', async () => {
    const unmount = await mount();
    expect(current[0]).toBe('columns');
    await unmount();
  });

  it('remembers the layout the person picks', async () => {
    const first = await mount();
    await act(async () => current[1]('grid'));
    await first();
    const second = await mount();
    expect(current[0]).toBe('grid');
    await second();
  });
});
