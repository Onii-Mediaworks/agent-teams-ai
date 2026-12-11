/**
 * How long a provider CLI may take to answer a startup check. Its first run on a
 * busy machine or a slow network easily takes longer than a few seconds, and a
 * timeout here fails the team launch.
 *
 * Operators can set AGENT_TEAMS_PROVIDER_TIMEOUT_MS (1 s to 10 min).
 */
export const DEFAULT_PROVIDER_PROBE_TIMEOUT_MS = 20_000;

export function providerProbeTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.AGENT_TEAMS_PROVIDER_TIMEOUT_MS);
  return Number.isInteger(value) && value >= 1_000 && value <= 600_000
    ? value
    : DEFAULT_PROVIDER_PROBE_TIMEOUT_MS;
}
