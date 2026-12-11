// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  buildTeamSandboxPolicy,
  sandboxFilesFor,
} from '../../../src/features/team-sandbox/core/domain/sandboxPolicy';
import {
  buildSwitchPolicy,
  toSwitchArgs,
} from '../../../src/features/team-sandbox/core/domain/switchPolicy';

const fixed = buildTeamSandboxPolicy({
  teamName: 'alpha',
  homeDir: '/home/op',
  claudeDir: '/home/op/.claude',
  appDataDir: '/home/op/.config/app',
  projectDir: '/home/op/work/shop',
  projectKey: '-home-op-work-shop',
  tempDir: '/tmp/agent-teams-sandbox-1000/alpha',
  programDirs: ['/usr/bin', '/home/op/.local/bin'],
  launchFiles: ['/tmp/spec.json'],
  extraRead: [],
  extraWrite: [],
});

const policy = buildSwitchPolicy({
  homeDir: '/home/op',
  claudeDir: '/home/op/.claude',
  appDataDir: '/home/op/.config/app',
  userId: 1000,
  sandboxFiles: sandboxFilesFor('/opt/app/sandbox/team-sandbox'),
  secretDirs: ['/home/op/.config/app/data/pipeline'],
  fixed,
});

describe('a switchable team sandbox', () => {
  it('protects the sandbox, the app and what runs later, idle or not', () => {
    expect(policy.protect).toEqual(
      expect.arrayContaining([
        '/opt/app/sandbox/team-sandbox',
        '/opt/app/sandbox/sbx-exec',
        '/opt/app/sandbox/libsbx_child.so',
        '/home/op/.config/app',
        '/home/op/.claude/settings.json',
        '/home/op/.bashrc',
        '/home/op/work/shop/.claude/settings.json',
      ])
    );
  });

  it('hides stored credentials and services that run programs outside', () => {
    expect(policy.hide).toEqual(
      expect.arrayContaining([
        '/home/op/.config/app/data/pipeline',
        '/run/user/1000/bus',
        '/run/docker.sock',
      ])
    );
  });

  it('takes away the home folder when active, keeping what the team works in', () => {
    expect(policy.restrictDeny).toContain('/home');
    expect(policy.restrictDeny).not.toContain('/home/op');
    expect(policy.restrictWrite).toContain('/home/op/work/shop');
    expect(policy.restrictRead).toContain('/home/op/.local/bin');
    expect(policy.restrictRead).toContain('/tmp/spec.json');
    expect([...policy.restrictRead, ...policy.restrictWrite]).not.toContain('/usr/bin');
  });

  it('tells the launcher it is switchable before anything else', () => {
    const args = toSwitchArgs(policy, '/data/switch/alpha', '/data/alpha.log');
    expect(args.slice(0, 2)).toEqual(['--switch', '/data/switch/alpha']);
    expect(args).toContain('--restrict-deny');
  });
});
