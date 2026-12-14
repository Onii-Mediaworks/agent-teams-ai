'use strict';

// One explicit origin and credential mode. Never retry a mutation against a different profile.
function createWebControls({
  baseUrl,
  token,
  localWithoutSignIn = false,
  fetch: send = globalThis.fetch,
  timeoutMs = 30000,
  confirmActivation,
}) {
  const base = new URL(baseUrl);
  if (
    base.username ||
    base.password ||
    base.pathname !== '/' ||
    base.search ||
    base.hash ||
    !(
      base.protocol === 'https:' ||
      (base.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
    )
  ) {
    throw new Error('Use an HTTPS origin or a loopback HTTP origin.');
  }
  const anonymous = localWithoutSignIn === true;
  if (
    anonymous &&
    (token !== undefined || !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname))
  )
    throw new Error('Local mode needs a loopback origin and no token');
  if (!anonymous && (typeof token !== 'string' || !token || /\s/.test(token)))
    throw new Error('API token required');
  const segment = (value) => {
    if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(value))
      throw new Error('Invalid identifier');
    return value;
  };
  async function request(method, path, body, key, confirmationId) {
    const headers = { accept: 'application/json' };
    if (confirmationId) headers['x-activation-confirmation'] = confirmationId;
    if (!anonymous) headers.authorization = 'Bearer ' + token;
    if (method !== 'GET') {
      headers['idempotency-key'] = segment(key);
      headers['content-type'] = 'application/json';
    }
    const response = await send(new URL('/api/' + path, base), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const result = await response.json();
    if (
      response.status === 428 &&
      result?.code === 'activation_confirmation_required' &&
      !confirmationId &&
      typeof confirmActivation === 'function' &&
      (await confirmActivation(result)) === true
    )
      return request(method, path, body, key, result.confirmationId);
    if (!response.ok) {
      const error = new Error('Agent Teams request failed (' + response.status + ')');
      if (response.status === 428) error.confirmation = result;
      error.status = response.status;
      error.code = result?.code;
      error.receipt = result?.receipt;
      throw error;
    }
    return result;
  }
  const get = (path) => request('GET', path);
  const post = (path, key, body = {}) => request('POST', path, body, key);
  const team = (id) => 'teams/' + segment(id);
  const task = (id, t) => team(id) + '/tasks/' + segment(t);
  const schedule = (id) => 'schedules/' + segment(id);
  return {
    getActor: () => get('app/actor'),
    getOperation: (key) => get('app/operations/' + segment(key)),
    listTasks: () => get('tasks'),
    getTask: (id, t) => get(task(id, t)),
    listDeletedTasks: (id) => get(team(id) + '/tasks/deleted'),
    taskActivity: (id, t) => get(task(id, t) + '/activity'),
    createTask: (id, input, key) => post(team(id) + '/tasks', key, input),
    updateTask: (id, t, fields, key) => post(task(id, t) + '/fields', key, fields),
    setTaskStatus: (id, t, status, key) => post(task(id, t) + '/status', key, { status }),
    setTaskOwner: (id, t, owner, key) => post(task(id, t) + '/owner', key, { owner }),
    comment: (id, t, text, key) => post(task(id, t) + '/comments', key, { text }),
    startTask: (id, t, key) => post(task(id, t) + '/start', key),
    requestReview: (id, t, key) => post(task(id, t) + '/review', key),
    deleteTask: (id, t, key) => post(task(id, t) + '/delete', key),
    restoreTask: (id, t, key) => post(task(id, t) + '/restore', key),
    addRelationship: (id, t, targetId, type, key) =>
      post(task(id, t) + '/relationships/add', key, { targetId, type }),
    removeRelationship: (id, t, targetId, type, key) =>
      post(task(id, t) + '/relationships/remove', key, { targetId, type }),
    sendMessage: (id, member, text, key) => post(team(id) + '/messages', key, { member, text }),
    listMessages: (id, { cursor, limit = 50 } = {}) =>
      get(team(id) + '/messages?' + new URLSearchParams(cursor ? { cursor, limit } : { limit })),
    memberActivity: (id) => get(team(id) + '/members/activity'),
    memberStats: (id, member) => get(team(id) + '/members/' + segment(member) + '/stats'),
    launchTeam: (id, options, key) => post(team(id) + '/launch', key, options),
    deleteSchedule: (id, confirmScheduleId, key) =>
      post(schedule(id) + '/delete', key, { confirmScheduleId }),
    listTeams: () => get('teams'),
    getTeam: (id) => get(team(id)),
    getRuntime: (id) => get(team(id) + '/runtime'),
    listAlive: () => get('teams/runtime/alive'),
    getControls: (id) => get(team(id) + '/controls'),
    pauseTeam: (id, key) => post(team(id) + '/pause', key),
    resumeTeam: (id, key) => post(team(id) + '/resume', key),
    stopTeam: (id, key) => post(team(id) + '/controls/stop', key),
    setRunLimit: (id, maxRunMinutes, key) => post(team(id) + '/run-limit', key, { maxRunMinutes }),
    listArchived: () => get('app/archived-teams'),
    setArchived: (id, archived, key) => post(team(id) + '/archive', key, { archived }),
    listLeftovers: () => get('app/leftover-runs'),
    stopLeftovers: (id, key) => post(team(id) + '/leftover-runs/stop', key),
    listSchedules: () => get('schedules'),
    getSchedule: (id) => get(schedule(id)),
    createSchedule: (input, key) => post('schedules', key, input),
    updateSchedule: (id, patch, expectedUpdatedAt, key) =>
      post(schedule(id) + '/update', key, { ...patch, expectedUpdatedAt }),
    pauseSchedule: (id, key) => post(schedule(id) + '/pause', key),
    resumeSchedule: (id, key) => post(schedule(id) + '/resume', key),
    triggerSchedule: (id, key) => post(schedule(id) + '/trigger', key),
    listRuns: (id, { limit = 50, offset = 0 } = {}) =>
      get(schedule(id) + '/runs?' + new URLSearchParams({ limit, offset })),
    getRunLogs: (id, runId) => get(schedule(id) + '/runs/' + segment(runId) + '/logs'),
    getOrganizationMap: () => get('organizations/map'),
    getOrganizationStructure: () => get('organizations/structure'),
    getUsage: () => get('token-usage/snapshot'),
    getBudgetSettings: () => get('token-usage/budget-settings'),
    getBudgetStatus: () => get('token-usage/budget-status'),
  };
}
module.exports = { createWebControls };
