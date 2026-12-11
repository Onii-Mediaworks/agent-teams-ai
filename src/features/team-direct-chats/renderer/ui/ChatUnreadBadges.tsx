import { useAppTranslation } from '@features/localization/renderer';
import { Badge } from '@renderer/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip';

import type { JSX } from 'react';

interface ChatUnreadBadgesProps {
  unreadCount: number;
  attentionCount: number;
  attentionLabel?: string;
}

export const ChatUnreadBadges = ({
  unreadCount,
  attentionCount,
  attentionLabel,
}: ChatUnreadBadgesProps): JSX.Element | null => {
  const { t } = useAppTranslation('team');
  if (unreadCount <= 0) {
    return null;
  }

  const tooltip = [
    t('messages.chats.activityUnread', { count: unreadCount }),
    attentionCount > 0
      ? (attentionLabel ?? t('messages.chats.attentionUnread', { count: attentionCount }))
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className="inline-flex h-5 min-w-5 items-center justify-center"
          aria-label={
            attentionLabel
              ? `${t('messages.chats.activityUnread', { count: unreadCount })} · ${attentionLabel}`
              : t('messages.chats.rowAriaCounts', {
                  unread: unreadCount,
                  attention: attentionCount,
                })
          }
        >
          {/* A number only for messages addressed to you; other activity is a quiet dot. */}
          {attentionCount > 0 ? (
            <Badge
              variant="secondary"
              className="h-5 min-w-5 justify-center rounded-full px-1 py-0 text-[10px] font-semibold tabular-nums leading-none"
            >
              {attentionCount}
            </Badge>
          ) : (
            <span
              data-testid="chat-unread-dot"
              className="size-2 rounded-full bg-[var(--color-text-muted)]"
            />
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top">{tooltip}</TooltipContent>
    </Tooltip>
  );
};
