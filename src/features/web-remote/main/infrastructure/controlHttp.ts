import { createHash } from 'node:crypto';

import {
  ApplicationCommandFailureKind,
  ApplicationCommandLedgerError,
  ApplicationCommandLedgerErrorCode,
  type ApplicationCommandRunner,
} from '@features/application-command-ledger';

import { permissionFor, scopeForChannel } from '../../core/domain/channelPermissions';

import { controlCalls, identifier, InvalidCall, object, RefusedCall, unwrap } from './controlCalls';
import { createRemoteSender, type IpcRegistry } from './ipcRegistry';

import type { ActivationGate } from './activation';
import type { Principal } from '../../core/domain/roles';
import type { FastifyInstance, FastifyRequest } from 'fastify';

export interface ControlWriter {
  runner: ApplicationCommandRunner;
  isDurable(): Promise<boolean>;
}

interface Dependencies {
  activation: ActivationGate;
  registry: IpcRegistry;
  current(request: FastifyRequest): Principal | undefined;
  noSignIn?: boolean;
  principalOf(request: FastifyRequest): Principal | undefined;
  writer?: () => ControlWriter | undefined;
}

function scope(actor: Principal): string {
  if (actor.viaToken && !actor.tokenId) throw new RefusedCall();
  return createHash('sha256')
    .update(
      actor.viaToken
        ? 'token:' + actor.tokenId
        : 'person:' + (actor.source ?? 'session') + ':' + actor.name
    )
    .digest('hex');
}

function resultOf(channel: string, value: unknown): { ok: boolean; id?: string; stopped?: number } {
  if (channel.startsWith('schedule:') || channel.startsWith('team:')) {
    const data = unwrap(channel, value);
    if (
      data &&
      typeof data === 'object' &&
      'messageId' in data &&
      typeof data.messageId === 'string'
    )
      return { ok: true, id: data.messageId };
    if (data && typeof data === 'object' && 'id' in data && typeof data.id === 'string')
      return { ok: true, id: data.id };
    return { ok: true };
  }
  const response = object(value);
  if (channel === 'leftoverRuns:stop' && Array.isArray(response.stopped))
    return { ok: true, stopped: response.stopped.length };
  if (response.ok !== true) throw new RefusedCall();
  return { ok: true };
}

/** Only return operational metadata. Saved prompts, raw output and failure text stay local. */
function readProjection(channel: string, data: unknown): unknown {
  if (!channel.startsWith('schedule:')) return data;
  if (Array.isArray(data)) return data.map((item) => readProjection(channel, item));
  const row = object(data);
  if (channel === 'schedule:getRunLogs') {
    const length = (value: unknown): number =>
      typeof value === 'string' ? Buffer.byteLength(value) : 0;
    return { stdoutBytes: length(row.stdout), stderrBytes: length(row.stderr), redacted: true };
  }
  const allowed = [
    'id',
    'scheduleId',
    'teamName',
    'executionMode',
    'targetMember',
    'taskFirst',
    'status',
    'cronExpression',
    'timezone',
    'warmUpMinutes',
    'maxConsecutiveFailures',
    'consecutiveFailures',
    'maxTurns',
    'maxBudgetUsd',
    'createdAt',
    'updatedAt',
    'lastRunAt',
    'nextRunAt',
    'scheduledFor',
    'startedAt',
    'completedAt',
    'durationMs',
    'exitCode',
    'retryCount',
    'linkedTaskId',
    'executionTeamName',
  ];
  return Object.fromEntries(Object.entries(row).filter(([key]) => allowed.includes(key)));
}

function authorized(
  actor: Principal,
  channel: string,
  write: boolean,
  noSignIn?: boolean
): boolean {
  if (
    channel === 'schedule:delete' &&
    !actor.scopes &&
    (actor.viaToken ||
      noSignIn ||
      actor.source === 'bootstrap' ||
      actor.source === 'loopback' ||
      !actor.permissions.has('approve'))
  )
    return false;
  const bridged = channel.startsWith('team:') || channel.startsWith('schedule:');
  if (actor.scopes) {
    const needed = bridged ? scopeForChannel(channel) : write ? 'teams:operate' : 'read';
    return needed !== 'deny' && actor.scopes.has(needed);
  }
  return actor.permissions.has(bridged ? permissionFor(channel) : write ? 'operate' : 'view');
}

function registerLookup(app: FastifyInstance, deps: Dependencies): void {
  app.get<{ Params: { commandId: string } }>(
    '/api/app/operations/:commandId',
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const actor = deps.principalOf(request);
      if (!actor) return reply.code(403).send({ code: 'permission_denied' });
      try {
        const commandId = identifier(request.params.commandId);
        const writer = deps.writer?.();
        if (!writer || !(await writer.isDurable()))
          return reply.code(503).send({ code: 'ledger_unavailable' });
        const found = await writer.runner.lookup({
          namespace: 'web-control',
          scopeKey: scope(actor),
          commandId,
        });
        if (
          !found ||
          !controlCalls.some((call) => call.write && call.channel === found.record.operation) ||
          !authorized(actor, found.record.operation, true, deps.noSignIn)
        )
          return reply.code(404).send({ code: 'not_found' });
        const { operation, status, startedAt, completedAt } = found.record;
        const result = found.result === undefined ? undefined : object(found.result);
        return {
          receipt: { commandId, operation, completedAt },
          status,
          startedAt,
          ...(result
            ? {
                ok: result.ok === true,
                ...(typeof result.id === 'string' ? { id: result.id } : {}),
                ...(typeof result.stopped === 'number' ? { stopped: result.stopped } : {}),
                ...(typeof result.code === 'string' ? { code: result.code } : {}),
              }
            : {}),
        };
      } catch (error) {
        if (error instanceof InvalidCall) return reply.code(400).send({ code: 'invalid_input' });
        return reply.code(503).send({ code: 'outcome_unconfirmed' });
      }
    }
  );
}

export function registerControlCalls(app: FastifyInstance, deps: Dependencies): void {
  registerLookup(app, deps);
  const sender = createRemoteSender(() => undefined);
  for (const call of controlCalls) {
    app.route({
      method: call.write ? 'POST' : 'GET',
      url: call.path,
      async handler(request, reply) {
        reply.header('Cache-Control', 'no-store');
        const actor = deps.principalOf(request);
        if (!actor || !authorized(actor, call.channel, !!call.write, deps.noSignIn))
          return reply.code(403).send({ code: 'permission_denied' });
        try {
          const params = object(request.params ?? {});
          if (
            actor.teamName &&
            (!call.path.startsWith('/api/teams/:teamName/') || params.teamName !== actor.teamName)
          )
            return reply.code(403).send({ code: 'team_out_of_scope' });
          const query = object(request.query ?? {});
          const body = request.body === undefined ? {} : object(request.body);
          if (Object.keys(body).some((key) => !call.fields?.includes(key))) throw new InvalidCall();
          const args = call.args({ params, query, body });
          if (!deps.registry.hasHandler(call.channel))
            return reply.code(503).send({ code: 'service_unavailable' });
          const invoke = (): Promise<unknown> => deps.registry.invoke(call.channel, sender, args);
          if (!call.write) {
            const data = unwrap(call.channel, await invoke());
            if (data === null || data === undefined)
              return reply.code(404).send({ code: 'not_found' });
            return reply.send(readProjection(call.channel, data));
          }
          const key = identifier(request.headers['idempotency-key']);
          const writer = deps.writer?.();
          if (!writer || !(await writer.isDurable()))
            return reply.code(503).send({ code: 'ledger_unavailable' });
          if (call.channel.startsWith('schedule:')) {
            const existing = await writer.runner.lookup({
              namespace: 'web-control',
              scopeKey: scope(actor),
              commandId: key,
            });
            if (!existing && !(await deps.activation(request, reply, actor, call.channel, args)))
              return reply;
          }
          const outcome = await writer.runner.run(
            {
              namespace: 'web-control',
              scopeKey: scope(actor),
              commandId: key,
              idempotencyKey: key,
              operation: call.channel,
              payload: args,
              classifyError: () => ({
                failureKind: ApplicationCommandFailureKind.UnknownAfterTimeout,
                message: 'Control outcome unconfirmed',
              }),
            },
            async () => {
              try {
                const current = deps.current(request);
                if (
                  !current ||
                  scope(current) !== scope(actor) ||
                  !authorized(current, call.channel, true, deps.noSignIn)
                )
                  return { ok: false, code: 'permission_denied' };
                return resultOf(call.channel, await invoke());
              } catch (error) {
                if (error instanceof RefusedCall)
                  return {
                    ok: false,
                    code: error.message === 'stale_revision' ? 'stale_revision' : 'action_refused',
                  };
                throw error;
              }
            }
          );
          const { commandId, operation, completedAt } = outcome.record;
          const receipt = { commandId, operation, completedAt };
          return reply
            .code(
              outcome.result.ok
                ? 200
                : 'code' in outcome.result && outcome.result.code === 'permission_denied'
                  ? 403
                  : 409
            )
            .send({ ...outcome.result, receipt });
        } catch (error) {
          if (error instanceof InvalidCall) return reply.code(400).send({ code: 'invalid_input' });
          if (error instanceof RefusedCall) return reply.code(409).send({ code: 'action_refused' });
          if (error instanceof ApplicationCommandLedgerError) {
            if (error.code === ApplicationCommandLedgerErrorCode.Conflict)
              return reply.code(409).send({ code: 'idempotency_conflict' });
            if (error.code === ApplicationCommandLedgerErrorCode.AlreadyStarted)
              return reply.code(409).send({ code: 'in_progress' });
          }
          return reply
            .code(503)
            .send({ code: call.write ? 'outcome_unconfirmed' : 'service_unavailable' });
        }
      },
    });
  }
}
