import { validateTeamName } from '@main/services/team/TeamIdentifierValidation';

import { ScopedMemoryStore } from './infrastructure/ScopedMemoryStore';

import type { MemoryKind, MemoryScope } from './infrastructure/ScopedMemoryStore';

export interface ChatServices {
  organizationFor(team: string): Promise<string | null>;
  tasks(
    team: string
  ): Promise<readonly { id: string; subject: string; status: string; owner?: string }[]>;
  createTask(team: string, subject: string): Promise<{ id: string }>;
}

export function createDesktopChat(root: string, services: ChatServices) {
  const memory = new ScopedMemoryStore(root);
  return async (team: string, input: string): Promise<string> => {
    if (!validateTeamName(team).valid || typeof input !== 'string' || input.length > 32000) {
      throw new Error('Invalid chat request.');
    }
    const organization = await services.organizationFor(team);
    if (!organization) throw new Error('Assign this team to one organization before using memory.');
    const actor = { team, organization, agent: 'desktop operator', mayPublish: false };
    const [command, ...words] = input.trim().split(/\s+/);
    if (command === '/tasks') {
      return (
        (await services.tasks(team))
          .filter((task) => task.status !== 'deleted')
          .map((task) =>
            [task.id, task.status, task.owner || 'Unassigned', task.subject].join(' · ')
          )
          .join('\n') || 'No tasks.'
      );
    }
    if (command === '/task' && words.length) {
      return 'Created task ' + (await services.createTask(team, words.join(' '))).id;
    }
    const visibility = words.shift();
    if (visibility === 'global') {
      if (command === '/find') {
        return (
          memory
            .search(actor, { visibility }, words.join(' '))
            .map((row) => [row.kind, row.body, row.provenance].join(' · '))
            .join('\n') || 'No matching records.'
        );
      }
      if (command !== '/publish' || !words.length)
        throw new Error('To approve a new global record, enter /publish global kind text.');
      const kind = words.shift() as MemoryKind;
      return (
        'Published ' +
        memory.append(
          { ...actor, mayPublish: true },
          { visibility },
          kind,
          words.join(' '),
          'Explicit desktop operator publication'
        )
      );
    }
    if (visibility !== 'team' && visibility !== 'organization') {
      throw new Error('Choose team or organization after the command.');
    }
    const scope: MemoryScope =
      visibility === 'team' ? { visibility, organization, team } : { visibility, organization };
    if (command === '/find') {
      return (
        memory
          .search(actor, scope, words.join(' '))
          .map((row) => [row.created_at, row.kind, row.body, row.provenance].join(' · '))
          .join('\n') || 'No matching records.'
      );
    }
    const kind = words.shift() as MemoryKind;
    if (command !== '/save' || !words.length) throw new Error('Enter a memory command and text.');
    return (
      'Saved ' + memory.append(actor, scope, kind, words.join(' '), 'Desktop organization chat')
    );
  };
}
