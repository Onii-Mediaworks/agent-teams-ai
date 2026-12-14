import { createHash, randomBytes } from 'node:crypto';

import { inferProviderBillingMode } from '@shared/utils/providerBillingMode';
import { isDefaultProviderModelSelection } from '@shared/utils/providerModelSelection';

import { createRemoteSender, type IpcRegistry } from './ipcRegistry';

import type { Principal } from '../../core/domain/roles';
import type { CliProviderStatus, TeamProviderId } from '@shared/types';
import type { FastifyReply, FastifyRequest } from 'fastify';

type Row = Record<string, unknown>;
const row = (v: unknown): Row =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {};
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const providers = new Set(['anthropic', 'codex', 'opencode', 'gemini']);
const activationChannels = new Set([
  'team:launch',
  'team:create',
  'teamSetup:draft',
  'team:addMember',
  'team:restartMember',
  'team:replaceMembers',
  'schedule:triggerNow',
  'schedule:create',
  'schedule:update',
  'schedule:resume',
]);

export function keyType(actor: Principal) {
  return actor.scopes ? 'machine' : actor.viaToken ? 'user-token' : 'session';
}

function explicitModel(value: unknown) {
  const model = str(value);
  return isDefaultProviderModelSelection(model) ? '' : model;
}

// Match provisioning rules. Explicit member selections win, and a different
// provider never inherits the lead's model or backend.
function memberRoute(lead: Row, value: unknown) {
  const member = row(value);
  const providerId = str(member.providerId) || str(lead.providerId);
  const same = providerId === str(lead.providerId);
  return {
    providerId,
    providerBackendId: str(member.providerBackendId) || (same ? lead.providerBackendId : undefined),
    model:
      explicitModel(member.model) ||
      (same && lead.syncModelsWithLead !== false ? lead.model : undefined),
  };
}

function route(input: Row, status?: CliProviderStatus) {
  const provider = str(input.providerId);
  const backend = str(input.providerBackendId);
  const model =
    explicitModel(input.model) ||
    status?.effectiveDefaultModel ||
    status?.defaultModel ||
    status?.modelCatalog?.defaultLaunchModel ||
    null;
  const catalog = status?.modelCatalog;
  const match =
    catalog?.status === 'ready' &&
    catalog.providerId === provider &&
    Date.parse(catalog.staleAt) > Date.now()
      ? catalog.models.find((m) => m.id === model || m.launchModel === model)
      : undefined;
  const resolvedBackend = status?.resolvedBackendId || status?.selectedBackendId;
  const verified =
    status?.verificationState === 'verified' &&
    status.providerId === provider &&
    (!backend || backend === resolvedBackend);
  const billing = verified
    ? inferProviderBillingMode({
        providerId: provider as TeamProviderId,
        providerBackendId: backend || resolvedBackend,
        authMethod: status.authMethod,
        authMethodDetail: status.backend?.authMethodDetail,
        backendKind: status.backend?.kind,
        authenticated: status.authenticated,
        catalogModel: match,
        model: match?.id,
      })
    : 'unknown';
  const mode =
    billing === 'subscription' && (!status?.authenticated || !match)
      ? 'unknown'
      : billing === 'free' &&
          (!match ||
            match.metadata?.opencode?.accessKind === 'not_authenticated' ||
            !(
              match.metadata?.free === true ||
              match.metadata?.opencode?.accessKind === 'builtin_free'
            ))
        ? 'unknown'
        : billing;
  return {
    provider: provider || null,
    backend: backend || resolvedBackend || null,
    model: match?.launchModel || model,
    billing: mode,
  };
}

// Each instance belongs to one listener. Only a digest is retained, never prompts or tokens.
export function createActivationGate(registry: IpcRegistry) {
  const sender = createRemoteSender(() => undefined);
  async function read(channel: string, id: string) {
    if (!id || !registry.hasHandler(channel)) return {};
    try {
      const response = row(await registry.invoke(channel, sender, [id]));
      return response.success === true ? row(response.data) : {};
    } catch {
      return {};
    }
  }
  const pending = new Map<string, { digest: string; until: number }>();
  return async (
    request: FastifyRequest,
    reply: FastifyReply,
    actor: Principal,
    channel: string,
    args: unknown[]
  ): Promise<boolean> => {
    if (!activationChannels.has(channel)) return true;
    const schedule = channel.startsWith('schedule:');
    const savedSchedule =
      schedule && channel !== 'schedule:create' ? await read('schedule:get', str(args[0])) : {};
    const patch = row(channel === 'schedule:update' ? args[1] : args[0]);
    const scheduleConfig = { ...savedSchedule, ...patch };
    const input = schedule
      ? { ...row(savedSchedule.launchConfig), ...row(patch.launchConfig) }
      : patch;
    const team = str(scheduleConfig.teamName) || (!schedule ? str(args[0]) : '');
    const saved =
      team && channel !== 'team:create' && channel !== 'teamSetup:draft'
        ? await read('team:getSavedRequest', team)
        : {};
    const lead = { ...saved, ...input };
    // Launch requests reuse the saved roster, even if a caller supplies extra fields.
    if (channel === 'team:launch' || schedule) lead.members = saved.members;
    const roster = channel === 'team:replaceMembers' ? row(args[1]).members : lead.members;
    const members = Array.isArray(roster) ? roster : [];
    if (
      str(input.providerId) &&
      input.providerId !== saved.providerId &&
      !Object.hasOwn(input, 'model')
    )
      delete lead.model;
    const routes: Row[] = [lead, ...members.map((m) => memberRoute(lead, m))];
    if (channel === 'team:addMember') routes.push(memberRoute(lead, args[1]));
    const facts = new Map<string, CliProviderStatus>();
    for (const selection of routes) {
      const provider = str(selection.providerId);
      if (providers.has(provider) && !facts.has(provider)) {
        facts.set(
          provider,
          (await read('cliInstaller:getProviderStatus', provider)) as unknown as CliProviderStatus
        );
      }
    }
    const models = routes.map((selection) =>
      route(selection, facts.get(str(selection.providerId)))
    );
    if (models.every((m) => m.billing === 'subscription' || m.billing === 'free')) return true;
    const type = keyType(actor);
    const digest = createHash('sha256')
      .update(
        JSON.stringify([
          type,
          actor.tokenId,
          actor.source,
          actor.name,
          request.method,
          request.url,
          request.headers['idempotency-key'],
          request.body,
          channel,
          args,
          saved,
          savedSchedule,
          models,
        ])
      )
      .digest('hex');
    const now = Date.now();
    for (const [id, item] of pending) if (item.until <= now) pending.delete(id);
    const supplied = request.headers['x-activation-confirmation'];
    if (typeof supplied === 'string' && pending.get(supplied)?.digest === digest) {
      pending.delete(supplied);
      return true;
    }
    const confirmationId = randomBytes(32).toString('base64url');
    if (pending.size >= 1024) pending.delete(pending.keys().next().value!);
    const until = now + 300000;
    pending.set(confirmationId, { digest, until });
    reply
      .header('Cache-Control', 'no-store')
      .code(428)
      .send({
        ok: false,
        code: 'activation_confirmation_required',
        error: 'This activation may incur charges.',
        confirmationId,
        expiresAt: new Date(until).toISOString(),
        keyType: type,
        operation: channel,
        teamName: team || null,
        models,
      });
    return false;
  };
}
export type ActivationGate = ReturnType<typeof createActivationGate>;
