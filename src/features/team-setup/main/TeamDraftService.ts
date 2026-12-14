import { buildDraftPrompt, MAX_GOAL_CHARS, MAX_HISTORY, parseTeamDraft } from '../core';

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
    if (
      request.model !== undefined &&
      (typeof request.model !== 'string' || !/^[a-zA-Z0-9][\w./:@+-]{0,159}$/.test(request.model))
    )
      return { ok: false, error: 'Choose a valid model.' };
    const history = request.history ?? [];
    if (
      !Array.isArray(history) ||
      history.length > MAX_HISTORY ||
      history.some(
        (turn) =>
          typeof turn?.question !== 'string' ||
          turn.question.length > MAX_GOAL_CHARS ||
          typeof turn.answer !== 'string' ||
          turn.answer.length > 6000
      ) ||
      (request.context !== undefined &&
        (typeof request.context !== 'string' || request.context.length > 10000))
    )
      return { ok: false, error: 'The conversation context is too large or invalid.' };
    try {
      const previous = request.previous
        ? parseTeamDraft(JSON.stringify(request.previous))
        : undefined;
      if (previous && !previous.ok) return previous;
      const prompt = buildDraftPrompt(goal, previous, history, request.context);
      if (Buffer.byteLength(prompt) > 90000)
        return { ok: false, error: 'Start a new chat to reduce the context size.' };
      const output = await this.ports.runModel(prompt, request);
      const raw = JSON.parse(
        output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1)
      ) as Record<string, unknown>;
      const answer = typeof raw.answer === 'string' ? raw.answer.trim().slice(0, 6000) : '';
      if (answer && raw.layout == null && !raw.members) return { ok: true, answer };
      const layout = parseTeamDraft(JSON.stringify(raw.layout ?? raw));
      if (!layout.ok) return layout;
      return { ok: true, answer: answer || layout.description, layout };
    } catch (error) {
      if (error instanceof SyntaxError)
        return { ok: false, error: 'The model returned an unreadable recommendation. Try again.' };
      return { ok: false, error: error instanceof Error ? error.message : 'The draft failed.' };
    }
  }
}
