import { normalizeReviewPathForIdentity } from '@renderer/utils/reviewKey';

import type { FileChangeSummary, ReviewUndoAction } from '@shared/types';

/** Resolve only changed editor paths, including current slash aliases and duplicate entries. */
export function getReviewHistoryRemountPaths(
  actions: readonly ReviewUndoAction[],
  files: readonly Pick<FileChangeSummary, 'filePath'>[]
): string[] {
  const currentPaths = new Map<string, Set<string>>();
  for (const file of files) {
    const identity = normalizeReviewPathForIdentity(file.filePath);
    if (!currentPaths.has(identity)) currentPaths.set(identity, new Set());
    currentPaths.get(identity)!.add(file.filePath);
  }
  const seen = new Set<string>();
  const affected = new Set<string>();
  for (const action of actions) {
    const paths =
      action.kind === 'bulk'
        ? action.descriptor && 'filePath' in action.descriptor
          ? [action.descriptor.filePath]
          : files.map((file) => file.filePath)
        : [action.kind === 'disk' ? action.action.snapshot.filePath : action.action.filePath];
    for (const path of paths) {
      const identity = normalizeReviewPathForIdentity(path);
      if (seen.has(identity)) continue;
      seen.add(identity);
      for (const current of currentPaths.get(identity) ?? [path]) affected.add(current);
    }
  }
  return [...affected];
}
