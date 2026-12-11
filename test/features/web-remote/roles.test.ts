// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_WEB_UI_SETTINGS,
  parseWebUiSettings,
  webUiProblem,
} from '../../../src/features/web-remote/core/domain/authSettings';
import { permissionFor } from '../../../src/features/web-remote/core/domain/channelPermissions';
import { resolvePrincipal } from '../../../src/features/web-remote/core/domain/roles';

const assignments = { users: { ann: 'owner' }, groups: { staff: 'member' }, fallback: null };

describe('roles', () => {
  it('gives permissions by user and by group', () => {
    expect(resolvePrincipal({ name: 'ann' }, assignments, {})?.permissions.has('admin')).toBe(true);
    const bob = resolvePrincipal({ name: 'bob', groups: ['staff'] }, assignments, {});
    expect([...(bob?.permissions ?? [])]).toEqual(['view', 'work']);
  });

  it('refuses people no role covers, including odd names', () => {
    expect(resolvePrincipal({ name: 'eve' }, assignments, {})).toBeNull();
    expect(resolvePrincipal({ name: 'constructor' }, assignments, {})).toBeNull();
    expect(resolvePrincipal({ name: 'eve', groups: ['__proto__'] }, assignments, {})).toBeNull();
  });

  it('supports roles the owner defines', () => {
    const approver = resolvePrincipal(
      { name: 'cat' },
      { users: { cat: 'approver' }, groups: {}, fallback: null },
      { approver: ['view', 'approve'] }
    );
    expect([...(approver?.permissions ?? [])]).toEqual(['view', 'approve']);
  });
});

describe('permission needed by a channel', () => {
  it.each([
    ['team:getData', 'view'],
    ['team:list', 'view'],
    ['team:sendMessage', 'work'],
    ['team:toolApprovalRespond', 'approve'],
    ['team:toolApprovalSettings', 'operate'],
    ['team:launch', 'operate'],
    ['team:permanentlyDeleteTeam', 'admin'],
    ['config:update', 'admin'],
    ['token-usage:update-budget-settings', 'admin'],
    ['review-flow:set-defaults', 'admin'],
    ['something:new', 'admin'],
  ])('%s needs %s', (channel, permission) => {
    expect(permissionFor(channel)).toBe(permission);
  });
});

describe('web UI settings', () => {
  const on = { ...DEFAULT_WEB_UI_SETTINGS, enabled: true };

  it('requires no sign-in by default, because the web UI is off', () => {
    expect(DEFAULT_WEB_UI_SETTINGS.enabled).toBe(false);
  });

  it('asks for a sign-in method before turning on', () => {
    expect(webUiProblem(on)).toBe('Set up a way to sign in.');
    expect(webUiProblem({ ...on, localUsers: { ann: 'hash' } })).toBeNull();
  });

  it('allows no sign-in only on this computer', () => {
    expect(webUiProblem({ ...on, noSignIn: true })).toBeNull();
    expect(
      webUiProblem({ ...on, noSignIn: true, host: '0.0.0.0', allowedHosts: ['host'] })
    ).toContain('only be used from this computer');
    expect(webUiProblem({ ...on, noSignIn: true, allowedHosts: ['proxied'] })).not.toBeNull();
  });

  it('refuses unencrypted directories', () => {
    const settings = parseWebUiSettings({
      enabled: true,
      ldap: { url: 'ldap://directory.example', userDnTemplate: 'uid={user}' },
    });
    expect(webUiProblem(settings)).toContain('ldaps');
  });

  it('rejects roles it does not understand', () => {
    expect(() => parseWebUiSettings({ roles: { x: ['fly'] } })).toThrow('no permission');
  });
});
