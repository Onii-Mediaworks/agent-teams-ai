import { type ActionId, type ActionParams, ACTIONS } from '../../core/domain/actions';

import { type Fetch, githubRequest } from './githubRequest';

import type { Connector } from '../../core/domain/connector';

type Json = Record<string, unknown>;

const LOG_LIMIT = 60_000;
const PAGE = 'per_page=50';

/** Keeps only what is useful, because GitHub's answers are very large. */
function pick(value: unknown, keys: readonly string[]): Json {
  const source = (value ?? {}) as Json;
  const result: Json = {};
  for (const key of keys) {
    const [outer, inner] = key.split('.');
    const found = inner ? (source[outer] as Json | null | undefined)?.[inner] : source[outer];
    if (found !== undefined) result[key] = found;
  }
  return result;
}

const list = (value: unknown, keys: readonly string[]): Json[] =>
  (Array.isArray(value) ? value : []).map((item) => pick(item, keys));

const REPO = ['full_name', 'description', 'default_branch', 'private', 'archived', 'html_url'];
const ISSUE = ['number', 'title', 'state', 'user.login', 'body', 'html_url'];
const ISSUE_ROW = ['number', 'title', 'state', 'user.login', 'html_url'];
const PULL = [...ISSUE, 'draft', 'merged', 'mergeable_state', 'head.ref', 'head.sha', 'base.ref'];
const PULL_ROW = [...ISSUE_ROW, 'draft', 'head.ref', 'base.ref'];
const RUN = ['id', 'name', 'status', 'conclusion', 'head_branch', 'head_sha', 'html_url'];
const JOB = ['id', 'name', 'status', 'conclusion'];
const RELEASE = ['id', 'tag_name', 'name', 'draft', 'prerelease', 'html_url'];

function segments(path: string): string {
  const parts = path.split('/').filter(Boolean);
  if (parts.some((part) => part === '.' || part === '..'))
    throw new Error('Paths cannot contain "." or "..".');
  return parts.map(encodeURIComponent).join('/');
}

type Api = ReturnType<typeof githubRequest>;
type Handler = (api: Api, repo: string, params: ActionParams) => Promise<unknown>;

const query = (key: string, value: string | number | undefined): string =>
  value === undefined ? '' : `&${key}=${encodeURIComponent(value)}`;

const HANDLERS: Record<ActionId, Handler> = {
  'repo.view': async (api, repo) => pick(await api.json(repo), REPO),
  'branch.list': async (api, repo) =>
    list(await api.json(`${repo}/branches?${PAGE}`), ['name', 'protected', 'commit.sha']),
  'branch.delete': async (api, repo, { branch }) => {
    await api.json(`${repo}/git/refs/heads/${segments(String(branch))}`, 'DELETE');
    return { deleted: branch };
  },
  'file.read': async (api, repo, { path, ref }) => {
    const found = await api.json(
      `${repo}/contents/${segments(String(path))}?${query('ref', ref).slice(1)}`
    );
    if (Array.isArray(found)) return list(found, ['name', 'type', 'size']);
    const file = found as { content?: string; encoding?: string };
    if (file.encoding !== 'base64' || file.content === undefined)
      throw new Error('That file is too large to read this way.');
    return { content: Buffer.from(file.content, 'base64').toString('utf8') };
  },
  'issue.list': async (api, repo, { state }) => {
    const found = await api.json(`${repo}/issues?${PAGE}${query('state', state)}`);
    // GitHub lists pull requests among issues.
    const issues = (Array.isArray(found) ? (found as Json[]) : []).filter(
      (item) => !item.pull_request
    );
    return list(issues, ISSUE_ROW);
  },
  'issue.view': async (api, repo, { number }) => ({
    ...pick(await api.json(`${repo}/issues/${number}`), ISSUE),
    comments: list(await api.json(`${repo}/issues/${number}/comments?${PAGE}`), [
      'user.login',
      'body',
    ]),
  }),
  'issue.create': async (api, repo, { title, body }) =>
    pick(await api.json(`${repo}/issues`, 'POST', { title, body }), ISSUE_ROW),
  'issue.comment': async (api, repo, { number, body }) =>
    pick(await api.json(`${repo}/issues/${number}/comments`, 'POST', { body }), ['html_url']),
  'issue.close': async (api, repo, { number }) =>
    pick(await api.json(`${repo}/issues/${number}`, 'PATCH', { state: 'closed' }), ISSUE_ROW),
  'pr.list': async (api, repo, { state }) =>
    list(await api.json(`${repo}/pulls?${PAGE}${query('state', state)}`), PULL_ROW),
  'pr.view': async (api, repo, { number }) => pick(await api.json(`${repo}/pulls/${number}`), PULL),
  'pr.files': async (api, repo, { number }) =>
    list(await api.json(`${repo}/pulls/${number}/files?${PAGE}`), [
      'filename',
      'status',
      'additions',
      'deletions',
      'patch',
    ]),
  'pr.create': async (api, repo, { title, head, base, body }) =>
    pick(await api.json(`${repo}/pulls`, 'POST', { title, head, base, body }), PULL_ROW),
  'pr.review': async (api, repo, { number, verdict, body }) => {
    const event = verdict === 'request-changes' ? 'REQUEST_CHANGES' : 'COMMENT';
    return pick(await api.json(`${repo}/pulls/${number}/reviews`, 'POST', { event, body }), [
      'state',
      'html_url',
    ]);
  },
  'pr.approve': async (api, repo, { number, body }) =>
    pick(await api.json(`${repo}/pulls/${number}/reviews`, 'POST', { event: 'APPROVE', body }), [
      'state',
      'html_url',
    ]),
  'pr.merge': async (api, repo, { number, method }) =>
    pick(await api.json(`${repo}/pulls/${number}/merge`, 'PUT', { merge_method: method }), [
      'merged',
      'sha',
      'message',
    ]),
  'ci.runs': async (api, repo, { branch }) => {
    const found = (await api.json(
      `${repo}/actions/runs?${PAGE}${query('branch', branch)}`
    )) as Json;
    return list(found.workflow_runs, RUN);
  },
  'ci.run.view': async (api, repo, { run }) => {
    const jobs = (await api.json(`${repo}/actions/runs/${run}/jobs?${PAGE}`)) as Json;
    return {
      ...pick(await api.json(`${repo}/actions/runs/${run}`), RUN),
      jobs: list(jobs.jobs, JOB),
    };
  },
  'ci.job.log': async (api, repo, { job }) => ({
    log: await api.download(`${repo}/actions/jobs/${job}/logs`, LOG_LIMIT),
  }),
  'ci.run.rerun': async (api, repo, { run }) => {
    await api.json(`${repo}/actions/runs/${run}/rerun`, 'POST');
    return { rerunning: run };
  },
  'ci.run.cancel': async (api, repo, { run }) => {
    await api.json(`${repo}/actions/runs/${run}/cancel`, 'POST');
    return { cancelling: run };
  },
  'ci.workflow.start': async (api, repo, { workflow, ref }) => {
    const id = String(workflow);
    if (id.includes('/') || id.startsWith('.'))
      throw new Error('Give the workflow file name, such as ci.yml.');
    await api.json(`${repo}/actions/workflows/${encodeURIComponent(id)}/dispatches`, 'POST', {
      ref,
    });
    return { started: id };
  },
  'release.list': async (api, repo) => list(await api.json(`${repo}/releases?${PAGE}`), RELEASE),
  'release.create': async (api, repo, { tag, title, body }) =>
    pick(await api.json(`${repo}/releases`, 'POST', { tag_name: tag, name: title, body }), RELEASE),
};

/** GitHub and GitHub Enterprise. */
export function githubConnector(fetcher: Fetch = fetch): Connector {
  return {
    kind: 'github',
    label: 'GitHub',
    defaultApiUrl: 'https://api.github.com',
    actions: ACTIONS,
    run({ connection, credential, action, repository, params }) {
      const [owner, name] = repository.split('/');
      const api = githubRequest(connection.apiUrl, credential, fetcher);
      return HANDLERS[action as ActionId](
        api,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
        params
      );
    },
  };
}
