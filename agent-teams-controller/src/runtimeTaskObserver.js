'use strict';

const { createHash } = require('node:crypto');

const statuses = new Set(['pending', 'in_progress', 'completed', 'deleted']);
const validId = (v) => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(v);

function event(context, type, payload) {
  const id = createHash('sha256').update(JSON.stringify([context, type, payload])).digest('hex');
  return Object.freeze({ version: 1, id, ...context, type, ...payload });
}

/** An opt-in, single-read native task observer. No polling or execution. */
function createRuntimeTaskObserver({ web, teamId }) {
  if (!validId(teamId) || typeof web?.getActor !== 'function' || typeof web?.getTask !== 'function') {
    throw new Error('Runtime task observer requires a team and a native web client');
  }
  return Object.freeze({
    async observe({ runId, taskId }) {
      if (!validId(runId) || !validId(taskId)) throw new Error('Invalid runtime observation identity');
      const actor = await web.getActor();
      if (actor?.kind !== 'machine' || actor.teamName !== teamId ||
          !Array.isArray(actor.scopes) || actor.scopes.length !== 1 || actor.scopes[0] !== 'read' ||
          actor.humanOnlyOperations !== false) {
        throw new Error('Runtime task observer requires a team-bound, read-only machine token');
      }
      const task = await web.getTask(teamId, taskId);
      if (task?.id !== taskId || !statuses.has(task.status)) throw new Error('Invalid task snapshot');
      const context = { teamId, taskId, runId };
      const events = [
        event(context, task.status === 'completed' ? 'board-completion' : 'progress', { status: task.status }),
      ];
      const attachments = Array.isArray(task.attachments) ? task.attachments.slice(0, 128) : [];
      const ids = [...new Set(attachments.map((a) => a?.id).filter(validId))].sort();
      for (const artifactId of ids) events.push(event(context, 'artifact-reference', { artifactId }));
      return Object.freeze(events);
    },
  });
}

module.exports = { createRuntimeTaskObserver };
