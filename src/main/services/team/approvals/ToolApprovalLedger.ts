/**
 * Durable record of tool approval requests and how each one ended.
 *
 * The running runtimes stay the authority on what is pending; this journal
 * follows them so a request never disappears without a trace. It is append-only:
 * each line is a full record, and the last line for a request wins.
 */
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { getAppDataPath } from '@main/utils/pathDecoder';
import { createLogger } from '@shared/utils/logger';

import type { ToolApprovalAutoResolved, ToolApprovalEvent } from '@shared/types/team';

const MAX_RECORDS = 2000;
const MAX_INPUT_CHARS = 4000;

export type ToolApprovalState =
  | 'pending'
  | 'approved'
  | 'denied'
  | 'cancelled'
  | 'expired'
  /** Still pending when the app stopped, so nobody can answer it any more. */
  | 'orphaned'
  /** A stored record with a state this version does not recognise. Never treated as approved. */
  | 'unknown';

const KNOWN_STATES: ReadonlySet<string> = new Set([
  'pending',
  'approved',
  'denied',
  'cancelled',
  'expired',
  'orphaned',
]);
const KNOWN_DECIDERS: ReadonlySet<string> = new Set([
  'user',
  'policy',
  'timeout',
  'runtime',
  'app',
]);

/** What is being asked: a tool call by an agent, or something the app itself would send out. */
export type ToolApprovalKind = 'tool' | 'message';

export type ToolApprovalDecider = 'user' | 'policy' | 'timeout' | 'runtime' | 'app';

export interface ToolApprovalKey {
  teamName: string;
  runId: string;
  requestId: string;
}

export interface ToolApprovalRecord extends ToolApprovalKey {
  state: ToolApprovalState;
  /** Absent means a tool call, as in records written before this field existed. */
  kind?: ToolApprovalKind;
  source?: string;
  /** For a message: what would be sent and where, in words a person can check. */
  summary?: string;
  toolName?: string;
  /** The requested input as JSON, cut off if very large. */
  toolInput?: string;
  requestedAt?: string;
  decidedAt?: string;
  decidedBy?: ToolApprovalDecider;
  message?: string;
}

type Outcome = Pick<ToolApprovalRecord, 'state' | 'decidedBy'>;

const AUTO_OUTCOMES: Record<ToolApprovalAutoResolved['reason'], Outcome> = {
  auto_allow_category: { state: 'approved', decidedBy: 'policy' },
  timeout_allow: { state: 'approved', decidedBy: 'timeout' },
  timeout_deny: { state: 'expired', decidedBy: 'timeout' },
  // The runtime dropped the request; whether it ran is unknown.
  runtime_resolved: { state: 'cancelled', decidedBy: 'runtime' },
};

/** A record from disk may be damaged or newer than this version; never guess a decision. */
function normalise(value: ToolApprovalRecord): ToolApprovalRecord {
  const { decidedBy, ...rest } = value;
  return {
    ...rest,
    state: KNOWN_STATES.has(value.state) ? value.state : 'unknown',
    ...(decidedBy && KNOWN_DECIDERS.has(decidedBy) ? { decidedBy } : {}),
  };
}

const keyOf = ({ teamName, runId, requestId }: ToolApprovalKey): string =>
  JSON.stringify([teamName, runId, requestId]);

export class ToolApprovalLedger {
  private records: Map<string, ToolApprovalRecord> | null = null;

  constructor(
    private readonly filePath: () => string,
    private readonly onError: (message: string) => void,
    private readonly nowIso: () => string = () => new Date().toISOString()
  ) {}

  observe(event: ToolApprovalEvent): void {
    this.safely(() => {
      if ('dismissed' in event) {
        for (const record of this.pending()) {
          if (record.teamName === event.teamName && record.runId === event.runId) {
            this.close(record, { state: 'cancelled', decidedBy: 'app' });
          }
        }
      } else if ('autoResolved' in event) {
        const { teamName, runId, requestId } = event;
        const known = this.load().get(keyOf(event));
        if (known && known.state !== 'pending') return;
        this.close(
          known ?? { teamName, runId, requestId, state: 'pending' },
          AUTO_OUTCOMES[event.reason]
        );
      } else {
        if (this.load().get(keyOf(event))?.state === 'pending') return;
        this.save({
          teamName: event.teamName,
          runId: event.runId,
          requestId: event.requestId,
          state: 'pending',
          source: event.source,
          toolName: event.toolName,
          toolInput: JSON.stringify(event.toolInput ?? {}).slice(0, MAX_INPUT_CHARS),
          requestedAt: event.receivedAt,
        });
      }
    });
  }

  /**
   * Asks for approval of something that is not a tool call, such as a message the
   * app would post to a chat. It waits here until a person answers through
   * recordDecision; if the app stops first it ends as orphaned.
   */
  requestMessage(key: ToolApprovalKey, summary: string, source?: string): void {
    this.safely(() => {
      if (this.load().has(keyOf(key))) return;
      this.save({
        ...key,
        state: 'pending',
        kind: 'message',
        source,
        summary: summary.slice(0, MAX_INPUT_CHARS),
        requestedAt: this.nowIso(),
      });
    });
  }

  /** An answer given by a person, once the runtime has accepted it. */
  recordDecision(key: ToolApprovalKey, allow: boolean, message?: string): void {
    this.safely(() => {
      const record = this.load().get(keyOf(key));
      if (record?.state !== 'pending') return;
      this.close(
        { ...record, message },
        {
          state: allow ? 'approved' : 'denied',
          decidedBy: 'user',
        }
      );
    });
  }

  /** Closes records the runtimes no longer consider pending. */
  reconcile(live: readonly ToolApprovalKey[]): void {
    this.safely(() => {
      const liveKeys = new Set(live.map(keyOf));
      for (const record of this.pending()) {
        if (!liveKeys.has(keyOf(record))) {
          this.close(record, { state: 'cancelled', decidedBy: 'app' });
        }
      }
    });
  }

  list(): ToolApprovalRecord[] {
    return [...this.load().values()];
  }

  private pending(): ToolApprovalRecord[] {
    return this.list().filter((record) => record.state === 'pending');
  }

  private close(record: ToolApprovalRecord, outcome: Outcome): void {
    this.save({ ...record, ...outcome, decidedAt: this.nowIso() });
  }

  private save(record: ToolApprovalRecord): void {
    this.load().set(keyOf(record), record);
    const path = this.filePath();
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    appendFileSync(path, `${JSON.stringify(record)}\n`, { mode: 0o600 });
  }

  /** Reads the journal once per process, compacting it and orphaning leftovers. */
  private load(): Map<string, ToolApprovalRecord> {
    if (this.records) return this.records;
    const path = this.filePath();
    let text = '';
    try {
      text = readFileSync(path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    const all = new Map<string, ToolApprovalRecord>();
    for (const line of text.split('\n')) {
      if (!line) continue;
      try {
        const record = JSON.parse(line) as ToolApprovalRecord;
        all.set(keyOf(record), normalise(record));
      } catch {
        // A line cut short by a crash.
      }
    }
    const kept = [...all.values()].slice(-MAX_RECORDS).map((record) =>
      record.state === 'pending'
        ? {
            ...record,
            state: 'orphaned' as const,
            decidedBy: 'app' as const,
            decidedAt: this.nowIso(),
          }
        : record
    );
    if (text) {
      const temporary = `${path}.tmp`;
      writeFileSync(temporary, kept.map((record) => `${JSON.stringify(record)}\n`).join(''), {
        mode: 0o600,
      });
      renameSync(temporary, path);
    }
    this.records = new Map(kept.map((record) => [keyOf(record), record]));
    return this.records;
  }

  /** Record keeping must never block or break an approval. */
  private safely(operation: () => void): void {
    try {
      operation();
    } catch (error) {
      this.onError(error instanceof Error ? error.message : String(error));
    }
  }
}

const logger = createLogger('ToolApprovalLedger');

export const toolApprovalLedger = new ToolApprovalLedger(
  () => join(getAppDataPath(), 'approvals', 'history.jsonl'),
  (message) => logger.warn(`Could not record a tool approval: ${message}`)
);
