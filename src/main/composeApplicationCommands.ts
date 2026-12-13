import {
  createApplicationCommandLedgerFeature,
  NodeApplicationCommandHasher,
} from '@features/application-command-ledger/main';
import { TaskBoardCommandFacade } from '@features/task-board-commands';
import { setControlWriter } from '@features/web-remote/main';

import type { ApplicationCommandLedgerStorageGateway } from '@features/application-command-ledger';

export function composeApplicationCommands(backend: {
  gateway: ApplicationCommandLedgerStorageGateway;
  isDurable: () => Promise<boolean>;
}): {
  runner: ReturnType<typeof createApplicationCommandLedgerFeature>['runner'];
  board: TaskBoardCommandFacade;
} {
  const { runner } = createApplicationCommandLedgerFeature({ storageGateway: backend.gateway });
  const hasher = new NodeApplicationCommandHasher();
  setControlWriter({ runner, isDurable: backend.isDurable });
  const board = new TaskBoardCommandFacade(runner, {
    isDurableStorageAvailable: backend.isDurable,
    hashPayload: (payload) => hasher.hashJson(payload),
  });
  return { runner, board };
}
