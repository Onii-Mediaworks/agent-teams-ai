import { join } from 'node:path';

import { ORGANIZATIONS_MEMORY_CHAT } from '@features/organizations/contracts';
import { isTrustedRenderer } from '@features/pr-monitor/main';
import { getAppDataPath } from '@main/utils/pathDecoder';

import {
  KNOWLEDGE_LOOKUP,
  type KnowledgeRequest,
  MEMORY_WORKSPACE,
  type WorkspaceRequest,
} from '../contracts';

import { type MemoryScope, ScopedMemoryStore } from './infrastructure/ScopedMemoryStore';
import { type CorporateKnowledgeConnector, lookupKnowledge } from './corporateKnowledge';
import { createDesktopChat } from './desktopChat';

import type { OrganizationsFeatureFacade } from '@features/organizations/main';
import type { TeamDataService } from '@main/services/team/TeamDataService';
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';

export function registerDesktopMemoryChat(
  ipc: IpcMain,
  organizations: OrganizationsFeatureFacade,
  tasks: Pick<TeamDataService, 'getTeamData' | 'createTask'>,
  host: {
    contents(): WebContents | undefined;
    rendererUrl(): string | undefined;
    local(): boolean;
  },
  connector?: CorporateKnowledgeConnector
): void {
  const chat = createDesktopChat(join(getAppDataPath(), 'scoped-memory'), {
    organizationFor: (team) =>
      organizations.configuredOrganizationForTeam?.(team) ?? Promise.resolve(null),
    tasks: async (team) => (await tasks.getTeamData(team)).tasks,
    createTask: (team, subject) => tasks.createTask(team, { subject }),
  });
  function assertTrusted(event: IpcMainInvokeEvent): void {
    if (
      !host.local() ||
      event.sender !== host.contents() ||
      event.senderFrame !== event.sender.mainFrame ||
      !isTrustedRenderer(event.senderFrame?.url ?? '', host.rendererUrl())
    ) {
      throw new Error('Open memory chat in the desktop window.');
    }
  }
  ipc.handle(ORGANIZATIONS_MEMORY_CHAT, (event, team: string, input: string) => {
    assertTrusted(event);
    return chat(team, input);
  });
  const store = new ScopedMemoryStore(join(getAppDataPath(), 'scoped-memory'));
  async function organizationFor(team: string) {
    if (typeof team !== 'string' || !team) throw new Error('Invalid team.');
    const organization = await organizations.configuredOrganizationForTeam?.(team);
    if (!organization) throw new Error('Assign this team to one organization first.');
    return organization;
  }
  ipc.handle(MEMORY_WORKSPACE, async (event, team: string, request: WorkspaceRequest) => {
    assertTrusted(event);
    const organization = await organizationFor(team);
    assertTrusted(event);
    if (!request || !['team', 'organization', 'global'].includes(request.scope))
      throw new Error('Invalid memory scope.');
    const visibility = request.scope;
    const scope: MemoryScope =
      visibility === 'global'
        ? { visibility }
        : visibility === 'organization'
          ? { visibility, organization }
          : { visibility, organization, team };
    return store.workspace(
      { organization, team, agent: 'desktop operator', mayPublish: true },
      scope,
      request
    );
  });
  ipc.handle(KNOWLEDGE_LOOKUP, async (event, team: string, request: KnowledgeRequest) => {
    assertTrusted(event);
    const organization = await organizationFor(team);
    assertTrusted(event);
    const result = await lookupKnowledge(connector, organization, team, request);
    assertTrusted(event);
    if ((await organizationFor(team)) !== organization) throw new Error('Organization changed.');
    return result;
  });
}
