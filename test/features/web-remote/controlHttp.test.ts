// @vitest-environment node
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { InternalStorageWorkerCore } from '@features/internal-storage/main/infrastructure/worker/InternalStorageWorkerCore';
import { createApplicationCommandLedgerFeature } from '@features/application-command-ledger/main';
import { ArchivedTeamsStore, registerTeamLifecycleIpc } from '@features/team-lifecycle/main';
import { OWNER } from '@features/web-remote/core/domain/roles';
import { ApiTokenStore } from '@features/web-remote/main/infrastructure/apiTokenStore';
import { createWebRemoteServer } from '@features/web-remote/main/infrastructure/createWebRemoteServer';
import {
  type CapturableIpcMain,
  IpcRegistry,
} from '@features/web-remote/main/infrastructure/ipcRegistry';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { InProcessGateway } from '../internal-storage/helpers/InProcessGateway';
import Database from 'better-sqlite3-node';
import { createController } from 'agent-teams-controller';
import { SignIn } from '@features/web-remote/main/infrastructure/signIn';
import { SESSION_COOKIE } from '@features/web-remote/main/infrastructure/sessionAuth';

const { createWebControls } = createRequire(import.meta.url)(
  '../../../agent-teams-controller/src/webControls.js'
) as {
  createWebControls(options: {
    baseUrl: string;
    token: string;
    confirmActivation?: (quote: unknown) => boolean;
    fetch: (url: URL, init: RequestInit) => Promise<Response>;
  }): Record<string, (...args: unknown[]) => Promise<unknown>>;
};

describe('controller through authenticated HTTP to desktop handlers', () => {
  const registry = new IpcRegistry();
  const ipc: CapturableIpcMain = {
    handle: vi.fn(),
    on: vi.fn(),
    removeHandler: vi.fn(),
    removeAllListeners: vi.fn(),
  };
  registry.capture(ipc);
  const signIn = new SignIn({});
  let core: InternalStorageWorkerCore;
  let runner: ReturnType<typeof createApplicationCommandLedgerFeature>['runner'];
  function openLedger(): void {
    core = new InternalStorageWorkerCore({
      databasePath: join(dir, 'storage', 'fixture.db'),
      createDatabase: (path) => new Database(path),
    });
    runner = createApplicationCommandLedgerFeature({
      storageGateway: new InProcessGateway(core),
    }).runner;
  }
  let durable = true;
  const checkStorage = vi.fn(() => Promise.resolve(durable));
  let dir: string;
  let server: Awaited<ReturnType<typeof createWebRemoteServer>>;
  let tokens: ApiTokenStore;
  const client = (token: string, confirmActivation?: (quote: unknown) => boolean) =>
    createWebControls({
      baseUrl: 'https://localhost',
      token,
      confirmActivation,
      fetch: async (url, init) => {
        const result = await server.app.inject({
          method: init.method as 'GET' | 'POST',
          url: url.pathname + url.search,
          headers: init.headers as Record<string, string>,
          payload: init.body as string | undefined,
        });
        return new Response(result.body, { status: result.statusCode });
      },
    });
  async function issue(scopes: string[]) {
    return client(
      (await tokens.create({ name: 'same-label', scopes, expiresInDays: null }, OWNER('test')))
        .secret
    );
  }
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'control-http-'));
    openLedger();
    tokens = new ApiTokenStore(join(dir, 'tokens.json'));
    server = await createWebRemoteServer({
      config: { host: '127.0.0.1', port: 0, allowedHosts: [] },
      registry,
      signIn,
      rendererDir: dir,
      log: vi.fn(),
      apiTokens: tokens,
      writer: () => ({ runner, isDurable: checkStorage }),
    });
  });
  afterAll(async () => {
    await server?.app.close();
    core?.close();
    await rm(dir, { recursive: true, force: true });
  });
  it('enforces credential scopes before dispatch and isolates replay by credential ID', async () => {
    const pause = vi.fn(() => ({ ok: true }));
    ipc.handle('teamControls:pause', pause);
    ipc.handle('teamControls:status', () => ({ running: true }));
    const reader = await issue(['read']);
    const writer = await issue(['teams:operate']);
    await expect(reader.getControls('alpha')).resolves.toEqual({ running: true });
    await expect(reader.pauseTeam('alpha', 'one')).rejects.toMatchObject({ status: 403 });
    await expect(writer.getControls('alpha')).rejects.toMatchObject({ status: 403 });
    expect(pause).not.toHaveBeenCalled();
    const result = await writer.pauseTeam('alpha', 'one');
    expect(result).toMatchObject({ ok: true, receipt: { commandId: 'one' } });
    await expect(writer.pauseTeam('alpha', 'one')).resolves.toEqual(result);
    await expect(writer.pauseTeam('beta', 'one')).rejects.toMatchObject({
      code: 'idempotency_conflict',
    });
    await expect(writer.getOperation('one')).resolves.toMatchObject({
      status: 'completed',
      ok: true,
      receipt: { commandId: 'one' },
    });
    await expect(reader.getOperation('one')).rejects.toMatchObject({ status: 404 });
    await expect((await issue(['teams:operate'])).getOperation('one')).rejects.toMatchObject({
      status: 404,
    });
    expect(pause).toHaveBeenCalledTimes(1);
    await (await issue(['teams:operate'])).pauseTeam('alpha', 'one');
    expect(pause).toHaveBeenCalledTimes(2);
  });
  it('maps every lifecycle action and validates limits before execution', async () => {
    const actor = await issue(['read', 'teams:operate']);
    const limit = vi.fn(() => ({ ok: true }));
    ipc.handle('teamControls:setLimit', limit);
    await expect(actor.setRunLimit('alpha', 1, 'limit')).rejects.toMatchObject({ status: 400 });
    expect(limit).not.toHaveBeenCalled();
    await actor.setRunLimit('alpha', 30, 'limit');
    await actor.setRunLimit('alpha', null, 'clear');
    expect(limit).toHaveBeenLastCalledWith(expect.anything(), 'alpha', null);
    for (const [method, channel] of [
      ['resumeTeam', 'teamControls:resume'],
      ['stopTeam', 'teamControls:stop'],
      ['stopLeftovers', 'leftoverRuns:stop'],
    ]) {
      const handler = vi.fn(() => ({ ok: true, stopped: [123] }));
      ipc.handle(channel, handler);
      await actor[method]('alpha', method);
      expect(handler).toHaveBeenCalledWith(expect.anything(), 'alpha');
    }
    ipc.handle('leftoverRuns:list', () => []);
    ipc.handle('teamLifecycle:listArchived', () => ['beta']);
    ipc.handle('teamLifecycle:setArchived', (_e, _team, archive) => ({
      ok: !archive,
      error: 'sensitive',
    }));
    await expect(actor.listLeftovers()).resolves.toEqual([]);
    await expect(actor.listArchived()).resolves.toEqual(['beta']);
    await expect(actor.setArchived('alpha', true, 'archive')).rejects.toMatchObject({
      code: 'action_refused',
    });
    await expect(actor.setArchived('beta', false, 'restore')).resolves.toMatchObject({ ok: true });
  });
  it('passes schedule arguments, enforces manual approval and limits returned write data', async () => {
    const confirmActivation = vi.fn(() => true);
    const actor = client(
      (
        await tokens.create(
          { name: 'scheduler', scopes: ['read', 'teams:operate'], expiresInDays: null },
          OWNER('test')
        )
      ).secret,
      confirmActivation
    );
    const handler = vi.fn(() => ({ success: true, data: { id: 's1', prompt: 'private' } }));
    for (const verb of [
      'list',
      'get',
      'create',
      'update',
      'delete',
      'pause',
      'resume',
      'triggerNow',
      'getRuns',
      'getRunLogs',
    ])
      ipc.handle('schedule:' + verb, handler);
    const input = {
      teamName: 'alpha',
      cronExpression: '0 9 * * *',
      timezone: 'UTC',
      launchConfig: { cwd: '/work', prompt: 'private' },
    };
    await expect(
      actor.createSchedule(
        { ...input, launchConfig: { ...input.launchConfig, skipPermissions: true } },
        'create'
      )
    ).rejects.toMatchObject({ status: 400 });
    expect(handler).not.toHaveBeenCalled();
    const created = await actor.createSchedule(input, 'create');
    expect(created).toMatchObject({ id: 's1' });
    expect(JSON.stringify(created)).not.toContain('private');
    expect(handler).toHaveBeenLastCalledWith(expect.anything(), {
      ...input,
      launchConfig: { ...input.launchConfig, skipPermissions: false },
    });
    const timestamp = '2026-12-13T10:00:00Z';
    await actor.updateSchedule('s1', { label: 'daily' }, timestamp, 'update');
    expect(handler).toHaveBeenLastCalledWith(
      expect.anything(),
      's1',
      { label: 'daily' },
      timestamp
    );
    await actor.listSchedules();
    expect(await actor.getSchedule('s1')).toEqual({ id: 's1' });
    await actor.listRuns('s1', { offset: 10, limit: 20 });
    expect(handler).toHaveBeenLastCalledWith(expect.anything(), 's1', { offset: 10, limit: 20 });
    expect(await actor.getRunLogs('s1', 'r1')).toMatchObject({ redacted: true });
    expect(handler).toHaveBeenLastCalledWith(expect.anything(), 's1', 'r1');
    for (const method of ['pauseSchedule', 'resumeSchedule', 'triggerSchedule'])
      await actor[method]('s1', method);
    expect(confirmActivation).toHaveBeenCalledTimes(4);
    expect(handler).toHaveBeenCalledTimes(15);
  });
  it('does not execute writes without durable storage', async () => {
    const actor = await issue(['teams:operate']);
    const handler = vi.fn();
    ipc.handle('teamControls:stop', handler);
    durable = false;
    try {
      await expect(actor.stopTeam('alpha', 'stop')).rejects.toMatchObject({
        code: 'ledger_unavailable',
      });
    } finally {
      durable = true;
    }
    expect(handler).not.toHaveBeenCalled();
  });
  it('round trips through the actual archive service and persists to a synthetic profile', async () => {
    const path = join(dir, 'archive.json');
    const store = new ArchivedTeamsStore();
    store.persistTo(path);
    registerTeamLifecycleIpc(ipc as unknown as Parameters<typeof registerTeamLifecycleIpc>[0], {
      store,
      isTeamAlive: (name) => name === 'busy',
      teamExists: (name) => Promise.resolve(name === 'alpha'),
    });
    const actor = await issue(['read', 'teams:operate']);
    await expect(actor.setArchived('busy', true, 'busy')).rejects.toMatchObject({
      code: 'action_refused',
    });
    await actor.setArchived('alpha', true, 'store');
    const reopened = new ArchivedTeamsStore();
    reopened.persistTo(path);
    expect(reopened.list()).toEqual(['alpha']);
    await actor.setArchived('alpha', false, 'undo');
    await expect(actor.listArchived()).resolves.toEqual([]);
  });

  it('keeps work separate from run controls and dispatches each task or message call once', async () => {
    const actor = await issue(['work', 'read']);
    const operator = await issue(['teams:operate']);
    const calls = [
      ['listTasks', 'getAllTasks', []],
      ['listDeletedTasks', 'getDeletedTasks', ['alpha']],
      ['getTask', 'getTask', ['alpha', 't1']],
      ['taskActivity', 'getTaskActivity', ['alpha', 't1']],
      [
        'createTask',
        'createTask',
        ['alpha', { subject: 'work', owner: 'dev', blockedBy: ['b1'] }],
        ['alpha', { subject: 'work', owner: 'dev', blockedBy: ['b1'], notifyOwner: false }],
      ],
      ['updateTask', 'updateTaskFields', ['alpha', 't1', { subject: 'edit' }]],
      ['setTaskStatus', 'updateTaskStatus', ['alpha', 't1', 'completed']],
      ['setTaskOwner', 'updateTaskOwner', ['alpha', 't1', null]],
      ['startTask', 'startTask', ['alpha', 't1']],
      ['requestReview', 'requestReview', ['alpha', 't1']],
      ['deleteTask', 'softDeleteTask', ['alpha', 't1']],
      ['restoreTask', 'restoreTask', ['alpha', 't1']],
      ['addRelationship', 'addTaskRelationship', ['alpha', 't1', 'b1', 'blocks']],
      ['removeRelationship', 'removeTaskRelationship', ['alpha', 't1', 'b1', 'blocks']],
      ['comment', 'addTaskComment', ['alpha', 't1', 'update'], ['alpha', 't1', { text: 'update' }]],
      [
        'sendMessage',
        'sendMessage',
        ['alpha', 'dev', 'message'],
        ['alpha', { member: 'dev', text: 'message' }],
      ],
      ['listMessages', 'getMessagesPage', ['alpha', { limit: 20, cursor: 'after' }]],
      ['memberActivity', 'getMemberActivityMeta', ['alpha']],
      ['memberStats', 'getMemberStats', ['alpha', 'dev']],
    ] as const;
    await expect(operator.createTask('alpha', { subject: 'test' }, 'no')).rejects.toMatchObject({
      status: 403,
    });
    await expect(actor.pauseTeam('alpha', 'no')).rejects.toMatchObject({ status: 403 });
    for (const [method, channel, args, expected] of calls) {
      const handler = vi.fn(() => ({ success: true, data: { id: 't1' } }));
      ipc.handle('team:' + channel, handler);
      const read = channel.startsWith('get');
      const params = read ? args : [...args, method];
      await actor[method](...params);
      if (!read) await actor[method](...params);
      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(expect.anything(), ...(expected ?? args));
    }
  });
  it('recovers a synthetic offline task ID after reopening SQLite without repeating dispatch', async () => {
    const claudeDir = join(dir, 'fixture');
    const teamName = 'alpha';
    await mkdir(join(claudeDir, 'teams', teamName), { recursive: true });
    await mkdir(join(claudeDir, 'tasks', teamName), { recursive: true });
    await writeFile(
      join(claudeDir, 'teams', teamName, 'config.json'),
      JSON.stringify({ name: teamName, members: [{ name: 'lead', role: 'team-lead' }] })
    );
    const { taskBoard } = createController({ teamName, claudeDir });
    const dispatch = vi.fn((_event: unknown, name: unknown, input: unknown) => {
      expect(name).toBe(teamName);
      expect(input).toMatchObject({ notifyOwner: false });
      return {
        success: true,
        data: taskBoard.createTask({ ...(input as Record<string, unknown>), createdBy: 'user' }),
      };
    });
    ipc.handle('team:createTask', dispatch);
    const actor = await issue(['work']);
    const payload = { subject: 'Check an offline fixture', description: 'synthetic input' };
    const first = await actor.createTask(teamName, payload, 'intent-1');
    expect(first).toMatchObject({ ok: true, id: expect.any(String) });
    core.close();
    openLedger();
    const recovered = await actor.getOperation('intent-1');
    expect(recovered).toMatchObject({ ...(first as object), status: 'completed' });
    expect(JSON.stringify(recovered)).not.toContain('synthetic input');
    expect(await actor.createTask(teamName, payload, 'intent-1')).toEqual(first);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(taskBoard.listTasks()).toHaveLength(1);
  });
  it('binds reads and writes to one team and denies global and unstructured access', async () => {
    const pause = vi.fn(() => ({ ok: true }));
    ipc.handle('teamControls:pause', pause);
    ipc.handle('teamControls:status', () => ({ running: true }));
    const { secret } = await tokens.create(
      {
        kind: 'machine',
        name: 'worker',
        teamName: 'alpha',
        scopes: ['read', 'teams:operate'],
        expiresInDays: null,
      },
      OWNER('test')
    );
    const actor = client(secret);
    await expect(actor.getActor()).resolves.toMatchObject({
      kind: 'machine',
      teamName: 'alpha',
      scopes: ['read', 'teams:operate'],
      humanOnlyOperations: false,
    });
    await expect(actor.getControls('alpha')).resolves.toEqual({ running: true });
    await expect(actor.getControls('beta')).rejects.toMatchObject({ status: 403 });
    await expect(actor.pauseTeam('beta', 'outside')).rejects.toMatchObject({ status: 403 });
    await expect(actor.pauseTeam('alpha', 'inside')).resolves.toMatchObject({ ok: true });
    expect(pause).toHaveBeenCalledOnce();
    const headers = { authorization: 'Bearer ' + secret };
    for (const url of [
      '/api/teams',
      '/api/tasks',
      '/api/schedules',
      '/api/config',
      '/web-remote/events?client=abcdefgh',
    ]) {
      expect((await server.app.inject({ url, headers })).statusCode, url).toBe(403);
    }
    await expect(
      tokens.create(
        {
          kind: 'machine',
          name: 'invalid',
          teamName: 'alpha',
          scopes: ['admin:other'],
          expiresInDays: null,
        },
        OWNER('test')
      )
    ).rejects.toThrow();
  });
  it('rechecks a revoked credential between admission and write dispatch', async () => {
    const pause = vi.fn(() => ({ ok: true }));
    ipc.handle('teamControls:pause', pause);
    const owner = OWNER('operator');
    const { token, secret } = await tokens.create(
      { name: 'temporary', scopes: ['teams:operate'], expiresInDays: null },
      owner
    );
    checkStorage.mockImplementationOnce(async () => {
      await tokens.revoke(token.id, owner);
      return true;
    });
    await expect(client(secret).pauseTeam('alpha', 'revoked')).rejects.toMatchObject({
      status: 403,
    });
    expect(pause).not.toHaveBeenCalled();
  });
  it('quotes planner turns for machine keys and named operators', async () => {
    const handler = vi.fn(() => ({ ok: true, answer: 'Ready' }));
    ipc.handle('teamSetup:draft', handler);
    const call = (headers: Record<string, string>) =>
      server.app.inject({
        method: 'POST',
        url: '/web-remote/invoke',
        headers: { ...headers, 'x-web-remote-client': 'planner-12345' },
        payload: { channel: 'teamSetup:draft', args: [{ goal: 'Plan', providerId: 'codex' }] },
      });
    const { secret } = await tokens.create(
      { name: 'service', scopes: ['teams:operate'], expiresInDays: null },
      OWNER('test')
    );
    expect((await call({ authorization: 'Bearer ' + secret })).statusCode).toBe(428);
    for (const source of ['bootstrap', 'loopback', 'external'] as const) {
      const session = signIn.sessions.start({ ...OWNER('operator'), source });
      if (session.status !== 'ok') throw Error('session missing');
      expect((await call({ cookie: SESSION_COOKIE + '=' + session.sessionId })).statusCode).toBe(
        source === 'external' ? 428 : 403
      );
    }
    expect(handler).not.toHaveBeenCalled();
  });
  it('requires admin:other or a human approver and exact confirmation for schedule removal', async () => {
    const handler = vi.fn(() => ({ success: true }));
    ipc.handle('schedule:delete', handler);
    const { secret } = await tokens.create(
      { name: 'operator', scopes: ['teams:operate'], expiresInDays: null },
      OWNER('owner')
    );
    const session = signIn.sessions.start(OWNER('operator'));
    if (session.status !== 'ok') throw new Error('Missing test session');
    const remove = (headers: Record<string, string>, confirmScheduleId: string) =>
      server.app.inject({
        method: 'POST',
        url: '/api/schedules/s1/delete',
        headers: { ...headers, 'idempotency-key': 'remove' },
        payload: { confirmScheduleId },
      });
    expect((await remove({ authorization: 'Bearer ' + secret }, 's1')).statusCode).toBe(403);
    const headers = { cookie: SESSION_COOKIE + '=' + session.sessionId };
    expect((await remove(headers, 's2')).statusCode).toBe(400);
    expect(handler).not.toHaveBeenCalled();
    expect((await remove(headers, 's1')).statusCode).toBe(200);
    const machine = await issue(['admin:other']);
    await expect(machine.deleteSchedule('s2', 's2', 'remove2')).resolves.toMatchObject({
      ok: true,
    });
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('binds one-use confirmations to the caller, request and current provider route', async () => {
    const handler = vi.fn(() => ({ ok: true }));
    ipc.handle('teamSetup:draft', handler);
    const status = {
      providerId: 'codex',
      authenticated: true,
      verificationState: 'verified',
      authMethod: 'api_key',
      defaultModel: 'm',
      modelCatalog: {
        providerId: 'codex',
        status: 'ready',
        staleAt: new Date(Date.now() + 600000).toISOString(),
        models: [{ id: 'm', launchModel: 'm', metadata: { free: false } }],
      },
    };
    ipc.handle('cliInstaller:getProviderStatus', () => ({ success: true, data: status }));
    const mint = async () =>
      (
        await tokens.create(
          { name: 'planner', scopes: ['teams:operate'], expiresInDays: null },
          OWNER('test')
        )
      ).secret;
    const key = await mint();
    const send = (secret: string, quote?: string, goal = 'plan') =>
      server.app.inject({
        method: 'POST',
        url: '/web-remote/invoke',
        headers: {
          'x-web-remote-client': 'planner-12345',
          authorization: 'Bearer ' + secret,
          ...(quote ? { 'x-activation-confirmation': quote } : {}),
        },
        payload: { channel: 'teamSetup:draft', args: [{ goal, providerId: 'codex' }] },
      });
    const first = await send(key);
    expect(first.statusCode).toBe(428);
    expect(first.json()).toMatchObject({
      keyType: 'machine',
      models: [{ model: 'm', billing: 'api' }],
    });
    const quote = first.json().confirmationId;
    expect((await send(await mint(), quote)).statusCode).toBe(428);
    expect((await send(key, quote, 'different')).statusCode).toBe(428);
    status.defaultModel = 'changed';
    expect((await send(key, quote)).statusCode).toBe(428);
    status.defaultModel = 'm';
    expect(handler).not.toHaveBeenCalled();
    expect((await send(key, quote)).statusCode).toBe(200);
    expect((await send(key, quote)).statusCode).toBe(428);
    status.authMethod = 'chatgpt';
    expect((await send(key)).statusCode).toBe(200);
    status.authMethod = 'api_key';
    status.modelCatalog.models[0].metadata.free = true;
    expect((await send(key)).statusCode).toBe(200);
    status.modelCatalog.status = 'stale';
    expect((await send(key)).statusCode).toBe(428);
    status.verificationState = 'unknown';
    expect((await send(key)).json().models[0].billing).toBe('unknown');
    expect(handler).toHaveBeenCalledTimes(3);
  });
});
