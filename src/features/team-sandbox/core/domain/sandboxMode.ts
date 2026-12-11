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

/** Why the mode cannot change right now, or null when it can. */
export function modeChangeProblem(
  from: SandboxMode,
  to: SandboxMode,
  running: boolean
): string | null {
  if (!running || from === to) return null;
  if (from === 'disabled') {
    return 'This team was started without a sandbox. Stop it to add one.';
  }
  if (to === 'disabled') {
    return 'The sandbox cannot be removed while the team is running. Stop the team first.';
  }
  return null;
}

function record(value: unknown, where: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${where} must be an object`);
  }
  return value as Record<string, unknown>;
}
