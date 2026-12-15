import type { WorkspaceRecord, WorkspaceRequest } from '../../contracts';
import type { MemoryActor } from './ScopedMemoryStore';
import type { DatabaseSync } from 'node:sqlite';

const view = `SELECT m.id, m.kind, m.body, m.provenance, coalesce(v.version,1) version,
 coalesce(v.updated,m.created_at) updated,coalesce(v.editor,m.author_agent) author
 FROM memory m LEFT JOIN memory_version v ON v.id=m.id`;
function records(db: DatabaseSync, sql: string, ...params: (string | number)[]): WorkspaceRecord[] {
  return db
    .prepare(sql)
    .all(...params)
    .map((row) => ({
      id: String(row.id),
      kind: String(row.kind),
      body: String(row.body),
      provenance: String(row.provenance),
      version: Number(row.version),
      updated: String(row.updated),
      author: String(row.author),
    }));
}
export function workspaceRecords(
  db: DatabaseSync,
  actor: MemoryActor,
  req: Exclude<WorkspaceRequest, { action: 'share' }>
): WorkspaceRecord[] {
  db.exec(`CREATE TABLE IF NOT EXISTS memory_version(id TEXT PRIMARY KEY,version INTEGER NOT NULL,updated TEXT NOT NULL,editor TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS memory_history(id TEXT NOT NULL,version INTEGER NOT NULL,body TEXT NOT NULL,updated TEXT NOT NULL,editor TEXT NOT NULL,PRIMARY KEY(id,version));`);
  if (req.action === 'search') {
    if (typeof req.query !== 'string' || req.query.length > 4000 || typeof req.kind !== 'string')
      throw new Error('Invalid memory search.');
    return records(
      db,
      view +
        ` WHERE instr(lower(m.body || ' ' || m.provenance),lower(?))>0
      AND (?='' OR m.kind=?) ORDER BY updated DESC,m.id LIMIT 100`,
      req.query,
      req.kind,
      req.kind
    );
  }
  db.exec(req.action === 'history' ? 'BEGIN' : 'BEGIN IMMEDIATE');
  try {
    const current = records(db, view + ' WHERE m.id=?', req.id)[0];
    if (!current) throw new Error('Record unavailable.');
    if (req.action === 'history') {
      const previous = records(
        db,
        `SELECT m.id,m.kind,h.body,m.provenance,h.version,h.updated,h.editor author FROM memory_history h JOIN memory m ON m.id=h.id WHERE h.id=? ORDER BY h.version DESC`,
        current.id
      );
      db.exec('COMMIT');
      return [current, ...previous];
    }
    if (
      req.action !== 'save' ||
      typeof req.body !== 'string' ||
      !req.body.trim() ||
      req.body.length > 32000
    )
      throw new Error('Enter between 1 and 32000 characters.');
    if (req.version !== current.version)
      throw new Error('Record changed. Reopen the latest version before saving.');
    const now = new Date().toISOString();
    db.prepare('INSERT INTO memory_history VALUES(?,?,?,?,?)').run(
      current.id,
      current.version,
      current.body,
      current.updated,
      current.author
    );
    db.prepare('UPDATE memory SET body=? WHERE id=?').run(req.body, current.id);
    db.prepare('INSERT OR REPLACE INTO memory_version VALUES(?,?,?,?)').run(
      current.id,
      current.version + 1,
      now,
      actor.agent
    );
    const result = records(db, view + ' WHERE m.id=?', current.id);
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
