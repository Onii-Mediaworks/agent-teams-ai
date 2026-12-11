/**
 * A sandboxed team gets the environment it needs to work, without the other
 * credentials that happened to be in the app's own.
 */

/** Ways to ask a program outside the sandbox to act for you. */
const HANDLES = new Set([
  'SSH_AUTH_SOCK',
  'SSH_AGENT_PID',
  'GPG_AGENT_INFO',
  'DBUS_SESSION_BUS_ADDRESS',
  'XDG_RUNTIME_DIR',
  'KUBECONFIG',
  'DOCKER_HOST',
  'AGENT_TEAMS_WEB_UI_TOKEN_SHA256',
]);

const SECRET_NAME =
  /(TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|ACCESS_KEY(_ID)?|PRIVATE_KEY|CREDENTIALS?|COOKIE|_PAT|DATABASE_URL|CONNECTION_STRING)$/i;

/** The model providers' own variables, which the runtimes authenticate with. */
const PROVIDER = /^(ANTHROPIC|CLAUDE|OPENAI|CODEX|GEMINI|GOOGLE|OPENCODE|OPENROUTER)_/i;

export function teamEnvironment(
  env: Readonly<Record<string, string | undefined>>,
  keep: readonly string[]
): { env: Record<string, string | undefined>; removed: string[] } {
  const kept = new Set(keep);
  const removed = Object.keys(env)
    .filter(
      (name) =>
        !kept.has(name) && (HANDLES.has(name) || (SECRET_NAME.test(name) && !PROVIDER.test(name)))
    )
    .sort();
  const filtered = { ...env };
  for (const name of removed) delete filtered[name];
  return { env: filtered, removed };
}
