import fs from 'node:fs';

import { blockedModes, isSandboxMode, type SandboxMode } from '../core/domain/sandboxMode';
import { isSandboxTeamName } from '../core/domain/sandboxPolicy';

import { ALLOW_HOSTS_ENV } from './egressProxy';
import { lastLaunch, readSandboxMode, saveSandboxMode } from './sandboxModes';

import type { TeamSandboxView } from '../contracts';

export interface TeamSandboxControl {
  get: (teamName: unknown) => TeamSandboxView;
  set: (teamName: unknown, mode: unknown) => TeamSandboxView;
}

/** What the app's screens see and change of a team's sandbox. */
export function teamSandboxControl(
  isRunning: (teamName: string) => boolean,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): TeamSandboxControl {
  const view = (teamName: string): TeamSandboxView => {
    const launcher = env.AGENT_TEAMS_SANDBOX_LAUNCHER;
    const available = platform === 'linux' && Boolean(launcher) && fs.existsSync(launcher ?? '');
    const running = isRunning(teamName);
    const launched = running ? lastLaunch(teamName) : undefined;
    const saved =
      readSandboxMode(teamName) ?? (env.AGENT_TEAMS_SANDBOX === '1' ? 'active' : 'disabled');
    // A running team shows what it was started with, whatever has been saved since.
    let mode: SandboxMode = saved;
    if (launched === 'disabled') mode = 'disabled';
    if (launched === 'fixed') mode = 'active';
    const networkLimited = env[ALLOW_HOSTS_ENV] !== undefined;
    return {
      available,
      mode,
      running,
      blocked: blockedModes({ mode, running, launched, networkLimited }),
    };
  };

  const named = (teamName: unknown): string => {
    if (typeof teamName !== 'string' || !isSandboxTeamName(teamName)) {
      throw new Error('This team cannot have a sandbox');
    }
    return teamName;
  };

  return {
    get: (teamName) => view(named(teamName)),
    set: (teamName, mode) => {
      const team = named(teamName);
      if (!isSandboxMode(mode)) throw new Error('Unknown sandbox mode');
      const current = view(team);
      if (!current.available) throw new Error('The sandbox is not set up on this computer');
      if (current.blocked[mode]) throw new Error('Stop the team to make this change');
      saveSandboxMode(team, mode);
      return view(team);
    },
  };
}
