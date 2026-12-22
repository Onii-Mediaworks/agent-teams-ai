/**
 * Resolves the application icon path for native notifications and windows.
 *
 * On macOS the signed bundle provides the icon automatically,
 * so this is primarily needed for Windows and Linux.
 */

import { existsSync } from 'fs';
import { join } from 'path';

let cachedPath: string | undefined;
let resolved = false;

/**
 * Returns the absolute path to the app icon (PNG), or undefined if not found.
 * Result is cached after the first call.
 */
function findIconPath(filename: string): string | undefined {
  const packagedResourcesPath = process.resourcesPath?.trim();
  const isDev = process.env.NODE_ENV === 'development';
  const candidates = isDev
    ? [join(process.cwd(), 'resources', filename)]
    : [
        ...(packagedResourcesPath ? [join(packagedResourcesPath, 'resources', filename)] : []),
        join(__dirname, '../../resources', filename),
      ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

export function getAppIconPath(): string | undefined {
  if (resolved) return cachedPath;
  cachedPath = findIconPath('icon.png');
  resolved = true;
  return cachedPath;
}

export function getTrayIconPath(): string | undefined {
  return findIconPath(process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png');
}
