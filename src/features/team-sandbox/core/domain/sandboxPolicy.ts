import path from 'node:path';

/**
 * What one team's runtime may touch. Everything not named here is out of reach.
 * All paths are absolute; the caller resolves links before passing them in.
 */
export interface TeamSandboxPolicyInput {
  teamName: string;
  homeDir: string;
  claudeDir: string;
  /** The application's own data, including approval settings and history. */
  appDataDir: string;
  projectDir: string;
  /** Claude's folder name for the project under `<claudeDir>/projects`. */
  projectKey: string;
  tempDir: string;
  /** Directories holding programs the runtime runs (PATH, the runtime itself). */
  programDirs: readonly string[];
  /** Single files the app hands to the runtime: launch spec, MCP config, prompt. */
  launchFiles: readonly string[];
  extraRead: readonly string[];
  extraWrite: readonly string[];
  /** The sandbox's own program: a team that could replace it would not be confined. */
  launcher?: string;
}

export interface TeamSandboxPolicy {
  read: string[];
  write: string[];
  /** Read-only even inside a writable folder, and even before they exist. */
  protect: string[];
  /** Writable folders that must exist before the runtime starts. */
  createDirs: string[];
}

const SYSTEM_READ = [
  '/usr',
  '/bin',
  '/sbin',
  '/lib',
  '/lib64',
  '/etc',
  '/opt',
  '/proc/meminfo',
  '/proc/cpuinfo',
  '/proc/stat',
  '/proc/version',
  '/proc/version_signature',
  '/proc/loadavg',
  '/proc/filesystems',
  '/proc/mounts',
  '/proc/sys',
  '/sys/fs/cgroup',
  '/sys/devices/system/cpu',
  '/sys/devices/system/node',
  '/sys/kernel/mm',
  '/dev/zero',
  '/dev/urandom',
  '/dev/random',
];

const DEVICE_WRITE = ['/dev/null', '/dev/shm'];

/** State the runtime keeps for itself, shared by every team. */
const RUNTIME_STATE_DIRS = ['todos', 'shell-snapshots', 'session-env', 'debug', 'file-history'];

/** The user's own configuration: a team follows it and must not rewrite it. */
const USER_CONFIG = [
  'settings.json',
  'settings.local.json',
  'CLAUDE.md',
  'agents',
  'commands',
  'hooks',
  'plugins',
  'skills',
];

/** Project files that decide what an agent is allowed to do. */
const PROJECT_PROTECTED = ['.claude/settings.json', '.claude/settings.local.json', '.claude/hooks'];

/** Installed next to the launcher; replacing one would replace the sandbox. */
const SANDBOX_HELPERS = ['sbx-exec', 'libsbx_child.so'];

const TEAM_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** True when `outer` is `inner` or one of its parents. */
export function containsPath(outer: string, inner: string): boolean {
  const relative = path.relative(outer, inner);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/** The launcher and the two programs it loads from beside itself. */
export function sandboxFilesFor(launcher: string): string[] {
  return [launcher, ...SANDBOX_HELPERS.map((name) => path.join(path.dirname(launcher), name))];
}

/** Team names become file names, so only plain ones are accepted. */
export function isSandboxTeamName(name: string): boolean {
  return TEAM_NAME.test(name);
}

export function buildTeamSandboxPolicy(input: TeamSandboxPolicyInput): TeamSandboxPolicy {
  if (!TEAM_NAME.test(input.teamName)) {
    throw new Error(`Cannot sandbox a team with the name "${input.teamName}"`);
  }
  const privateRoots = [input.homeDir, input.claudeDir, input.appDataDir];
  const exposesPrivateData = (candidate: string): boolean =>
    privateRoots.some((root) => containsPath(candidate, root));

  const project = input.projectDir;
  if (
    exposesPrivateData(project) ||
    containsPath(input.claudeDir, project) ||
    containsPath(input.appDataDir, project)
  ) {
    throw new Error(
      `Cannot sandbox a team in ${project}: the folder holds your home folder, Claude settings or app data. Choose a project folder.`
    );
  }

  const claude = (...parts: string[]): string => path.join(input.claudeDir, ...parts);
  const overlaps = (a: string, b: string): boolean => containsPath(a, b) || containsPath(b, a);

  const sandboxFiles = input.launcher ? sandboxFilesFor(input.launcher) : [];

  // Added folders can be anywhere, except where they would let a team lift its own limits.
  const exposed = input.extraRead.find((dir) => overlaps(dir, input.appDataDir));
  if (exposed) {
    throw new Error(`The team sandbox cannot share ${exposed}: it includes the app's own data`);
  }
  const offLimits = [input.appDataDir, ...USER_CONFIG.map((name) => claude(name)), ...sandboxFiles];
  const unsafe = input.extraWrite.find((dir) => offLimits.some((entry) => overlaps(dir, entry)));
  if (unsafe) {
    throw new Error(
      `The team sandbox cannot let a team write ${unsafe}: it holds app data, Claude settings or the sandbox itself`
    );
  }
  const stateDirs = [
    claude('teams', input.teamName),
    claude('tasks', input.teamName),
    claude('projects', input.projectKey),
    ...RUNTIME_STATE_DIRS.map((name) => claude(name)),
    input.tempDir,
  ];

  const writable = [project, ...input.extraWrite];
  return {
    read: unique([
      ...SYSTEM_READ,
      // A PATH entry such as the home folder itself must not open all of it.
      ...input.programDirs.filter((dir) => path.isAbsolute(dir) && !exposesPrivateData(dir)),
      ...input.launchFiles,
      ...USER_CONFIG.map((name) => claude(name)),
      ...input.extraRead,
    ]),
    write: unique([
      ...DEVICE_WRITE,
      project,
      ...stateDirs,
      claude('.credentials.json'),
      path.join(input.homeDir, '.claude.json'),
      ...input.extraWrite,
    ]),
    protect: unique([
      ...writable.flatMap((folder) => PROJECT_PROTECTED.map((name) => path.join(folder, name))),
      // A project may contain the sandbox itself, as a checkout of this app does.
      ...sandboxFiles.filter((file) => writable.some((folder) => containsPath(folder, file))),
    ]),
    createDirs: stateDirs,
  };
}

export function toLauncherArgs(policy: TeamSandboxPolicy, logFile: string): string[] {
  return [
    ...policy.read.flatMap((entry) => ['--ro', entry]),
    ...policy.write.flatMap((entry) => ['--rw', entry]),
    ...policy.protect.flatMap((entry) => ['--protect', entry]),
    '--log',
    logFile,
  ];
}

function unique(paths: string[]): string[] {
  return [...new Set(paths)];
}
