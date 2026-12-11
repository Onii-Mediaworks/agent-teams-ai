import fs from 'node:fs';
import path from 'node:path';

import { getAppDataPath } from '@main/utils/pathDecoder';

import {
  type LaunchKind,
  modeForTeam,
  parseModes,
  type SandboxMode,
} from '../core/domain/sandboxMode';

const sandboxDir = (): string => path.join(getAppDataPath(), 'sandbox');
const modesFile = (): string => path.join(sandboxDir(), 'modes.json');

/** What a running sandbox watches: it holds "idle" or "active". */
export function switchFile(teamName: string): string {
  return path.join(sandboxDir(), 'switch', teamName);
}

/** The team's own setting, or null when it has none. */
export function readSandboxMode(teamName: string): SandboxMode | null {
  const settings = readSettings();
  try {
    return modeForTeam(settings, teamName);
  } catch (error) {
    throw new Error(`Fix ${modesFile()}: ${(error as Error).message}`);
  }
}

export function writeSwitchFile(teamName: string, mode: 'idle' | 'active'): void {
  replaceFile(switchFile(teamName), `${mode}\n`);
}

/**
 * Saves the team's mode and turns a running switchable sandbox to match. The
 * caller has checked that the change is possible now.
 */
export function saveSandboxMode(teamName: string, mode: SandboxMode): void {
  const teams = parseModes(readSettings());
  replaceFile(
    modesFile(),
    `${JSON.stringify({ teams: { ...teams, [teamName]: mode } }, null, 2)}\n`
  );
  if (mode !== 'disabled') writeSwitchFile(teamName, mode);
}

const launches = new Map<string, LaunchKind>();

export function recordLaunch(teamName: string, kind: LaunchKind): void {
  launches.set(teamName, kind);
}

export function lastLaunch(teamName: string): LaunchKind | undefined {
  return launches.get(teamName);
}

function readSettings(): unknown {
  try {
    return JSON.parse(fs.readFileSync(modesFile(), 'utf8')) as unknown;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw new Error(`Fix ${modesFile()}: ${(error as Error).message}`);
  }
}

/** All at once, so a running sandbox never reads half a file. */
function replaceFile(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const fresh = `${file}.new`;
  fs.writeFileSync(fresh, text, { mode: 0o600 });
  fs.renameSync(fresh, file);
}
