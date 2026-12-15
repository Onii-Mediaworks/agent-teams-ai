import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, expect, it } from 'vitest';

import { ScopedMemoryStore } from '../../../src/features/scoped-memory/main/infrastructure/ScopedMemoryStore';

import type { MemoryScope } from '../../../src/features/scoped-memory/main/infrastructure/ScopedMemoryStore';

const root = mkdtempSync(join(tmpdir(), 'synthetic-memory-'));
const media = { organization: 'onii-fixture', team: 'design', agent: 'ash', mayPublish: false };
const personal = {
  organization: 'personal-fixture',
  team: 'design',
  agent: 'ash',
  mayPublish: false,
};
afterEach(() => rmSync(root, { recursive: true, force: true }));

it('reopens typed records and checks identity before every operation', () => {
  const store = new ScopedMemoryStore(root);
  const scratch: MemoryScope = {
    visibility: 'scratch',
    organization: media.organization,
    team: media.team,
    agent: media.agent,
  };
  const id = store.append(media, scratch, 'handoff', 'review fixture', 'synthetic task 1');
  const reopened = new ScopedMemoryStore(root);
  expect(reopened.read(media, scratch, id)).toMatchObject({
    kind: 'handoff',
    author_agent: 'ash',
    visibility: 'scratch',
  });
  for (const other of [personal, { ...media, team: 'audit' }, { ...media, agent: 'ivy' }]) {
    expect(() => reopened.read(other, scratch, id)).toThrow('Access denied');
    expect(() => reopened.search(other, scratch, 'fixture')).toThrow('Access denied');
    expect(() => reopened.append(other, scratch, 'note', 'text', 'fixture')).toThrow(
      'Access denied'
    );
  }
  const global = { visibility: 'global' } as const;
  expect(reopened.search(media, global, 'fixture')).toEqual([]);
  expect(() => reopened.append(media, global, 'note', 'fixture', 'test')).toThrow('Access denied');
  const approved = reopened.append(
    { ...media, mayPublish: true },
    global,
    'decision',
    'approved fixture',
    'fixture approval'
  );
  expect(reopened.read(personal, global, approved)).toMatchObject({
    author_org: media.organization,
  });
});

it('shares team and organization records only inside their explicit scope', () => {
  const store = new ScopedMemoryStore(root);
  const team: MemoryScope = {
    visibility: 'team',
    organization: media.organization,
    team: media.team,
  };
  const organization: MemoryScope = {
    visibility: 'organization',
    organization: media.organization,
  };
  const peer = { ...media, agent: 'ivy' };
  const neighbor = { ...peer, team: 'audit' };
  for (const scope of [team, organization]) {
    const id = store.append(media, scope, 'decision', 'fixture decision', 'synthetic chat');
    expect(store.search(peer, scope, 'decision')).toHaveLength(1);
    expect(store.read(peer, scope, id)).toMatchObject({ provenance: 'synthetic chat' });
    expect(() => store.read(personal, scope, id)).toThrow('Access denied');
    expect(() => store.search(personal, scope, '')).toThrow('Access denied');
    expect(() => store.append(personal, scope, 'note', 'text', 'fixture')).toThrow('Access denied');
    if (scope.visibility === 'team') {
      expect(() => store.read(neighbor, scope, id)).toThrow('Access denied');
      expect(store.search(media, organization, '')).toEqual([]);
    } else {
      expect(store.read(neighbor, scope, id)).toBeDefined();
    }
  }
});

it('rebuilds a scope-local synthetic index and rechecks indexed hits in canonical storage', () => {
  const store = new ScopedMemoryStore(root);
  const own = { visibility: 'team', organization: media.organization, team: media.team } as const;
  const other = { ...own, organization: personal.organization };
  const id = store.append(media, own, 'note', 'synthetic vehicle', 'fixture');
  const foreign = store.append(personal, other, 'note', 'private fixture', 'fixture');
  const byScope = new Map<string, readonly string[]>();
  const index = {
    replace(key: string, records: readonly { id: string; body: string }[]) {
      byScope.set(
        key,
        records.filter((record) => record.body.includes('vehicle')).map((record) => record.id)
      );
    },
    rank(key: string, query: string) {
      return query === 'car' ? [...(byScope.get(key) ?? []), foreign] : [];
    },
  };
  store.rebuildIndex(media, own, index);
  expect(store.searchIndex(media, own, 'car', index).map((record) => record.id)).toEqual([id]);
  expect(() => store.searchIndex(personal, own, 'car', index)).toThrow('Access denied');
  expect(() => store.rebuildIndex(personal, own, index)).toThrow('Access denied');
});
