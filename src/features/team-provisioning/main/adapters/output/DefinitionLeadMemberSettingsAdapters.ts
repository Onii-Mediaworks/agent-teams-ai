import { migrateProviderBackendId } from '@shared/utils/providerBackend';

import { MemberSettingsPersistenceFailedError } from '../../../core/application/ports/UpdateMemberSettingsPorts';
import {
  createMemberSettingsFingerprint,
  isCanonicalLeadTarget,
} from '../../../core/domain/memberSettingsPolicy';

import { backendId, effort, fastMode, optionalText, providerId } from './memberSettingsValues';

import type {
  EditableMemberSettings,
  MemberSettingsTarget,
} from '../../../contracts/memberSettings';
import type {
  ApplyMemberSettingsResult,
  MemberSettingsLifecyclePort,
  MemberSettingsRepositoryPort,
} from '../../../core/application/ports/UpdateMemberSettingsPorts';
import type { MemberSettingsTargetSnapshot } from '../../../core/domain/memberSettingsPolicy';

/**
 * The launch settings of a team definition (a team with separate history per
 * project): where its lead's provider, model and effort live.
 */
export interface DefinitionLaunchSettingsPort {
  read(teamName: string): Promise<{
    providerId?: unknown;
    providerBackendId?: unknown;
    model?: unknown;
    effort?: unknown;
    fastMode?: unknown;
  }>;
  /** A key set to undefined goes back to the provider default. */
  save(
    teamName: string,
    settings: LeadLaunchPatch,
    options?: { defaultsOnly?: true }
  ): Promise<void>;
}

type LeadLaunchPatch = {
  [K in 'model' | 'effort' | 'providerId' | 'providerBackendId' | 'fastMode']?:
    | NonNullable<EditableMemberSettings[K]>
    | undefined;
};

interface LeadRuntimeRollback {
  previous: LeadLaunchPatch;
  options?: { defaultsOnly?: true };
}

function leadLaunchPatch(
  before: EditableMemberSettings,
  after: EditableMemberSettings
): LeadLaunchPatch {
  return {
    model: after.model ?? undefined,
    effort: after.effort ?? undefined,
    ...(before.providerId !== after.providerId
      ? { providerId: after.providerId ?? undefined }
      : {}),
    ...(before.providerBackendId !== after.providerBackendId
      ? { providerBackendId: after.providerBackendId ?? undefined }
      : {}),
    ...(before.fastMode !== after.fastMode ? { fastMode: after.fastMode ?? undefined } : {}),
  };
}

function isLeadRuntimeRollback(value: unknown): value is LeadRuntimeRollback {
  return typeof value === 'object' && value !== null && 'previous' in value;
}

/**
 * The lead of a team definition for the member settings use case. The lead has
 * no member settings of its own there: its provider, backend, model, effort and
 * fast mode are the definition's launch settings, so they are always read from
 * them (never from a member row, which the definition does not own) and a save
 * writes model and effort back to them. A definition never runs: the caller
 * holds the definition write (every project stopped), so the target is offline.
 * Any other member is the saved target as is.
 */
export class DefinitionLeadMemberSettingsRepositoryAdapter implements MemberSettingsRepositoryPort {
  constructor(
    private readonly base: MemberSettingsRepositoryPort,
    private readonly launchSettings: DefinitionLaunchSettingsPort
  ) {}

  async findTarget(
    teamName: string,
    memberName: string
  ): Promise<MemberSettingsTargetSnapshot | null> {
    const target = await this.base.findTarget(teamName, memberName);
    if (!target || !isCanonicalLeadTarget(target)) return target;
    const launch = await this.launchSettings.read(teamName);
    const leadProviderId = providerId(launch.providerId);
    return {
      ...target,
      teamIsAlive: false,
      leadProviderId,
      settings: {
        ...target.settings,
        providerId: leadProviderId,
        providerBackendId: backendId(
          migrateProviderBackendId(
            leadProviderId ?? undefined,
            optionalText(launch.providerBackendId) ?? undefined
          )
        ),
        model: optionalText(launch.model),
        effort: effort(launch.effort),
        fastMode: fastMode(launch.fastMode),
      },
    };
  }

  classifyMissingTarget(teamName: string): Promise<'member_not_found' | 'team_not_found'> {
    return this.base.classifyMissingTarget(teamName);
  }

  async applyTarget(input: {
    teamName: string;
    memberName: string;
    expectedFingerprint: string;
    settings: MemberSettingsTarget['settings'];
    defaultsOnly?: true;
  }): Promise<ApplyMemberSettingsResult> {
    const current = await this.findTarget(input.teamName, input.memberName);
    if (
      !current ||
      !isCanonicalLeadTarget(current) ||
      createMemberSettingsFingerprint(current) !== input.expectedFingerprint
    ) {
      return { outcome: 'target_conflict', current };
    }
    const next = input.defaultsOnly
      ? input.settings
      : { ...current.settings, model: input.settings.model, effort: input.settings.effort };
    const rollbackToken: LeadRuntimeRollback = {
      previous: leadLaunchPatch(next, current.settings),
      ...(input.defaultsOnly ? { options: { defaultsOnly: true as const } } : {}),
    };
    await this.launchSettings.save(
      input.teamName,
      leadLaunchPatch(current.settings, next),
      rollbackToken.options
    );
    // As the team's own repository: a write that cannot be read back is rolled back,
    // and a failed rollback asks for recovery instead of a retry.
    try {
      const snapshot = await this.findTarget(input.teamName, current.name);
      if (!snapshot) {
        throw new Error(`The lead of ${input.teamName} disappeared after its settings were saved`);
      }
      return { outcome: 'applied', snapshot, rollbackToken };
    } catch (error) {
      try {
        await this.launchSettings.save(
          input.teamName,
          rollbackToken.previous,
          rollbackToken.options
        );
      } catch (rollbackError) {
        throw new MemberSettingsPersistenceFailedError(
          `Lead settings persistence and rollback failed for ${input.teamName}/${current.name}`,
          true,
          new AggregateError([error, rollbackError])
        );
      }
      throw new MemberSettingsPersistenceFailedError(
        `Lead settings persistence failed for ${input.teamName}/${current.name}`,
        false,
        error
      );
    }
  }

  async restoreTarget(input: {
    teamName: string;
    memberName: string;
    expectedFingerprint: string;
    snapshot: MemberSettingsTargetSnapshot;
    rollbackToken: unknown;
  }): Promise<boolean> {
    const current = await this.findTarget(input.teamName, input.memberName);
    if (
      !current ||
      createMemberSettingsFingerprint(current) !== input.expectedFingerprint ||
      !isLeadRuntimeRollback(input.rollbackToken)
    ) {
      return false;
    }
    await this.launchSettings.save(
      input.teamName,
      input.rollbackToken.previous,
      input.rollbackToken.options
    );
    return true;
  }
}

/**
 * A team definition has no runtime: a saved lead setting is used by the next
 * launch in any project, as for a stopped ordinary team (`persisted_only`).
 */
export const definitionMemberSettingsLifecycle: MemberSettingsLifecyclePort = {
  assess: () => Promise.resolve({ outcome: 'ready' }),
  applyEffect: () => Promise.resolve('persisted_only'),
  restore: () => Promise.resolve(true),
};
