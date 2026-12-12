import type { TeamProviderId } from '@shared/types';

export const TEAM_SETUP_DRAFT_CHANNEL = 'teamSetup:draft';

export interface TeamDraftMember {
  name: string;
  role: string;
  workflow: string;
}

export interface TeamDraftRequest {
  goal: string;
  /** Explicit: the draft never falls back to another model source. */
  providerId: TeamProviderId;
  model?: string;
}

export type TeamDraftResult =
  | { ok: true; description: string; teamPrompt: string; members: TeamDraftMember[] }
  | { ok: false; error: string };

export interface TeamSetupApi {
  /** Desktop only; absent in the browser client. */
  draftTeamWithModel?: (request: TeamDraftRequest) => Promise<TeamDraftResult>;
}
