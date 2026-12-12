import { execFile } from 'node:child_process';

/** Command line of a process via `ps`; null where that is not possible (Windows) or it failed. */
export function readProcessCommand(pid: number): Promise<string | null> {
  if (process.platform === 'win32' || !Number.isInteger(pid) || pid <= 0) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    execFile('ps', ['-p', String(pid), '-o', 'command='], { timeout: 3_000 }, (error, stdout) => {
      const command = error ? '' : stdout.trim();
      resolve(command || null);
    });
  });
}
