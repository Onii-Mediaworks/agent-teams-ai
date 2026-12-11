import { useCallback, useState } from 'react';

import type { KanbanViewMode } from './KanbanViewModeSwitch';

const STORAGE_KEY = 'team:kanbanViewMode';
const MODES: readonly KanbanViewMode[] = ['columns', 'grid', 'table'];

function read(): KanbanViewMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return MODES.find((mode) => mode === saved) ?? 'columns';
  } catch {
    return 'columns';
  }
}

/** The board's layout: one row unless the person chose otherwise, and remembered. */
export function useKanbanViewMode(): [KanbanViewMode, (next: KanbanViewMode) => void] {
  const [viewMode, setViewMode] = useState(read);
  const choose = useCallback((next: KanbanViewMode) => {
    setViewMode(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage is unavailable; the choice lasts until the board closes.
    }
  }, []);
  return [viewMode, choose];
}
