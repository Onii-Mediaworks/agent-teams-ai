/**
 * REL-6: find runtime processes that a previous app run recorded for a team and that
 * are still alive, after a crash or a forced quit. Detect and report only: nothing
 * here stops, adopts or signals a process. A recorded pid can have been reused by an
 * unrelated process, so the result is a "possibly still running" list for a person.
 */

import { readPersistedLaunchRuntimePidsSync } from './TeamLaunchStateStore';

export interface LeftoverRuntimeScanPorts {
  /** Runtime pids recorded by the last launch of the team. */
  readRecordedPids(teamName: string): readonly number[];
  /** True when this app instance currently owns a live run of the team. */
  hasActiveRun(teamName: string): boolean;
  /** True when a process with this pid exists. Must not signal it. */
  isProcessAlive(pid: number): boolean;
}

export interface LeftoverRuntimeFinding {
  teamName: string;
  pids: number[];
}

export function findLeftoverRuntimes(
  teamNames: readonly string[],
  ports: LeftoverRuntimeScanPorts
): LeftoverRuntimeFinding[] {
  const findings: LeftoverRuntimeFinding[] = [];
  for (const teamName of teamNames) {
    if (ports.hasActiveRun(teamName)) continue;
    const pids = [...new Set(ports.readRecordedPids(teamName))]
      .filter((pid) => Number.isInteger(pid) && pid > 0 && pid !== process.pid)
      .filter((pid) => ports.isProcessAlive(pid));
    if (pids.length > 0) findings.push({ teamName, pids });
  }
  return findings;
}

/** Existence check with signal 0: it sends nothing. EPERM means it exists. */
export function isProcessAliveBySignalZero(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** The part of the startup scan that owns one team. */
interface StartupScanProvisioning {
  isTeamManagedByThisProfile(teamName: string): Promise<boolean>;
  isTeamAlive(teamName: string): boolean;
  scanOpenCodePromptDeliveryWatchdog(teamName: string): Promise<unknown>;
}

/**
 * Startup scan of one team: report runtimes an earlier run left behind (log only; nothing
 * is stopped), then run the OpenCode prompt delivery watchdog.
 */
export async function scanTeamAtStartup(
  provisioning: StartupScanProvisioning,
  teamName: string,
  warn: (message: string) => void
): Promise<void> {
  if (!(await provisioning.isTeamManagedByThisProfile(teamName))) return;
  const [finding] = findLeftoverRuntimes([teamName], {
    readRecordedPids: readPersistedLaunchRuntimePidsSync,
    hasActiveRun: (name) => provisioning.isTeamAlive(name),
    isProcessAlive: isProcessAliveBySignalZero,
  });
  if (finding) {
    warn(
      `[Init] team ${teamName} may still have runtime processes from an earlier run (pids ${finding.pids.join(', ')}); they were left running`
    );
  }
  await provisioning.scanOpenCodePromptDeliveryWatchdog(teamName);
}
