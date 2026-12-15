import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

import {
  type CorporateKnowledgeConnector,
  lookupKnowledge,
} from '../../../src/features/scoped-memory/main/corporateKnowledge';
import { ScopedMemoryStore } from '../../../src/features/scoped-memory/main/infrastructure/ScopedMemoryStore';

it('opens pre-workspace records, preserves original provenance, and fences stale and cross-scope edits', () => {
  const root = mkdtempSync(join(tmpdir(), 'memory-workspace-'));
  try {
    const actor = {
      organization: 'fixture-media',
      team: 'fixture-a',
      agent: 'desktop operator',
      mayPublish: false,
    };
    const scope = {
      visibility: 'team',
      organization: actor.organization,
      team: actor.team,
    } as const;
    const store = new ScopedMemoryStore(root);
    const id = store.append(actor, scope, 'decision', 'original fixture', 'original chat');
    const save = {
      scope: 'team',
      action: 'save',
      id,
      version: 1,
      body: 'revised fixture',
    } as const;
    expect(store.workspace(actor, scope, save)[0]).toMatchObject({
      version: 2,
      body: save.body,
      provenance: 'original chat',
    });
    expect(() => store.workspace(actor, scope, save)).toThrow('changed');
    expect(() => store.workspace({ ...actor, organization: 'personal' }, scope, save)).toThrow(
      'denied'
    );
    const reopened = new ScopedMemoryStore(root);
    expect(
      reopened
        .workspace(actor, scope, { scope: 'team', action: 'history', id })
        .map((row) => row.body)
    ).toEqual(['revised fixture', 'original fixture']);
    expect(
      reopened.workspace(actor, scope, {
        scope: 'team',
        action: 'search',
        kind: 'note',
        query: 'fixture',
      })
    ).toEqual([]);
    expect(
      reopened.workspace(actor, scope, {
        scope: 'team',
        action: 'search',
        kind: 'decision',
        query: 'revised',
      })
    ).toHaveLength(1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('looks up live citations under source ACLs and reflects edits, revocation and removal', async () => {
  const origin = 'https://kb.example.invalid';
  const citation = { id: 'handbook', title: 'Fixture handbook', url: origin + '/handbook' };
  let content: string | null = 'v1';
  let granted = true;
  const searchVisible = vi.fn(async () => (granted && content ? [citation] : []));
  const provider: CorporateKnowledgeConnector = {
    canonicalOrigin: origin,
    authorizedSession: async (scope) =>
      scope.organization === 'media' && (!scope.team || scope.team === 'design')
        ? {
            searchVisible,
            readVisible: async (id) =>
              granted && id === citation.id && content ? { ...citation, text: content } : null,
          }
        : null,
  };
  const search = { scope: 'team', action: 'search', query: 'handbook' } as const;
  const read = { scope: 'team', action: 'read', id: 'handbook' } as const;
  expect(await lookupKnowledge(undefined, 'media', 'design', search)).toEqual({ connected: false });
  await expect(lookupKnowledge(provider, 'personal', 'design', search)).rejects.toThrow();
  await expect(lookupKnowledge(provider, 'media', 'other', search)).rejects.toThrow();
  expect(searchVisible).not.toHaveBeenCalled();
  expect(await lookupKnowledge(provider, 'media', 'design', search)).toMatchObject({
    citations: [citation],
  });
  content = 'v2';
  expect(await lookupKnowledge(provider, 'media', 'design', read)).toMatchObject({
    document: { ...citation, text: 'v2' },
  });
  granted = false;
  await expect(lookupKnowledge(provider, 'media', 'design', read)).rejects.toThrow('revoked');
  expect(await lookupKnowledge(provider, 'media', 'design', search)).toMatchObject({
    citations: [],
  });
  granted = true;
  content = null;
  await expect(lookupKnowledge(provider, 'media', 'design', read)).rejects.toThrow('unavailable');
});
