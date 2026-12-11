/**
 * Which hosts a team may reach when its network is limited. The team connects
 * to nothing but the app's proxy (and the app's own API), so names are looked
 * up outside the sandbox and no program in it needs DNS.
 */

const HOST = /^\.?([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

/** `example.com` is that host only; `.example.com` is every host under it. */
export function parseAllowedHosts(value: string): string[] {
  const hosts = value
    .split(/[\s,]+/)
    .map((entry) => entry.toLowerCase())
    .filter(Boolean);
  const invalid = hosts.find((host) => !HOST.test(host));
  if (invalid) throw new Error(`"${invalid}" is not a host name the team sandbox can allow`);
  return hosts;
}

export function isHostAllowed(host: string, allowed: readonly string[]): boolean {
  const name = host.toLowerCase().replace(/\.$/, '');
  if (!HOST.test(name) || name.startsWith('.')) return false;
  return allowed.some((rule) => (rule.startsWith('.') ? name.endsWith(rule) : name === rule));
}

/** What the launcher and the runtime need so the proxy is the only way out. */
export function limitedNetwork(
  proxyPort: number,
  controlUrl: string | undefined
): { launcherArgs: string[]; env: Record<string, string> } {
  const controlPort = controlUrl ? /:(\d+)\/?$/.exec(controlUrl)?.[1] : undefined;
  const ports = [String(proxyPort), ...(controlPort ? [controlPort] : [])];
  const proxy = `http://127.0.0.1:${proxyPort}`;
  return {
    launcherArgs: ports.flatMap((port) => ['--net', `allow out tcp loopback port ${port}`]),
    env: {
      HTTPS_PROXY: proxy,
      https_proxy: proxy,
      NO_PROXY: '127.0.0.1,localhost',
      no_proxy: '127.0.0.1,localhost',
      NODE_USE_ENV_PROXY: '1',
    },
  };
}
