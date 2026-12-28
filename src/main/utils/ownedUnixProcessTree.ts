import { isSameUnixProcessIdentity, readUnixProcessTable, tryReadUnixProcessTable, type UnixProcessIdentity } from './unixProcessTable';

import type { ChildProcess } from 'child_process';

interface OwnedUnixProcessGroup {
  processGroupId: number | null;
  rootProcessGroupId: number | null;
  rootStartIdentity: string | null;
  members: Map<number, UnixProcessIdentity>;
}

const ownedUnixProcessGroups = new WeakMap<ChildProcess, OwnedUnixProcessGroup>();

export function captureOwnedUnixProcessTree(child: ChildProcess, detached: boolean): void {
  if (process.platform !== 'win32' && child.pid) {
    const processes = detached ? tryReadUnixProcessTable() : null;
    const rootIdentity = processes?.get(child.pid);
    const groupProven = rootIdentity?.processGroupId === child.pid;
    const members = new Map<number, UnixProcessIdentity>();
    if (groupProven && processes) {
      for (const identity of processes.values()) {
        if (identity.processGroupId === child.pid) members.set(identity.pid, identity);
      }
    }
    // Never infer birth or group identity later from only a recycled numeric PID.
    ownedUnixProcessGroups.set(child, {
      processGroupId: groupProven ? child.pid : null,
      rootProcessGroupId: rootIdentity?.processGroupId ?? null,
      rootStartIdentity: rootIdentity?.startIdentity ?? null,
      members,
    });
  }
}

export function getOwnedUnixProcessTreeIdentities(
  child: ChildProcess,
  parentPid: number
): UnixProcessIdentity[] {
  const ownedGroup = ownedUnixProcessGroups.get(child);
  if (ownedGroup && ownedGroup.rootStartIdentity === null) {
    throw new Error(
      `Failed to verify Unix process tree ${parentPid}: spawn-edge ownership was not proven`
    );
  }
  const processes = readUnixProcessTable(parentPid);
  const root = processes.get(parentPid);
  let roots = root ? [root] : [];
  if (ownedGroup) {
    const currentRoot = root;
    if (currentRoot && currentRoot.startIdentity !== ownedGroup.rootStartIdentity) {
      throw new Error(
        `Failed to verify Unix process tree ${parentPid}: root pid was reused after ownership capture`
      );
    }
    if (currentRoot && currentRoot.processGroupId !== ownedGroup.rootProcessGroupId) {
      throw new Error(
        `Failed to verify Unix process tree ${parentPid}: owned root changed process groups`
      );
    }
    if (ownedGroup.processGroupId !== null) {
      if (!currentRoot) {
        // With the root gone, a numeric PGID is not an ownership anchor. Never
        // adopt unknown group members. A birth-verified surviving member is
        // still a valid parent anchor for its actually observed descendants.
        roots = [...ownedGroup.members.values()].filter((identity) =>
          isSameUnixProcessIdentity(identity, processes.get(identity.pid))
        );
      } else {
        roots = [...processes.values()].filter(
          (identity) => identity.processGroupId === ownedGroup.processGroupId
        );
        for (const identity of roots) ownedGroup.members.set(identity.pid, identity);
      }
    } else if (!currentRoot) {
      throw new Error(
        `Failed to verify exited Unix process tree ${parentPid}: non-group root is no longer observable`
      );
    }
  }

  if (ownedGroup?.processGroupId == null && (child.exitCode != null || child.signalCode != null)) {
    throw new Error(
      `Failed to verify exited Unix process tree ${parentPid}: root birth identity was not captured`
    );
  }

  if (!ownedGroup && !root) {
    throw new Error(
      `Failed to verify exited Unix process tree ${parentPid}: no owned process-group identity`
    );
  }

  const childrenByParent = new Map<number, number[]>();
  for (const identity of processes.values()) {
    const children = childrenByParent.get(identity.parentPid);
    if (children) {
      children.push(identity.pid);
    } else {
      childrenByParent.set(identity.parentPid, [identity.pid]);
    }
  }
  // Detached teammates leave the launcher's group but remain owned descendants.
  const descendants = [...roots];
  const stack = roots.flatMap((identity) => childrenByParent.get(identity.pid) ?? []);
  const seen = new Set(roots.map((identity) => identity.pid));
  while (stack.length > 0) {
    const pid = stack.pop();
    if (!pid || seen.has(pid) || pid === process.pid) {
      continue;
    }
    seen.add(pid);
    const identity = processes.get(pid);
    if (!identity) {
      throw new Error(`Unix process ${pid} disappeared while capturing tree ${parentPid}`);
    }
    descendants.push(identity);
    stack.push(...(childrenByParent.get(pid) ?? []));
  }
  if (ownedGroup && roots.length > 0) {
    for (const identity of descendants) ownedGroup.members.set(identity.pid, identity);
  }
  return descendants;
}
