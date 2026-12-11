import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

import { ChatUnreadBadges } from '@features/team-direct-chats/renderer/ui/ChatUnreadBadges';
import { TooltipProvider } from '@renderer/components/ui/tooltip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@features/localization/renderer', () => ({
  useAppTranslation: () => ({ t: (key: string) => key }),
}));

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;

async function render(unreadCount: number, attentionCount: number): Promise<void> {
  await act(async () =>
    root.render(
      <TooltipProvider>
        <ChatUnreadBadges unreadCount={unreadCount} attentionCount={attentionCount} />
      </TooltipProvider>
    )
  );
}

describe('chat unread badge', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    host = document.createElement('div');
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  it('shows only a dot for activity that is not addressed to you', async () => {
    await render(7, 0);
    expect(host.querySelector('[data-testid="chat-unread-dot"]')).not.toBeNull();
    expect(host.textContent).toBe('');
  });

  it('shows the number of messages addressed to you', async () => {
    await render(7, 2);
    expect(host.textContent).toBe('2');
    expect(host.querySelector('[data-testid="chat-unread-dot"]')).toBeNull();
  });
});
