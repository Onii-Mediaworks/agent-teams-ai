import {
  buildCapabilities,
  buildHealth,
  buildUtcpManual,
  CONTROL_API_OPERATIONS,
  describeExistingMcpTools,
  localControlActor,
} from '@features/control-api/core';
import { registerControlApiHttp } from '@features/control-api/main/registerControlApiHttp';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';

describe('control api registry', () => {
  it('declares every control operation as a side-effect-free read', () => {
    for (const operation of CONTROL_API_OPERATIONS) {
      expect(operation.effects).toBe('none');
      expect(operation.authority).toBe('view');
    }
  });

  it('lists existing MCP tools honestly as unreviewed', () => {
    const [tool] = describeExistingMcpTools(['task_create']);
    expect(tool).toMatchObject({
      id: 'task_create',
      family: 'task',
      authority: 'unspecified',
      effects: 'writes',
    });
  });

  it('counts operations per surface and does not duplicate its own tools', () => {
    const report = buildCapabilities('1.2.3', ['app_health_get', 'team_list']);
    expect(report.operations.filter((o) => o.id === 'app_health_get')).toHaveLength(1);
    expect(report.bySurface.mcp).toBe(CONTROL_API_OPERATIONS.length + 1);
    expect(report.bySurface.desktop).toBe(0);
    expect(report.appVersion).toBe('1.2.3');
  });
});

describe('health', () => {
  it('is ok when every monitored check passes and says which are not monitored', async () => {
    const report = await buildHealth({ persistence: async () => ({ ok: true }) });
    expect(report.status).toBe('ok');
    expect(report.components.find((c) => c.id === 'persistence')?.status).toBe('ok');
    expect(report.components.find((c) => c.id === 'runtime')).toMatchObject({ status: 'unknown' });
  });
  it('is degraded with a reason when a check fails or throws', async () => {
    const report = await buildHealth({
      persistence: async () => ({ ok: false, reason: 'disk full' }),
      runtime: async () => {
        throw new Error('boom');
      },
    });
    expect(report.status).toBe('degraded');
    expect(report.components.find((c) => c.id === 'persistence')).toMatchObject({
      status: 'degraded',
      reason: 'disk full',
    });
    expect(report.components.find((c) => c.id === 'runtime')).toMatchObject({
      status: 'degraded',
      reason: 'boom',
    });
  });
});

describe('actor', () => {
  it('never carries approve or admin', () => {
    const actor = localControlActor();
    expect(actor.permissions).not.toContain('approve');
    expect(actor.permissions).not.toContain('admin');
    expect(actor.humanOnlyOperations).toBe(false);
  });
});

describe('utcp manual', () => {
  it('describes only read-only operations as HTTP GET calls', () => {
    const manual = buildUtcpManual('http://localhost:3456') as {
      tools: {
        name: string;
        tool_call_template: { call_template_type: string; http_method: string; url: string };
      }[];
    };
    expect(manual.tools.map((t) => t.name).sort()).toEqual(
      CONTROL_API_OPERATIONS.map((o) => o.id).sort()
    );
    for (const tool of manual.tools) {
      expect(tool.tool_call_template.call_template_type).toBe('http');
      expect(tool.tool_call_template.http_method).toBe('GET');
      expect(tool.tool_call_template.url.startsWith('http://localhost:3456/api/app/')).toBe(true);
    }
  });
});

describe('http routes', () => {
  it('serves capabilities, schema, health, actor and the UTCP manual without side effects', async () => {
    const app = Fastify();
    app.get('/api/version', async () => '9.9.9');
    registerControlApiHttp(app, { mcpToolIds: ['team_list'], probes: {} });
    const get = async (url: string) =>
      app.inject({ method: 'GET', url, headers: { host: 'localhost:3456' } });
    const caps = (await get('/api/app/capabilities')).json();
    expect(caps.appVersion).toBe('9.9.9');
    expect(caps.operations.some((o: { id: string }) => o.id === 'team_list')).toBe(true);
    expect((await get('/api/app/schema/app_health_get')).json().id).toBe('app_health_get');
    expect((await get('/api/app/schema/team_list')).json().authority).toBe('unspecified');
    expect((await get('/api/app/schema/nope')).statusCode).toBe(404);
    expect((await get('/api/app/health')).json().components).toHaveLength(5);
    expect((await get('/api/app/actor')).json().kind).toBe('local-control');
    const manual = (await get('/api/app/utcp')).json();
    expect(manual.tools[0].tool_call_template.url.startsWith('http://localhost:3456')).toBe(true);
    await app.close();
  });
});
