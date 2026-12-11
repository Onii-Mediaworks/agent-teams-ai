// @vitest-environment node
import {
  buildTeamSandboxPolicy,
  containsPath,
  toLauncherArgs,
} from '@features/team-sandbox/core/domain/sandboxPolicy';
import { describe, expect, it } from 'vitest';

import type { TeamSandboxPolicyInput } from '@features/team-sandbox/core/domain/sandboxPolicy';

const input: TeamSandboxPolicyInput = {
  teamName: 'alpha',
  homeDir: '/home/u',
  claudeDir: '/home/u/.claude',
  appDataDir: '/home/u/.config/agent-teams',
  projectDir: '/home/u/work/project',
  projectKey: '-home-u-work-project',
  tempDir: '/tmp/agent-teams-sandbox-1000/alpha',
  programDirs: ['/home/u/.nvm/versions/node/v26/bin'],
  launchFiles: ['/tmp/spec/spec.json'],
  extraRead: [],
  extraWrite: [],
};

/** Whether any granted folder would let the team reach the path. */
const reaches = (granted: string[], target: string): boolean =>
  granted.some((entry) => containsPath(entry, target));

describe('team sandbox policy', () => {
  it('lets a team write its project and its own state', () => {
    const { write } = buildTeamSandboxPolicy(input);
    expect(reaches(write, '/home/u/work/project/src/a.ts')).toBe(true);
    expect(reaches(write, '/home/u/.claude/teams/alpha/config.json')).toBe(true);
    expect(reaches(write, '/home/u/.claude/tasks/alpha/1.json')).toBe(true);
  });

  it('keeps other teams, app data and the home folder out of reach', () => {
    const { read, write } = buildTeamSandboxPolicy(input);
    for (const target of [
      '/home/u/.claude/teams/beta/config.json',
      '/home/u/.claude/tasks/beta/1.json',
      '/home/u/.config/agent-teams/data/approvals/history.jsonl',
      '/home/u/.ssh/id_ed25519',
      '/home/u/work/another-project/secret',
    ]) {
      expect(reaches([...read, ...write], target), target).toBe(false);
    }
  });

  it('never lets a team write the settings that govern it', () => {
    const policy = buildTeamSandboxPolicy(input);
    expect(reaches(policy.write, '/home/u/.claude/settings.json')).toBe(false);
    expect(policy.protect).toContain('/home/u/work/project/.claude/settings.json');
    expect(policy.protect).toContain('/home/u/work/project/.claude/settings.local.json');
  });

  it('ignores a program folder that would open the home folder', () => {
    const { read } = buildTeamSandboxPolicy({ ...input, programDirs: ['/', '/home', '/home/u'] });
    expect(read).not.toContain('/');
    expect(read).not.toContain('/home');
    expect(read).not.toContain('/home/u');
  });

  it.each(['/', '/home/u', '/home/u/.claude/teams/beta', '/home/u/.config'])(
    'refuses to treat %s as a project',
    (projectDir) => {
      expect(() => buildTeamSandboxPolicy({ ...input, projectDir })).toThrow(/Cannot sandbox/);
    }
  );

  it.each(['', '..', '../beta', 'a/b'])('refuses the team name "%s"', (teamName) => {
    expect(() => buildTeamSandboxPolicy({ ...input, teamName })).toThrow(/Cannot sandbox/);
  });

  it('passes every grant to the launcher', () => {
    const args = toLauncherArgs(buildTeamSandboxPolicy(input), '/log');
    expect(args.join(' ')).toContain('--rw /home/u/work/project');
    expect(args.join(' ')).toContain('--protect /home/u/work/project/.claude/settings.json');
    expect(args.slice(-2)).toEqual(['--log', '/log']);
  });
});

describe('folders the operator adds', () => {
  it('opens them, and protects agent settings inside writable ones', () => {
    const { read, write, protect } = buildTeamSandboxPolicy({
      ...input,
      extraRead: ['/home/u/reference'],
      extraWrite: ['/home/u/work/library', '/home/u/.claude/teams/beta'],
    });
    expect(reaches(read, '/home/u/reference/a.md')).toBe(true);
    expect(reaches(write, '/home/u/work/library/a.ts')).toBe(true);
    expect(reaches(write, '/home/u/.claude/teams/beta/inboxes/lead.json')).toBe(true);
    expect(protect).toContain('/home/u/work/library/.claude/settings.json');
  });

  it.each([
    '/',
    '/home/u',
    '/home/u/.claude',
    '/home/u/.claude/settings.json',
    '/home/u/.claude/hooks/mine',
    '/home/u/.config/agent-teams/data',
    '/opt/sandbox',
    '/opt/sandbox/sbx-exec',
    '/opt/sandbox/libsbx_child.so',
  ])('never lets a team write %s', (folder) => {
    expect(() =>
      buildTeamSandboxPolicy({
        ...input,
        launcher: '/opt/sandbox/team-sandbox',
        extraWrite: [folder],
      })
    ).toThrow(/cannot let a team write/);
  });

  it('keeps the sandbox read-only even inside the project folder', () => {
    const bin = `${input.projectDir}/build/bin`;
    const { protect } = buildTeamSandboxPolicy({ ...input, launcher: `${bin}/team-sandbox` });
    expect(protect).toEqual(
      expect.arrayContaining([`${bin}/team-sandbox`, `${bin}/sbx-exec`, `${bin}/libsbx_child.so`])
    );
  });

  it('never shows a team the app data', () => {
    expect(() => buildTeamSandboxPolicy({ ...input, extraRead: ['/home/u'] })).toThrow(
      /app's own data/
    );
  });
});
