// @vitest-environment node
import { createRequire } from 'node:module';

import { afterEach, describe, expect, it, vi } from 'vitest';

const { controlTokenHeaders } = createRequire(import.meta.url)(
  '../../../agent-teams-controller/src/internal/controlToken.js'
) as { controlTokenHeaders: (baseUrl: string) => Record<string, string> };

afterEach(() => vi.unstubAllEnvs());

describe("a team's API credential", () => {
  it('is sent to this machine only', () => {
    vi.stubEnv('CLAUDE_TEAM_CONTROL_TOKEN', 'secret');
    expect(controlTokenHeaders('http://127.0.0.1:3456')).toEqual({
      authorization: 'Bearer secret',
    });
    expect(controlTokenHeaders('http://example.com')).toEqual({});
    expect(controlTokenHeaders('not a url')).toEqual({});
  });

  it('is left out when the app gave none', () => {
    vi.stubEnv('CLAUDE_TEAM_CONTROL_TOKEN', '');
    expect(controlTokenHeaders('http://127.0.0.1:3456')).toEqual({});
  });
});
