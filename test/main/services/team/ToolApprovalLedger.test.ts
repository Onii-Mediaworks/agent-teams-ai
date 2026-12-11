// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ToolApprovalLedger } from '../../../../src/main/services/team/approvals/ToolApprovalLedger';

import type { ToolApprovalRequest } from '../../../../src/shared/types/team';

const request = (requestId: string, runId = 'run-1'): ToolApprovalRequest => ({
  requestId,
  runId,
  teamName: 'synthetic-team',
  source: 'lead',
  toolName: 'Bash',
  toolInput: { command: 'make deploy' },
  receivedAt: '2026-01-01T00:00:00.000Z',
});
const key = (requestId: string) => ({ teamName: 'synthetic-team', runId: 'run-1', requestId });

describe('ToolApprovalLedger', () => {
  let directory: string;
  let path: string;
  const errors: string[] = [];

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'approval-ledger-'));
    path = join(directory, 'approvals', 'history.jsonl');
    errors.length = 0;
  });

  afterEach(() => rmSync(directory, { recursive: true, force: true }));

  const open = () =>
    new ToolApprovalLedger(
      () => path,
      (message) => errors.push(message)
    );
  const states = (ledger: ToolApprovalLedger) =>
    Object.fromEntries(ledger.list().map((record) => [record.requestId, record.state]));

  it('keeps what was asked and who decided, across restarts', () => {
    const first = open();
    first.observe(request('a'));
    first.recordDecision(key('a'), false, 'not today');

    expect(open().list()).toMatchObject([
      {
        requestId: 'a',
        toolName: 'Bash',
        toolInput: '{"command":"make deploy"}',
        state: 'denied',
        decidedBy: 'user',
        message: 'not today',
      },
    ]);
  });

  it('marks requests left pending by a restart as orphaned', () => {
    open().observe(request('a'));
    expect(states(open())).toEqual({ a: 'orphaned' });
  });

  it('reopens an orphaned request the runtime raises again', () => {
    open().observe(request('a'));
    const restarted = open();
    restarted.observe(request('a'));
    expect(states(restarted)).toEqual({ a: 'pending' });
  });

  it.each([
    ['auto_allow_category', 'approved', 'policy'],
    ['timeout_allow', 'approved', 'timeout'],
    ['timeout_deny', 'expired', 'timeout'],
    ['runtime_resolved', 'cancelled', 'runtime'],
  ] as const)('records %s as %s by %s', (reason, state, decidedBy) => {
    const ledger = open();
    ledger.observe(request('a'));
    ledger.observe({ autoResolved: true, reason, ...key('a') });
    expect(ledger.list()).toMatchObject([{ state, decidedBy, toolName: 'Bash' }]);
  });

  it('does not let a later answer rewrite a decision', () => {
    const ledger = open();
    ledger.observe(request('a'));
    ledger.recordDecision(key('a'), false);
    ledger.recordDecision(key('a'), true);
    ledger.observe({ autoResolved: true, reason: 'timeout_allow', ...key('a') });
    expect(states(ledger)).toEqual({ a: 'denied' });
  });

  it('cancels only the dismissed run', () => {
    const ledger = open();
    ledger.observe(request('a'));
    ledger.observe(request('b', 'run-2'));
    ledger.observe({ dismissed: true, teamName: 'synthetic-team', runId: 'run-1' });
    expect(states(ledger)).toEqual({ a: 'cancelled', b: 'pending' });
  });

  it('closes requests the runtimes no longer list', () => {
    const ledger = open();
    ledger.observe(request('a'));
    ledger.observe(request('b'));
    ledger.reconcile([key('b')]);
    expect(states(ledger)).toEqual({ a: 'cancelled', b: 'pending' });
  });

  it('skips a line cut short by a crash', () => {
    open().observe(request('a'));
    writeFileSync(path, '{"requestId":', { flag: 'a' });
    expect(states(open())).toEqual({ a: 'orphaned' });
  });

  it.skipIf(process.platform === 'win32')('is readable only by its owner', () => {
    open().observe(request('a'));
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it('reports a write failure without throwing into the approval flow', () => {
    writeFileSync(join(directory, 'approvals'), 'a file where the directory should be');
    expect(() => open().observe(request('a'))).not.toThrow();
    expect(errors).toHaveLength(1);
  });

  it('shows a state it does not recognise as unknown, never as approved', () => {
    open().observe(request('a'));
    const damaged = readFileSync(path, 'utf8').replace('"pending"', '"allowed-by-mistake"');
    writeFileSync(path, damaged);

    expect(states(open())).toEqual({ a: 'unknown' });
  });

  it('keeps a request that is not a tool call until a person answers it', () => {
    const first = open();
    const messageKey = { teamName: 'synthetic-team', runId: 'app', requestId: 'post-1' };
    first.requestMessage(messageKey, 'Post "build finished" to #general', 'chat-bot');
    first.recordDecision(messageKey, true);

    expect(open().list()).toMatchObject([
      {
        requestId: 'post-1',
        kind: 'message',
        summary: 'Post "build finished" to #general',
        state: 'approved',
        decidedBy: 'user',
      },
    ]);
  });

  it('ends an unanswered message request as orphaned when the app restarts', () => {
    const messageKey = { teamName: 'synthetic-team', runId: 'app', requestId: 'post-2' };
    open().requestMessage(messageKey, 'Post to #general');

    expect(states(open())).toEqual({ 'post-2': 'orphaned' });
  });
});
