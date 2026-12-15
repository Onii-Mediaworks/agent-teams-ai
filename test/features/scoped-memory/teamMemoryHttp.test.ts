import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Fastify from 'fastify';
import { expect, it } from 'vitest';

import { registerTeamMemoryHttp } from '../../../src/features/scoped-memory/main/teamMemoryHttp';
import { issueTeamToken } from '../../../src/features/team-sandbox/main/apiCredentials';
import { registerTeamApiGuard } from '../../../src/features/team-sandbox/main/apiGuard';

it('retains team memory across server restart and rejects untrusted scope selectors', async () => {
  const root = mkdtempSync(join(tmpdir(), 'team-memory-http-'));
  const create = () => {
    const app = Fastify();
    registerTeamApiGuard(app, {});
    registerTeamMemoryHttp(app, root, async (team) =>
      team === 'media' ? 'onii-fixture' : 'personal-fixture'
    );
    return app;
  };
  let app = create();
  const post = (team: string, target: string, payload: Record<string, unknown>) =>
    app.inject({
      method: 'POST',
      url: '/api/teams/' + target + '/memory',
      headers: { authorization: 'Bearer ' + issueTeamToken(team) },
      payload,
    });
  try {
    const save = { operation: 'save', kind: 'note', text: 'synthetic record' };
    expect((await post('media', 'media', save)).statusCode).toBe(200);
    await app.close();
    app = create();
    const find = { operation: 'find', text: 'synthetic' };
    expect((await post('media', 'media', find)).json().records).toHaveLength(1);
    expect((await post('personal', 'personal', find)).json().records).toEqual([]);
    for (const operation of [save, find]) {
      expect((await post('personal', 'media', operation)).statusCode).toBe(403);
      for (const extra of [
        { agent: 'ash' },
        { visibility: 'scratch' },
        { organization: 'personal-fixture' },
      ]) {
        expect((await post('media', 'media', { ...operation, ...extra })).statusCode).toBe(400);
      }
    }
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
