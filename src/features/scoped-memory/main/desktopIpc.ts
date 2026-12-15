import { join } from 'node:path';

import { ORGANIZATIONS_MEMORY_CHAT } from '@features/organizations/contracts';
import { isTrustedRenderer } from '@features/pr-monitor/main';
import { getAppDataPath } from '@main/utils/pathDecoder';

import { createDesktopChat } from './desktopChat';

import type { OrganizationsFeatureFacade } from '@features/organizations/main';
import type { TeamDataService } from '@main/services/team/TeamDataService';
import type { IpcMain, WebContents } from 'electron';

export function registerDesktopMemoryChat(
  ipc: IpcMain,
  organizations: OrganizationsFeatureFacade,
  tasks: Pick<TeamDataService, 'getTeamData' | 'createTask'>,
  host: { contents(): WebContents | undefined; rendererUrl(): string | undefined; local(): boolean }
): void {
  const chat = createDesktopChat(join(getAppDataPath(), 'scoped-memory'), {
    organizationFor: (team) =>
      organizations.configuredOrganizationForTeam?.(team) ?? Promise.resolve(null),
    tasks: async (team) => (await tasks.getTeamData(team)).tasks,
    createTask: (team, subject) => tasks.createTask(team, { subject }),
  });
  ipc.handle(ORGANIZATIONS_MEMORY_CHAT, (event, team: string, input: string) => {
    if (
      !host.local() ||
      event.sender !== host.contents() ||
      event.senderFrame !== event.sender.mainFrame ||
      !isTrustedRenderer(event.senderFrame?.url ?? '', host.rendererUrl())
    ) {
      throw new Error('Open memory chat in the desktop window.');
    }
    return chat(team, input);
  });
}
