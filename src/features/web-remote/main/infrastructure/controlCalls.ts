import {
  LEFTOVER_RUNS_LIST_CHANNEL,
  LEFTOVER_RUNS_STOP_CHANNEL,
} from '@features/leftover-runs/contracts';
import {
  MAX_RUN_LIMIT_MINUTES,
  MIN_RUN_LIMIT_MINUTES,
  TEAM_CONTROLS_PAUSE_CHANNEL,
  TEAM_CONTROLS_RESUME_CHANNEL,
  TEAM_CONTROLS_SET_LIMIT_CHANNEL,
  TEAM_CONTROLS_STATUS_CHANNEL,
  TEAM_CONTROLS_STOP_CHANNEL,
} from '@features/team-controls/contracts';
import {
  TEAM_LIFECYCLE_LIST_ARCHIVED_CHANNEL,
  TEAM_LIFECYCLE_SET_ARCHIVED_CHANNEL,
} from '@features/team-lifecycle/contracts';
import { validateTeamName } from '@main/services/team/TeamIdentifierValidation';

import type { ApplicationCommandJsonValue } from '@features/application-command-ledger';

export type Arguments = ApplicationCommandJsonValue[];
export class InvalidCall extends Error {}
export class RefusedCall extends Error {}

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InvalidCall();
  return value as Record<string, unknown>;
}

export function identifier(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(value))
    throw new InvalidCall();
  return value;
}

function team(value: unknown): string {
  const name = validateTeamName(value);
  if (!name.valid || !name.value || name.value !== value) throw new InvalidCall();
  return name.value;
}

interface Input {
  params: Record<string, unknown>;
  body: Record<string, unknown>;
  query: Record<string, unknown>;
}
export interface ControlCall {
  path: string;
  channel: string;
  write?: boolean;
  fields?: string[];
  args(input: Input): Arguments;
}
const teamArgs = ({ params }: Input): Arguments => [team(params.teamName)];
const scheduleArgs = ({ params }: Input): Arguments => [identifier(params.id)];
function page(value: unknown, fallback: number, min: number, max: number): number {
  if (value === undefined) return fallback;
  if (
    typeof value !== 'string' ||
    !/^\d+$/.test(value) ||
    Number(value) < min ||
    Number(value) > max
  )
    throw new InvalidCall();
  return Number(value);
}

const editable = [
  'label',
  'cronExpression',
  'timezone',
  'maxTurns',
  'maxBudgetUsd',
  'warmUpMinutes',
  'executionMode',
  'targetMember',
  'launchConfig',
];
function scheduleInput(
  body: Record<string, unknown>,
  create: boolean
): Record<string, ApplicationCommandJsonValue> {
  const value: Record<string, ApplicationCommandJsonValue> = {};
  if (create) value.teamName = team(body.teamName);
  for (const key of ['label', 'cronExpression', 'timezone', 'targetMember', 'executionMode']) {
    const field = body[key];
    if (field === undefined && !(create && (key === 'cronExpression' || key === 'timezone')))
      continue;
    if (
      typeof field !== 'string' ||
      field.length > 512 ||
      (!field.trim() && key !== 'label' && key !== 'targetMember')
    )
      throw new InvalidCall();
    value[key] = field;
  }
  if (
    body.executionMode !== undefined &&
    body.executionMode !== 'agent' &&
    body.executionMode !== 'team'
  )
    throw new InvalidCall();
  if (body.taskFirst !== undefined) {
    if (body.taskFirst !== true || !body.executionMode) throw new InvalidCall();
    value.taskFirst = true;
  }
  for (const key of ['maxTurns', 'maxBudgetUsd', 'warmUpMinutes']) {
    const n = body[key];
    if (n === undefined) continue;
    if (
      typeof n !== 'number' ||
      !Number.isFinite(n) ||
      (key !== 'maxBudgetUsd' && !Number.isSafeInteger(n)) ||
      (key === 'warmUpMinutes' ? n < 0 : n <= 0)
    )
      throw new InvalidCall();
    value[key] = n;
  }
  if (create || body.launchConfig !== undefined) {
    const config = object(body.launchConfig);
    const launch: Record<string, ApplicationCommandJsonValue> = { skipPermissions: false };
    for (const key of Object.keys(config)) {
      const field = config[key];
      if (
        !['cwd', 'prompt', 'model', 'providerId', 'providerBackendId'].includes(key) ||
        typeof field !== 'string' ||
        !field.trim()
      )
        throw new InvalidCall();
      launch[key] = field;
    }
    if (create && (!launch.cwd || !launch.prompt)) throw new InvalidCall();
    value.launchConfig = launch;
  }
  if (!Object.keys(value).length) throw new InvalidCall();
  return value;
}

function textField(value: unknown, max = 65536): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new InvalidCall();
  return value;
}
function taskId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,63}$/.test(value))
    throw new InvalidCall();
  return value;
}
function taskArgs(input: Input): Arguments {
  return [...teamArgs(input), taskId(input.params.taskId)];
}
function taskFields(
  body: Record<string, unknown>,
  create: boolean
): Record<string, ApplicationCommandJsonValue> {
  const fields: Record<string, ApplicationCommandJsonValue> = {};
  if (create) {
    if (body.notifyOwner !== undefined && typeof body.notifyOwner !== 'boolean')
      throw new InvalidCall();
    if (body.notifyOwner !== true) fields.notifyOwner = false;
  }
  if (create || body.subject !== undefined) fields.subject = textField(body.subject, 500);
  if (body.description !== undefined) {
    if (typeof body.description !== 'string') throw new InvalidCall();
    fields.description = body.description;
  }
  if (body.owner !== undefined) fields.owner = textField(body.owner, 128);
  for (const key of ['blockedBy', 'related']) {
    const ids = body[key];
    if (ids === undefined) continue;
    if (!Array.isArray(ids)) throw new InvalidCall();
    fields[key] = ids.map(taskId);
  }
  if (!Object.keys(fields).length) throw new InvalidCall();
  return fields;
}

const tasks = '/api/teams/:teamName/tasks';
const task = tasks + '/:taskId';
const workCalls: ControlCall[] = [
  { path: '/api/tasks', channel: 'team:getAllTasks', args: () => [] },
  { path: task, channel: 'team:getTask', args: taskArgs },
  { path: tasks + '/deleted', channel: 'team:getDeletedTasks', args: teamArgs },
  { path: task + '/activity', channel: 'team:getTaskActivity', args: taskArgs },
  {
    path: tasks,
    channel: 'team:createTask',
    write: true,
    fields: ['subject', 'description', 'owner', 'blockedBy', 'related', 'notifyOwner'],
    args(input: Input): Arguments {
      return [...teamArgs(input), taskFields(input.body, true)];
    },
  },
  {
    path: task + '/fields',
    channel: 'team:updateTaskFields',
    write: true,
    fields: ['subject', 'description'],
    args(input: Input): Arguments {
      return [...taskArgs(input), taskFields(input.body, false)];
    },
  },
  {
    path: task + '/status',
    channel: 'team:updateTaskStatus',
    write: true,
    fields: ['status'],
    args(input: Input): Arguments {
      const status = input.body.status;
      if (status !== 'pending' && status !== 'in_progress' && status !== 'completed')
        throw new InvalidCall();
      return [...taskArgs(input), status];
    },
  },
  {
    path: task + '/owner',
    channel: 'team:updateTaskOwner',
    write: true,
    fields: ['owner'],
    args(input: Input): Arguments {
      return [
        ...taskArgs(input),
        input.body.owner === null ? null : textField(input.body.owner, 128),
      ];
    },
  },
  {
    path: task + '/comments',
    channel: 'team:addTaskComment',
    write: true,
    fields: ['text'],
    args(input: Input): Arguments {
      return [...taskArgs(input), { text: textField(input.body.text) }];
    },
  },
  ...Object.entries({
    start: 'startTask',
    review: 'requestReview',
    delete: 'softDeleteTask',
    restore: 'restoreTask',
  }).map(([action, channel]) => ({
    path: task + '/' + action,
    channel: 'team:' + channel,
    write: true,
    args: taskArgs,
  })),
  ...['add', 'remove'].map((action) => ({
    path: task + '/relationships/' + action,
    channel: 'team:' + action + 'TaskRelationship',
    write: true,
    fields: ['targetId', 'type'],
    args(input: Input): Arguments {
      const type = input.body.type;
      if (type !== 'blocks' && type !== 'blockedBy' && type !== 'related') throw new InvalidCall();
      return [...taskArgs(input), taskId(input.body.targetId), type];
    },
  })),
  {
    path: '/api/teams/:teamName/messages',
    channel: 'team:sendMessage',
    write: true,
    fields: ['member', 'text'],
    args(input: Input): Arguments {
      return [
        ...teamArgs(input),
        { member: textField(input.body.member, 128), text: textField(input.body.text) },
      ];
    },
  },
  {
    path: '/api/teams/:teamName/messages',
    channel: 'team:getMessagesPage',
    args(input: Input): Arguments {
      const options: Record<string, ApplicationCommandJsonValue> = {
        limit: page(input.query.limit, 50, 1, 200),
      };
      if (input.query.cursor !== undefined) options.cursor = textField(input.query.cursor, 4096);
      return [...teamArgs(input), options];
    },
  },
  {
    path: '/api/teams/:teamName/members/activity',
    channel: 'team:getMemberActivityMeta',
    args: teamArgs,
  },
  {
    path: '/api/teams/:teamName/members/:member/stats',
    channel: 'team:getMemberStats',
    args(input: Input): Arguments {
      return [...teamArgs(input), textField(input.params.member, 128)];
    },
  },
];

// The browser cannot name a private desktop channel. Each route selects one explicitly.
export const controlCalls: ControlCall[] = [
  ...workCalls,
  { path: '/api/teams/:teamName/controls', channel: TEAM_CONTROLS_STATUS_CHANNEL, args: teamArgs },
  {
    path: '/api/teams/:teamName/pause',
    channel: TEAM_CONTROLS_PAUSE_CHANNEL,
    write: true,
    args: teamArgs,
  },
  {
    path: '/api/teams/:teamName/resume',
    channel: TEAM_CONTROLS_RESUME_CHANNEL,
    write: true,
    args: teamArgs,
  },
  {
    path: '/api/teams/:teamName/controls/stop',
    channel: TEAM_CONTROLS_STOP_CHANNEL,
    write: true,
    args: teamArgs,
  },
  {
    path: '/api/teams/:teamName/run-limit',
    channel: TEAM_CONTROLS_SET_LIMIT_CHANNEL,
    write: true,
    fields: ['maxRunMinutes'],
    args(input: Input): Arguments {
      const minutes = input.body.maxRunMinutes;
      if (
        minutes !== null &&
        (typeof minutes !== 'number' ||
          !Number.isInteger(minutes) ||
          minutes < MIN_RUN_LIMIT_MINUTES ||
          minutes > MAX_RUN_LIMIT_MINUTES)
      )
        throw new InvalidCall();
      return [...teamArgs(input), minutes];
    },
  },
  {
    path: '/api/app/archived-teams',
    channel: TEAM_LIFECYCLE_LIST_ARCHIVED_CHANNEL,
    args: () => [],
  },
  {
    path: '/api/teams/:teamName/archive',
    channel: TEAM_LIFECYCLE_SET_ARCHIVED_CHANNEL,
    write: true,
    fields: ['archived'],
    args(input: Input): Arguments {
      if (typeof input.body.archived !== 'boolean') throw new InvalidCall();
      return [...teamArgs(input), input.body.archived];
    },
  },
  { path: '/api/app/leftover-runs', channel: LEFTOVER_RUNS_LIST_CHANNEL, args: () => [] },
  {
    path: '/api/teams/:teamName/leftover-runs/stop',
    channel: LEFTOVER_RUNS_STOP_CHANNEL,
    write: true,
    args: teamArgs,
  },
  {
    path: '/api/schedules',
    channel: 'schedule:create',
    write: true,
    fields: [...editable, 'teamName', 'taskFirst'],
    args: ({ body }) => [scheduleInput(body, true)],
  },
  {
    path: '/api/schedules/:id/update',
    channel: 'schedule:update',
    write: true,
    fields: [...editable, 'expectedUpdatedAt'],
    args(input: Input): Arguments {
      const stamp = input.body.expectedUpdatedAt;
      if (typeof stamp !== 'string' || !Number.isFinite(Date.parse(stamp))) throw new InvalidCall();
      return [...scheduleArgs(input), scheduleInput(input.body, false), stamp];
    },
  },
  { path: '/api/schedules', channel: 'schedule:list', args: () => [] },
  { path: '/api/schedules/:id', channel: 'schedule:get', args: scheduleArgs },
  {
    path: '/api/schedules/:id/runs',
    channel: 'schedule:getRuns',
    args(input: Input): Arguments {
      return [
        ...scheduleArgs(input),
        {
          limit: page(input.query.limit, 50, 1, 200),
          offset: page(input.query.offset, 0, 0, 1_000_000),
        },
      ];
    },
  },
  {
    path: '/api/schedules/:id/runs/:runId/logs',
    channel: 'schedule:getRunLogs',
    args(input: Input): Arguments {
      return [...scheduleArgs(input), identifier(input.params.runId)];
    },
  },
  {
    path: '/api/schedules/:id/delete',
    channel: 'schedule:delete',
    write: true,
    fields: ['confirmScheduleId'],
    args(input: Input): Arguments {
      if (input.body.confirmScheduleId !== input.params.id) throw new InvalidCall();
      return scheduleArgs(input);
    },
  },
  ...['pause', 'resume', 'triggerNow'].map((action) => ({
    path: '/api/schedules/:id/' + (action === 'triggerNow' ? 'trigger' : action),
    channel: 'schedule:' + action,
    write: true,
    args: scheduleArgs,
  })),
];

export function unwrap(channel: string, value: unknown): unknown {
  if (channel.startsWith('schedule:') || channel.startsWith('team:')) {
    const envelope = object(value);
    if (channel === 'schedule:update' && envelope.error === 'Schedule revision changed')
      throw new RefusedCall('stale_revision');
    if (envelope.success !== true) throw new RefusedCall();
    return envelope.data;
  }
  return value;
}
