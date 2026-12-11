import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  encodePath,
  getAppDataBasePath,
  getAppDataPath,
  getClaudeBasePath,
  getHomeDir,
} from '@main/utils/pathDecoder';

import { limitedNetwork } from '../core/domain/egressRules';
import { foldersForTeam } from '../core/domain/folderSettings';
import {
  buildTeamSandboxPolicy,
  sandboxFilesFor,
  type TeamSandboxPolicy,
  toLauncherArgs,
} from '../core/domain/sandboxPolicy';
import { buildSwitchPolicy, toSwitchArgs } from '../core/domain/switchPolicy';
import { teamEnvironment } from '../core/domain/teamEnvironment';

import { issueTeamToken } from './apiCredentials';
import { OPERATOR_TOKEN_ENV } from './apiGuard';
import { ALLOW_HOSTS_ENV, egressProxyPort } from './egressProxy';
import { readSandboxMode, recordLaunch, switchFile, writeSwitchFile } from './sandboxModes';

/**
 * Team sandbox settings, read from the app's own environment (never from the
 * runtime's, which a launch request can influence):
 *
 *   AGENT_TEAMS_SANDBOX=1                 run team runtimes inside the sandbox
 *   AGENT_TEAMS_SANDBOX_LAUNCHER=/path    the team-sandbox program
 *   AGENT_TEAMS_SANDBOX_READ=/a:/b        more folders teams may read
 *   AGENT_TEAMS_SANDBOX_WRITE=/c          more folders teams may write
 *   AGENT_TEAMS_SANDBOX_ALLOW_HOSTS=a,.b  the only hosts teams may reach
 *   AGENT_TEAMS_SANDBOX_KEEP_ENV=A,B      credentials teams should inherit
 *
 * Per-team folders are in `sandbox/folders.json` in the app's data folder,
 * read at every launch. A team with a mode of its own in `sandbox/modes.json`
 * (disabled, idle or active) follows that instead of AGENT_TEAMS_SANDBOX.
 */
const ENABLED = 'AGENT_TEAMS_SANDBOX';
const LAUNCHER = 'AGENT_TEAMS_SANDBOX_LAUNCHER';
const EXTRA_READ = 'AGENT_TEAMS_SANDBOX_READ';
const EXTRA_WRITE = 'AGENT_TEAMS_SANDBOX_WRITE';
const KEEP_ENV = 'AGENT_TEAMS_SANDBOX_KEEP_ENV';

const FILE_FLAGS = [
  '--mcp-config',
  '--team-bootstrap-spec',
  '--team-bootstrap-user-prompt-file',
  '--settings',
];

/** The server the app itself adds. Others come from files a team can edit. */
const APP_MCP_SERVER = 'agent-teams';

export interface ConfinedCommand {
  command: string;
  args: string[];
  env: NodeJS.ProcessEnv;
}

export interface TeamSandboxHost {
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
}

/**
 * The command that runs a team runtime inside the sandbox, or null when the
 * sandbox is off for this team. When it is on and cannot be applied this throws, so a team
 * never starts unconfined by accident.
 */
export function confineTeamRuntime(
  binaryPath: string,
  args: readonly string[],
  options: { cwd?: string | URL; env?: NodeJS.ProcessEnv },
  host: TeamSandboxHost = { env: process.env, platform: process.platform }
): ConfinedCommand | null {
  const { team, chosen } = chosenMode(args);
  if (chosen === 'disabled' || (!chosen && host.env[ENABLED] !== '1')) {
    if (team) recordLaunch(team, 'disabled');
    return null;
  }
  if (host.platform !== 'linux') {
    throw new Error(
      `The team sandbox only works on Linux. Turn it off for this team, or unset ${ENABLED}.`
    );
  }
  const launcher = host.env[LAUNCHER];
  if (!launcher || !path.isAbsolute(launcher) || !isExecutable(launcher)) {
    throw new Error(
      `The team sandbox is on but its launcher is missing. Set ${LAUNCHER} to the team-sandbox program.`
    );
  }
  if (typeof options.cwd !== 'string') {
    throw new Error('The team sandbox needs the team project folder');
  }

  const proxyPort = egressProxyPort();
  const limitNetwork = host.env[ALLOW_HOSTS_ENV] !== undefined;
  if (limitNetwork && proxyPort === null) {
    throw new Error('The team sandbox network limit is not ready, so the team was not started');
  }
  const network =
    limitNetwork && proxyPort !== null
      ? limitedNetwork(proxyPort, host.env.CLAUDE_TEAM_CONTROL_URL)
      : null;
  if (network && chosen === 'idle') {
    throw new Error(
      `A sandbox with a network limit cannot be idle. Set the team to active, or unset ${ALLOW_HOSTS_ENV}.`
    );
  }

  const env = options.env ?? host.env;
  const teamName = teamNameFrom(args);
  const tempDir = path.join(
    os.tmpdir(),
    `agent-teams-sandbox-${process.getuid?.() ?? 0}`,
    teamName
  );
  const projectDir = resolved(options.cwd);
  const binary = resolved(binaryPath);
  const launchFiles = FILE_FLAGS.flatMap((flag) => valuesOf(args, flag)).filter(isFile);

  const logDir = path.join(getAppDataPath(), 'sandbox');
  const added = configuredFolders(path.join(logDir, 'folders.json'), teamName);

  const policy = buildTeamSandboxPolicy({
    teamName,
    homeDir: resolved(getHomeDir()),
    claudeDir: resolved(getClaudeBasePath()),
    appDataDir: resolved(getAppDataBasePath()),
    projectDir,
    projectKey: encodePath(options.cwd),
    tempDir,
    programDirs: [
      ...programDirsFor(binary),
      ...(env.PATH ?? '')
        .split(path.delimiter)
        .filter((entry) => path.isAbsolute(entry))
        .flatMap((entry) => programDirsFor(path.join(resolved(entry), '_'))),
      ...launchFiles.flatMap(appMcpServerDirs),
    ],
    launchFiles: [binary, ...launchFiles.map(resolved), ...resolvConf()],
    extraRead: [...listFrom(host.env[EXTRA_READ]), ...added.read].map(resolved),
    extraWrite: [...listFrom(host.env[EXTRA_WRITE]), ...added.write].map(resolved),
    launcher: resolved(launcher),
  });

  for (const dir of policy.createDirs) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(logDir, { recursive: true, mode: 0o700 });

  const inherited = teamEnvironment(env, (host.env[KEEP_ENV] ?? '').split(/[\s,]+/));
  const confinedEnv: NodeJS.ProcessEnv = {
    ...(inherited.env as NodeJS.ProcessEnv),
    TMPDIR: tempDir,
    CLAUDE_TEAM_CONTROL_TOKEN: issueTeamToken(teamName),
    ...network?.env,
  };
  delete confinedEnv[OPERATOR_TOKEN_ENV];

  const logFile = path.join(logDir, `${teamName}.log`);
  // The network limit is only built into the fixed sandbox, which an active team can use as well.
  const switchable = chosen && !network;
  const sandboxArgs = switchable
    ? switchableArgs(policy, teamName, chosen, resolved(launcher), logFile)
    : [...toLauncherArgs(policy, logFile), ...(network?.launcherArgs ?? [])];
  recordLaunch(teamName, switchable ? 'switchable' : 'fixed');

  return {
    command: launcher,
    args: [...sandboxArgs, '--', binary, ...args],
    env: confinedEnv,
  };
}

/** The team and its own mode. A launch whose team cannot be told has neither. */
function chosenMode(args: readonly string[]): {
  team: string | null;
  chosen: ReturnType<typeof readSandboxMode>;
} {
  let team: string;
  try {
    team = teamNameFrom(args);
  } catch {
    return { team: null, chosen: null };
  }
  return { team, chosen: readSandboxMode(team) };
}

function switchableArgs(
  fixed: TeamSandboxPolicy,
  teamName: string,
  mode: 'idle' | 'active',
  launcher: string,
  logFile: string
): string[] {
  const claudeDir = resolved(getClaudeBasePath());
  const policy = buildSwitchPolicy({
    homeDir: resolved(getHomeDir()),
    claudeDir,
    appDataDir: resolved(getAppDataBasePath()),
    userId: process.getuid?.() ?? 0,
    sandboxFiles: sandboxFilesFor(launcher),
    secretDirs: [
      path.join(resolved(getAppDataPath()), 'pipeline'),
      path.join(resolved(getAppDataPath()), 'identity'),
      path.join(claudeDir, 'api-keys.json'),
    ],
    fixed,
  });
  createProtected(fixed.protect);
  writeSwitchFile(teamName, mode);
  return toSwitchArgs(policy, switchFile(teamName), logFile);
}

/**
 * A switchable sandbox can only protect what exists, so the project settings a
 * team must not write are created empty first.
 */
function createProtected(paths: readonly string[]): void {
  for (const target of paths) {
    if (fs.existsSync(target)) continue;
    if (target.endsWith('.json')) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, '{}\n', { flag: 'wx' });
    } else if (path.basename(target) === 'hooks') {
      fs.mkdirSync(target, { recursive: true });
    }
  }
}

function configuredFolders(file: string, teamName: string): { read: string[]; write: string[] } {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { read: [], write: [] };
    throw error;
  }
  try {
    return foldersForTeam(JSON.parse(text), teamName, getHomeDir());
  } catch (error) {
    throw new Error(`The team was not started: fix ${file}: ${(error as Error).message}`);
  }
}

function valuesOf(args: readonly string[], flag: string): string[] {
  return args.flatMap((arg, index) => (arg === flag && args[index + 1] ? [args[index + 1]] : []));
}

/** Members are named on the command line; a lead's name is in its launch spec. */
function teamNameFrom(args: readonly string[]): string {
  const named = valuesOf(args, '--team-name')[0];
  if (named) return named;
  const spec = valuesOf(args, '--team-bootstrap-spec')[0];
  const parsed = spec ? (readJson(spec) as { team?: { name?: unknown } } | null) : null;
  if (typeof parsed?.team?.name === 'string') return parsed.team.name;
  throw new Error('The team sandbox cannot tell which team this runtime belongs to');
}

/** A program's folder, and for a Node installation its libraries beside it. */
function programDirsFor(program: string): string[] {
  const dir = path.dirname(program);
  const parent = path.dirname(dir);
  const nodeInstall =
    path.basename(dir) === 'bin' && fs.existsSync(path.join(parent, 'lib', 'node_modules'));
  return nodeInstall ? [dir, parent] : [dir];
}

function appMcpServerDirs(file: string): string[] {
  const config = readJson(file) as {
    mcpServers?: Record<string, { command?: unknown; args?: unknown }>;
  } | null;
  const server = config?.mcpServers?.[APP_MCP_SERVER];
  if (!server) return [];
  const parts: unknown[] = [
    server.command,
    ...(Array.isArray(server.args) ? (server.args as unknown[]) : []),
  ];
  return parts
    .filter((part): part is string => typeof part === 'string' && path.isAbsolute(part))
    .filter(isFile)
    .flatMap((part) => programDirsFor(resolved(part)));
}

/** Often a link into /run, and without it nothing can look up an address. */
function resolvConf(): string[] {
  return fs.existsSync('/etc/resolv.conf') ? [resolved('/etc/resolv.conf')] : [];
}

function listFrom(value: string | undefined): string[] {
  return (value ?? '').split(path.delimiter).filter((entry) => path.isAbsolute(entry));
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
  } catch {
    return null;
  }
}

function resolved(target: string): string {
  try {
    return fs.realpathSync(target);
  } catch {
    return path.resolve(target);
  }
}

function isFile(target: string): boolean {
  try {
    return path.isAbsolute(target) && fs.statSync(target).isFile();
  } catch {
    return false;
  }
}

function isExecutable(target: string): boolean {
  try {
    fs.accessSync(target, fs.constants.X_OK);
    return isFile(target);
  } catch {
    return false;
  }
}
