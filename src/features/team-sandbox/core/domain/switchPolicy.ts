import path from 'node:path';

import { containsPath, type TeamSandboxPolicy } from './sandboxPolicy';

/**
 * A switchable sandbox is told what to take away, not what to give: idle, a
 * team has everything except what is protected or hidden here; active, the
 * restrictions leave it with what the fixed sandbox would have given it.
 */
export interface SwitchPolicy {
  /** Read-only in both modes. */
  protect: string[];
  /** Gone in both modes. */
  hide: string[];
  restrictDeny: string[];
  restrictRead: string[];
  restrictWrite: string[];
}

export interface SwitchPolicyInput {
  homeDir: string;
  claudeDir: string;
  appDataDir: string;
  userId: number;
  /** The sandbox's launcher and what it loads. */
  sandboxFiles: readonly string[];
  /** Folders in the app's data that hold other people's passwords and tokens. */
  secretDirs: readonly string[];
  fixed: TeamSandboxPolicy;
}

/** Where a user can write, or keeps things a restricted team has no business reading. */
const RESTRICTED_ROOTS = ['/root', '/tmp', '/var', '/run', '/mnt', '/media', '/srv'];

/** Run later, outside any sandbox, by the user's shell or desktop. */
const STARTUP_FILES = [
  '.bashrc',
  '.bash_profile',
  '.bash_login',
  '.bash_logout',
  '.profile',
  '.zshrc',
  '.zshenv',
  '.zprofile',
  '.zlogin',
  '.config/fish',
  '.config/autostart',
  '.config/systemd',
  '.config/environment.d',
  '.local/share/systemd',
  '.ssh/authorized_keys',
];

/** The user's Claude settings decide what any later session may do. */
const CLAUDE_SETTINGS = [
  'settings.json',
  'settings.local.json',
  'CLAUDE.md',
  'agents',
  'commands',
  'hooks',
  'plugins',
  'skills',
];

/** Services that run programs for whoever asks, outside the sandbox. */
function serviceSockets(userId: number): string[] {
  const user = `/run/user/${userId}`;
  return [
    `${user}/bus`,
    `${user}/systemd`,
    `${user}/podman`,
    `${user}/docker.sock`,
    '/run/dbus/system_bus_socket',
    '/run/systemd/private',
    '/run/docker.sock',
    '/run/podman',
  ];
}

export function buildSwitchPolicy(input: SwitchPolicyInput): SwitchPolicy {
  const restrictDeny = outermost([path.dirname(input.homeDir), input.homeDir, ...RESTRICTED_ROOTS]);
  const covered = (target: string): boolean =>
    restrictDeny.some((root) => root !== target && containsPath(root, target));
  const restrictWrite = input.fixed.write.filter(covered);
  const restrictRead = input.fixed.read.filter(
    (target) => covered(target) && !restrictWrite.some((open) => containsPath(open, target))
  );
  return {
    protect: unique([
      ...input.sandboxFiles,
      input.appDataDir,
      ...CLAUDE_SETTINGS.map((name) => path.join(input.claudeDir, name)),
      ...STARTUP_FILES.map((name) => path.join(input.homeDir, name)),
      ...input.fixed.protect,
    ]),
    hide: unique([...input.secretDirs, ...serviceSockets(input.userId)]),
    restrictDeny,
    restrictRead: unique(restrictRead),
    restrictWrite: unique(restrictWrite),
  };
}

export function toSwitchArgs(policy: SwitchPolicy, controlFile: string, logFile: string): string[] {
  const options = (flag: string, paths: string[]): string[] =>
    paths.flatMap((entry) => [flag, entry]);
  return [
    // First: it is how the launcher knows which kind of sandbox this is.
    '--switch',
    controlFile,
    ...options('--protect', policy.protect),
    ...options('--hide', policy.hide),
    ...options('--restrict-deny', policy.restrictDeny),
    ...options('--restrict-ro', policy.restrictRead),
    ...options('--restrict-rw', policy.restrictWrite),
    '--log',
    logFile,
  ];
}

/** Without those that lie inside another of them. */
function outermost(paths: string[]): string[] {
  const all = unique(paths);
  return all.filter((entry) => !all.some((other) => other !== entry && containsPath(other, entry)));
}

function unique(paths: string[]): string[] {
  return [...new Set(paths)];
}
