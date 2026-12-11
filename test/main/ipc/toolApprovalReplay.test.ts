import { describe, expect, it, vi } from 'vitest';

import { registerToolApprovalReplay } from '../../../src/main/ipc/toolApprovalReplay';
import {
  TEAM_TOOL_APPROVAL_EVENT,
  TEAM_TOOL_APPROVAL_REPLAY,
} from '../../../src/preload/constants/ipcChannels';
import { addPendingApproval } from '../../../src/renderer/store/addPendingApproval';

import type { ToolApprovalRequest } from '../../../src/shared/types/team';

const request = (requestId: string): ToolApprovalRequest =>
  ({ requestId, runId: 'run', teamName: 'team' }) as ToolApprovalRequest;

describe('tool approval replay', () => {
  it('sends every pending request back to the UI that asked', () => {
    const listeners = new Map<string, (event: unknown) => void>();
    const ipcMain = {
      on: vi.fn((channel: string, listener: (event: unknown) => void) => {
        listeners.set(channel, listener);
      }),
      removeAllListeners: vi.fn(),
    };
    registerToolApprovalReplay(ipcMain as never, {
      listPendingToolApprovals: () => [request('a'), request('b')],
    });
    const send = vi.fn();

    listeners.get(TEAM_TOOL_APPROVAL_REPLAY)?.({ sender: { send } });

    expect(send.mock.calls).toEqual([
      [TEAM_TOOL_APPROVAL_EVENT, request('a')],
      [TEAM_TOOL_APPROVAL_EVENT, request('b')],
    ]);
  });

  it('does not show a request twice when a replay overlaps the live event', () => {
    const once = addPendingApproval([], request('a'));
    expect(addPendingApproval(addPendingApproval(once, request('b')), request('a'))).toEqual([
      request('b'),
      request('a'),
    ]);
  });
});
