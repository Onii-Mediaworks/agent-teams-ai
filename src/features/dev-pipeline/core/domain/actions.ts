/** `dangerous` actions are hard to undo, so a person approves each one. */
export type ActionRisk = 'read' | 'change' | 'dangerous';

export type ParamType = 'text' | 'name' | 'number';

export interface ParamSpec {
  type: ParamType;
  required?: boolean;
  choices?: readonly string[];
}

export interface ActionSpec {
  risk: ActionRisk;
  description: string;
  params: Readonly<Record<string, ParamSpec>>;
}

const number: ParamSpec = { type: 'number', required: true };
const name: ParamSpec = { type: 'name', required: true };
const body: ParamSpec = { type: 'text', required: true };
const optionalText: ParamSpec = { type: 'text' };
const optionalName: ParamSpec = { type: 'name' };
const state: ParamSpec = { type: 'name', choices: ['open', 'closed', 'all'] };

function action(
  risk: ActionRisk,
  description: string,
  params: ActionSpec['params'] = {}
): ActionSpec {
  return { risk, description, params };
}

/** One vocabulary for every source host; each connector implements it. */
export const ACTIONS = {
  'repo.view': action('read', 'Show a repository'),
  'branch.list': action('read', 'List branches'),
  'branch.delete': action('dangerous', 'Delete a branch', { branch: name }),
  'file.read': action('read', 'Read a file or list a folder', { path: name, ref: optionalName }),
  'issue.list': action('read', 'List issues', { state }),
  'issue.view': action('read', 'Show an issue and its comments', { number }),
  'issue.create': action('change', 'Open an issue', { title: name, body: optionalText }),
  'issue.comment': action('change', 'Comment on an issue or pull request', { number, body }),
  'issue.close': action('change', 'Close an issue', { number }),
  'pr.list': action('read', 'List pull requests', { state }),
  'pr.view': action('read', 'Show a pull request', { number }),
  'pr.files': action('read', 'List the changes in a pull request', { number }),
  'pr.create': action('change', 'Open a pull request', {
    title: name,
    head: name,
    base: name,
    body: optionalText,
  }),
  'pr.review': action('change', 'Review a pull request without approving it', {
    number,
    verdict: { type: 'name', required: true, choices: ['comment', 'request-changes'] },
    body,
  }),
  'pr.approve': action('dangerous', 'Approve a pull request', { number, body: optionalText }),
  'pr.merge': action('dangerous', 'Merge a pull request', {
    number,
    method: { type: 'name', choices: ['merge', 'squash', 'rebase'] },
  }),
  'ci.runs': action('read', 'List CI runs', { branch: optionalName }),
  'ci.run.view': action('read', 'Show a CI run and its jobs', { run: number }),
  'ci.job.log': action('read', 'Read the end of a CI job log', { job: number }),
  'ci.run.rerun': action('change', 'Run a CI run again', { run: number }),
  'ci.run.cancel': action('change', 'Cancel a CI run', { run: number }),
  // A workflow can publish or deploy, so starting one is treated as dangerous.
  'ci.workflow.start': action('dangerous', 'Start a CI workflow', { workflow: name, ref: name }),
  'release.list': action('read', 'List releases'),
  'release.create': action('dangerous', 'Publish a release', {
    tag: name,
    title: optionalName,
    body: optionalText,
  }),
} as const satisfies Record<string, ActionSpec>;

export type ActionId = keyof typeof ACTIONS;

export function isActionId(value: string): value is ActionId {
  return Object.prototype.hasOwnProperty.call(ACTIONS, value);
}

const MAX_TEXT = 65_536;
const MAX_NAME = 512;

export type ActionParams = Record<string, string | number>;

/** The parameters an action accepts, or why the given ones are not acceptable. */
export function checkParams(
  id: ActionId,
  given: Record<string, unknown>
): { params: ActionParams } | { problem: string } {
  const spec: ActionSpec = ACTIONS[id];
  const unknown = Object.keys(given).find((key) => !Object.hasOwn(spec.params, key));
  if (unknown) return { problem: `${id} does not take "${unknown}"` };

  const params: ActionParams = {};
  for (const [key, rule] of Object.entries(spec.params)) {
    const value = given[key];
    if (value === undefined || value === null || value === '') {
      if (rule.required) return { problem: `${id} needs "${key}"` };
      continue;
    }
    if (rule.type === 'number') {
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0)
        return { problem: `"${key}" must be a positive whole number` };
    } else {
      const limit = rule.type === 'text' ? MAX_TEXT : MAX_NAME;
      if (typeof value !== 'string' || value.length > limit)
        return { problem: `"${key}" must be text of at most ${limit} characters` };
      if (rule.type === 'name' && /[\r\n\0]/.test(value))
        return { problem: `"${key}" must be a single line` };
      if (rule.choices && !rule.choices.includes(value))
        return { problem: `"${key}" must be one of: ${rule.choices.join(', ')}` };
    }
    params[key] = value as string | number;
  }
  return { params };
}
