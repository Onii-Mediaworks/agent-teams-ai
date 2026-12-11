/**
 * What a team create or launch request arriving over HTTP (which includes the
 * MCP tools agents call) may ask for. Such a caller cannot turn approvals off or
 * add CLI flags that widen what a runtime may do. The desktop UI does not go
 * through this policy.
 *
 * An operator can lift the restriction by starting the app with
 * `AGENT_TEAMS_ALLOW_REMOTE_UNATTENDED_LAUNCH=1`.
 */
import { parseCliArgs } from '@shared/utils/cliArgsParser';

export const REMOTE_UNATTENDED_LAUNCH_ENV = 'AGENT_TEAMS_ALLOW_REMOTE_UNATTENDED_LAUNCH';

/** Extra CLI options that can only limit a run. Each takes one numeric value. */
const RESTRICTIVE_CLI_OPTIONS = new Set(['--max-turns', '--max-budget-usd']);

export class RemoteLaunchForbiddenError extends Error {
  readonly code = 'REMOTE_PERMISSION_ESCALATION_FORBIDDEN';
  readonly statusCode = 403;

  constructor(what: string) {
    super(
      `${what} is not allowed for requests over the HTTP or MCP API. ` +
        'Launch the team from the desktop app, or ask the operator to allow it.'
    );
    this.name = 'RemoteLaunchForbiddenError';
  }
}

export function isRemoteUnattendedLaunchAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[REMOTE_UNATTENDED_LAUNCH_ENV] === '1';
}

function onlyRestrictiveCliArgs(raw: string): boolean {
  const tokens = parseCliArgs(raw);
  for (let index = 0; index < tokens.length; index += 1) {
    const [option, inlineValue] = tokens[index].split(/=(.*)/s, 2);
    if (!RESTRICTIVE_CLI_OPTIONS.has(option)) return false;
    const value = inlineValue ?? tokens[++index];
    if (value === undefined || !/^\d+(\.\d+)?$/.test(value)) return false;
  }
  return true;
}

function assertAllowed(skipPermissions: unknown, extraCliArgs: unknown): void {
  if (skipPermissions === true) {
    throw new RemoteLaunchForbiddenError('skipPermissions: true');
  }
  if (typeof extraCliArgs === 'string' && !onlyRestrictiveCliArgs(extraCliArgs)) {
    throw new RemoteLaunchForbiddenError(
      `extraCliArgs other than ${[...RESTRICTIVE_CLI_OPTIONS].join(' and ')}`
    );
  }
}

/** Refuses a request body that asks for more than a remote caller may. */
export function assertRemoteLaunchBodyAllowed(
  body: unknown,
  env: NodeJS.ProcessEnv = process.env
): void {
  if (isRemoteUnattendedLaunchAllowed(env) || !body || typeof body !== 'object') return;
  const { skipPermissions, extraCliArgs } = body as Record<string, unknown>;
  assertAllowed(skipPermissions, extraCliArgs);
}

/**
 * Applies the policy to a parsed request, which may have inherited settings from
 * a saved draft. An explicit `skipPermissions: true` in the caller's body is
 * refused by {@link assertRemoteLaunchBodyAllowed}; a saved or omitted value is
 * turned into manual approval here, because omitted means "skip" downstream.
 */
export function applyRemoteLaunchPolicy<
  T extends { skipPermissions?: boolean; extraCliArgs?: string },
>(request: T, env: NodeJS.ProcessEnv = process.env): T {
  if (isRemoteUnattendedLaunchAllowed(env)) return request;
  assertAllowed(undefined, request.extraCliArgs);
  return { ...request, skipPermissions: false };
}
