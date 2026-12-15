import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { workspaceRecords } from './workspaceRecords';

import type { WorkspaceRequest } from '../../contracts';

export interface MemoryActor {
  organization: string;
  team: string;
  agent: string;
  mayPublish: boolean;
}

export type Visibility = 'scratch' | 'team' | 'organization' | 'global';
export type MemoryKind = 'note' | 'decision' | 'evidence' | 'handoff';

export interface MemoryScope {
  visibility: Visibility;
  organization?: string;
  team?: string;
  agent?: string;
}

function authorize(actor: MemoryActor, scope: MemoryScope, write: boolean): string {
  const { organization, team, agent } = actor;
  if (![organization, team, agent].every((id) => typeof id === 'string' && id.trim())) {
    throw new Error('Missing authenticated identity');
  }
  const identities = {
    scratch: [organization, team, agent],
    team: [organization, team],
    organization: [organization],
    global: [],
  };
  if (!Object.hasOwn(identities, scope.visibility)) throw new Error('Unknown visibility');
  const ids = identities[scope.visibility];
  if (
    [scope.organization, scope.team, scope.agent].some((id, i) => id !== ids[i]) ||
    (write && scope.visibility === 'global' && actor.mayPublish !== true)
  )
    throw new Error('Access denied');
  return createHash('sha256')
    .update(JSON.stringify([scope.visibility, ...ids]))
    .digest('hex');
}

export interface ScopeSemanticIndex {
  replace(scopeKey: string, records: readonly { id: string; body: string }[]): void;
  rank(scopeKey: string, query: string): readonly string[];
}

/** Construct only inside the host, using identity resolved by the host. */
export class ScopedMemoryStore {
  constructor(private readonly root: string) {}

  private access<T>(
    actor: MemoryActor,
    scope: MemoryScope,
    write: boolean,
    run: (db: DatabaseSync) => T
  ): T {
    const key = authorize(actor, scope, write);
    mkdirSync(this.root, { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(join(this.root, key + '.sqlite'));
    try {
      db.exec(`CREATE TABLE IF NOT EXISTS memory (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, body TEXT NOT NULL, provenance TEXT NOT NULL,
        created_at TEXT NOT NULL, author_org TEXT NOT NULL, author_team TEXT NOT NULL,
        author_agent TEXT NOT NULL, visibility TEXT NOT NULL)`);
      return run(db);
    } finally {
      db.close();
    }
  }

  append(
    actor: MemoryActor,
    scope: MemoryScope,
    kind: MemoryKind,
    body: string,
    provenance: string
  ): string {
    return this.access(actor, scope, true, (db) => {
      if (
        !['note', 'decision', 'evidence', 'handoff'].includes(kind) ||
        !body?.trim() ||
        body.length > 32000 ||
        !provenance?.trim() ||
        provenance.length > 2048
      ) {
        throw new Error('Invalid memory record');
      }
      const id = randomUUID();
      db.prepare('INSERT INTO memory VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        id,
        kind,
        body,
        provenance,
        new Date().toISOString(),
        actor.organization,
        actor.team,
        actor.agent,
        scope.visibility
      );
      return id;
    });
  }

  workspace(actor: MemoryActor, scope: MemoryScope, req: WorkspaceRequest) {
    if (scope.visibility !== req.scope) throw new Error('Scope mismatch.');
    if (req.action === 'share') {
      if (
        (req.target !== 'organization' && req.target !== 'global') ||
        req.target === req.scope ||
        req.scope === 'global'
      )
        throw new Error('Invalid sharing destination.');
      const record = this.access(
        actor,
        scope,
        false,
        (db) => workspaceRecords(db, actor, { scope: req.scope, action: 'history', id: req.id })[0]
      );
      if (record.version !== req.version) throw new Error('Record changed. Reopen before sharing.');
      const destination: MemoryScope =
        req.target === 'global'
          ? { visibility: 'global' }
          : { visibility: 'organization', organization: actor.organization };
      this.append(
        actor,
        destination,
        record.kind as MemoryKind,
        record.body,
        'Explicitly shared from ' +
          req.scope +
          ' record ' +
          record.id +
          ' version ' +
          record.version
      );
      return [record];
    }
    return this.access(actor, scope, req.action === 'save', (db) =>
      workspaceRecords(db, actor, req)
    );
  }

  rebuildIndex(actor: MemoryActor, scope: MemoryScope, index: ScopeSemanticIndex): void {
    const key = authorize(actor, scope, false);
    this.access(actor, scope, false, (db) => {
      const rows = db.prepare('SELECT id, body FROM memory ORDER BY id').all();
      index.replace(
        key,
        rows.map((row) => ({ id: String(row.id), body: String(row.body) }))
      );
    });
  }

  searchIndex(actor: MemoryActor, scope: MemoryScope, query: string, index: ScopeSemanticIndex) {
    const key = authorize(actor, scope, false);
    return this.access(actor, scope, false, (db) => {
      const lookup = db.prepare('SELECT * FROM memory WHERE id = ?');
      return index
        .rank(key, query)
        .slice(0, 100)
        .flatMap((id) => {
          const record = lookup.get(id);
          return record ? [record] : [];
        });
    });
  }

  read(actor: MemoryActor, scope: MemoryScope, id: string) {
    return this.access(actor, scope, false, (db) =>
      db.prepare('SELECT * FROM memory WHERE id = ?').get(id)
    );
  }

  search(actor: MemoryActor, scope: MemoryScope, query: string) {
    return this.access(actor, scope, false, (db) =>
      db
        .prepare(
          'SELECT * FROM memory WHERE instr(lower(body), lower(?)) > 0 ORDER BY created_at DESC, id LIMIT 100'
        )
        .all(query)
    );
  }
}
