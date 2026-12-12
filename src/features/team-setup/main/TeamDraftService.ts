import { buildDraftPrompt, MAX_GOAL_CHARS, parseTeamDraft } from '../core';

import type { TeamDraftRequest, TeamDraftResult } from '../contracts';

export interface TeamDraftPorts {
  /** Runs one tool-less model turn with the given source; returns its text. */
  runModel(prompt: string, request: TeamDraftRequest): Promise<string>;
}

const PROVIDERS = new Set(['anthropic', 'codex', 'gemini', 'opencode']);

export class TeamDraftService {
  constructor(private readonly ports: TeamDraftPorts) {}

  async draft(request: TeamDraftRequest): Promise<TeamDraftResult> {
    const goal = typeof request?.goal === 'string' ? request.goal.trim() : '';
    if (!goal || goal.length > MAX_GOAL_CHARS) {
      return { ok: false, error: 'Describe the goal in up to 2000 characters.' };
    }
    if (!PROVIDERS.has(request.providerId)) {
      return { ok: false, error: 'Choose a model source for the draft.' };
    }
    try {
      const output = await this.ports.runModel(buildDraftPrompt(goal), request);
      return parseTeamDraft(output);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'The draft failed.' };
    }
  }
}
