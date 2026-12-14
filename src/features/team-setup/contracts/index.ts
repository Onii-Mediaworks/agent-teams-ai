import type { TeamProviderId } from '@shared/types';

export const TEAM_SETUP_DRAFT_CHANNEL = 'teamSetup:draft';

export interface TeamDraftMember {
  name: string;
  role: string;
  workflow: string;
}

export interface TeamLayout {
  description: string;
  teamPrompt: string;
  members: TeamDraftMember[];
  organization?: string;
  rationale?: string;
  handoffs?: string;
}

export interface TeamDraftRequest {
  previous?: TeamLayout;
  history?: { question: string; answer: string }[];
  context?: string;
  goal: string;
  /** Explicit: the draft never falls back to another model source. */
  providerId: TeamProviderId;
  model?: string;
}

export type TeamDraftResult =
  | { ok: true; answer: string; layout?: TeamLayout }
  | { ok: false; error: string };

export interface TeamSetupApi {
  /** Available on desktop and through the authenticated operator bridge. */
  draftTeamWithModel?: (request: TeamDraftRequest) => Promise<TeamDraftResult>;
}
