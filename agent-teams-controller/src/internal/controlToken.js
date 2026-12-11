// The app gives a sandboxed team a credential for its control API. It is only
// ever sent to this machine.
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

function controlTokenHeaders(baseUrl) {
  const token = (process.env.CLAUDE_TEAM_CONTROL_TOKEN || '').trim();
  if (!token) return {};
  let host;
  try {
    host = new URL(baseUrl).hostname;
  } catch {
    return {};
  }
  return LOOPBACK.has(host) ? { authorization: `Bearer ${token}` } : {};
}

module.exports = { controlTokenHeaders };
