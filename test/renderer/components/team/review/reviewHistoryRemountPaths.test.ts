import { getReviewHistoryRemountPaths } from '@renderer/components/team/review/reviewHistoryRemountPaths';
import { describe, expect, it } from 'vitest';

import type { ReviewUndoAction } from '@shared/types';

const base = { id: 'action', createdAt: '2026-12-27T00:00:00.000Z' };
const bulk = (descriptor?: ReviewUndoAction['descriptor']): ReviewUndoAction => ({
  ...base,
  kind: 'bulk',
  descriptor,
  decisionSnapshot: { hunkDecisions: {}, fileDecisions: {} },
  diskSnapshots: [],
});
const hunk = (filePath: string): ReviewUndoAction => ({
  ...base,
  kind: 'hunk',
  action: { filePath, originalIndex: 0 },
});

describe('review history remount scope', () => {
  it('only remounts scoped file-level bulk actions and resolves current path aliases', () => {
    const files = [{ filePath: 'C:/repo/target.ts' }, { filePath: 'C:/repo/other.ts' }];
    expect(
      getReviewHistoryRemountPaths(
        [bulk({ intent: 'accept-file', filePath: String.raw`C:\repo\target.ts` })],
        files
      )
    ).toEqual(['C:/repo/target.ts']);
  });
  it('remounts every changed file in a mixed history range, deduplicating repeated actions', () => {
    const files = [
      { filePath: '/repo/first.ts' },
      { filePath: '/repo/second.ts' },
      { filePath: '/repo/unrelated.ts' },
    ];
    expect(
      getReviewHistoryRemountPaths(
        [
          bulk({ intent: 'restore-file', filePath: '/repo/first.ts' }),
          hunk('/repo/second.ts'),
          hunk('/repo/first.ts'),
        ],
        files
      )
    ).toEqual(['/repo/first.ts', '/repo/second.ts']);
  });
  it('updates all current duplicate aliases without remounting unrelated case-sensitive paths', () => {
    const files = [
      { filePath: 'C:/repo/target.ts' },
      { filePath: String.raw`C:\repo\target.ts` },
      { filePath: 'C:/repo/Target.ts' },
    ];
    expect(getReviewHistoryRemountPaths([hunk('C:/repo/target.ts')], files)).toEqual([
      'C:/repo/target.ts',
      String.raw`C:\repo\target.ts`,
    ]);
  });
  it('retains legacy all-file actions and missing paths needed for recreated editors', () => {
    const files = [{ filePath: '/repo/first.ts' }, { filePath: '/repo/second.ts' }];
    expect(getReviewHistoryRemountPaths([bulk(), hunk('/repo/restored.ts')], files)).toEqual([
      '/repo/first.ts',
      '/repo/second.ts',
      '/repo/restored.ts',
    ]);
  });
});
