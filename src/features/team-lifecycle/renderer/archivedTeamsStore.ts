import { useEffect, useSyncExternalStore } from 'react';

import { api } from '@renderer/api';

interface State {
  archived: ReadonlySet<string>;
  showArchived: boolean;
}

let state: State = { archived: new Set(), showArchived: false };
let loaded = false;
const listeners = new Set<() => void>();

function publish(next: State): void {
  state = next;
  for (const listener of listeners) listener();
}

async function load(): Promise<void> {
  if (loaded || typeof api.getArchivedTeams !== 'function') return;
  loaded = true;
  try {
    publish({ ...state, archived: new Set(await api.getArchivedTeams()) });
  } catch {
    loaded = false;
  }
}

export function useArchivedTeams(): State {
  useEffect(() => {
    void load();
  }, []);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}

export function setShowArchived(show: boolean): void {
  publish({ ...state, showArchived: show });
}

export async function setTeamArchived(teamName: string, archived: boolean): Promise<string | null> {
  if (!api.setTeamArchived) return 'Archiving is not available here.';
  const result = await api.setTeamArchived(teamName, archived);
  if (!result.ok) return result.error;
  const next = new Set(state.archived);
  if (archived) next.add(teamName);
  else next.delete(teamName);
  publish({ ...state, archived: next });
  return null;
}

/** Hides archived teams unless the user asked to see them. */
export function withoutArchived<T extends { teamName: string }>(
  teams: readonly T[],
  current: State
): T[] {
  return current.showArchived ? [...teams] : teams.filter((t) => !current.archived.has(t.teamName));
}
