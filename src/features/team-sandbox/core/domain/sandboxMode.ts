/**
 * How a team's sandbox is set:
 *
 * - disabled: no sandbox. It cannot be added to a team that is running.
 * - idle: sandboxed but unrestricted, apart from the sandbox's own files and
 *   the ways of getting round it. Can be made active while the team runs.
 * - active: restricted to what the team needs. Can be made idle while it runs.
 *
 * Kept in `sandbox/modes.json` in the app's data folder:
 *
 *   { "teams": { "backend": "idle" } }
 */
export const SANDBOX_MODES = ['disabled', 'idle', 'active'] as const;

export type SandboxMode = (typeof SANDBOX_MODES)[number];

export function isSandboxMode(value: unknown): value is SandboxMode {
  return SANDBOX_MODES.includes(value as SandboxMode);
}

/** The team's own setting, or null when it has none. Throws on anything it does not understand. */
export function modeForTeam(settings: unknown, teamName: string): SandboxMode | null {
  const teams = parseModes(settings);
  return Object.prototype.hasOwnProperty.call(teams, teamName) ? teams[teamName] : null;
}

export function parseModes(settings: unknown): Record<string, SandboxMode> {
  const root = record(settings, 'the file');
  const stray = Object.keys(root).find((key) => key !== 'teams');
  if (stray) throw new Error(`"${stray}" is not a setting`);
  const teams = record(root.teams ?? {}, '"teams"');
  for (const [name, mode] of Object.entries(teams)) {
    if (!isSandboxMode(mode)) {
      throw new Error(`team "${name}" must be one of ${SANDBOX_MODES.join(', ')}`);
    }
  }
  return teams as Record<string, SandboxMode>;
}

/** How a team that is running was started. "fixed" is the sandbox that cannot be switched. */
export type LaunchKind = 'disabled' | 'fixed' | 'switchable';

export type SandboxBlock = 'running-without' | 'running-with' | 'restart-needed' | 'network-limit';

export interface SandboxState {
  mode: SandboxMode;
  running: boolean;
  /** Unknown for a running team this app did not see start. */
  launched?: LaunchKind;
  networkLimited: boolean;
}

/** The modes the team cannot be given right now, and why. */
export function blockedModes(state: SandboxState): Partial<Record<SandboxMode, SandboxBlock>> {
  const blocked: Partial<Record<SandboxMode, SandboxBlock>> = {};
  for (const mode of SANDBOX_MODES) {
    if (mode === state.mode) continue;
    const why = blockFor(mode, state);
    if (why) blocked[mode] = why;
  }
  return blocked;
}

function blockFor(mode: SandboxMode, state: SandboxState): SandboxBlock | null {
  if (mode === 'idle' && state.networkLimited) return 'network-limit';
  if (!state.running) return null;
  if (state.launched === 'disabled') return 'running-without';
  if (state.launched !== 'switchable') return 'restart-needed';
  return mode === 'disabled' ? 'running-with' : null;
}

function record(value: unknown, where: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${where} must be an object`);
  }
  return value as Record<string, unknown>;
}
