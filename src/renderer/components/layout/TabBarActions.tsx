/**
 * TabBarActions - Right-side action buttons for the tab bar row.
 * Extracted from TabBar to render once (not per-pane).
 * Reads focused pane data from root store selectors (auto-synced via syncRootState).
 */

import { useId, useMemo, useState } from 'react';

import { GetTokSubscriptionIndicator } from '@features/gateway-provider/renderer';
import { useAppTranslation } from '@features/localization/renderer';
import { useAttentionInbox } from '@features/user-attention/renderer';
import { WorkspaceIndicator } from '@renderer/components/common/WorkspaceIndicator';
import { Badge } from '@renderer/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip';
import { useStore } from '@renderer/store';
import { AlertCircle, Bell, Inbox, Loader2, MessageCircle, PanelRight } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';

import { MoreMenu } from './MoreMenu';

export const TabBarActions = (): React.JSX.Element => {
  const { t } = useAppTranslation('common');
  const { model: attentionModel, supported: attentionSupported } = useAttentionInbox();
  const attentionCountDescriptionId = useId();
  const {
    unreadCount,
    openNotificationsTab,
    activeTabId,
    openTabs,
    tabSessionData,
    sidebarCollapsed,
    toggleSidebar,
    updateStatus,
    downloadProgress,
    openUpdateDialog,
    openSettingsTab,
  } = useStore(
    useShallow((s) => ({
      unreadCount: s.unreadCount,
      openNotificationsTab: s.openNotificationsTab,
      activeTabId: s.activeTabId,
      openTabs: s.openTabs,
      tabSessionData: s.tabSessionData,
      sidebarCollapsed: s.sidebarCollapsed,
      toggleSidebar: s.toggleSidebar,
      updateStatus: s.updateStatus,
      downloadProgress: s.downloadProgress,
      openUpdateDialog: s.openUpdateDialog,
      openSettingsTab: s.openSettingsTab,
    }))
  );

  // Hover states for buttons
  const [expandHover, setExpandHover] = useState(false);
  const [updateHover, setUpdateHover] = useState(false);

  // Derive active tab and session detail for MoreMenu
  const activeTab = useMemo(
    () => openTabs.find((t) => t.id === activeTabId),
    [openTabs, activeTabId]
  );
  const activeTabSessionDetail = activeTabId
    ? (tabSessionData[activeTabId]?.sessionDetail ?? null)
    : null;

  return (
    <div
      className="ml-2 flex shrink-0 items-center gap-1"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
    >
      {/* Update app button — compact header action so tabs stay usable */}
      {(updateStatus === 'error' ||
        updateStatus === 'available' ||
        updateStatus === 'downloading' ||
        updateStatus === 'downloaded') && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={openUpdateDialog}
              onMouseEnter={() => setUpdateHover(true)}
              onMouseLeave={() => setUpdateHover(false)}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors"
              style={{
                color: updateHover
                  ? 'var(--color-positive-text)'
                  : 'var(--color-positive-action-text)',
                backgroundColor: updateHover ? 'rgba(34, 197, 94, 0.1)' : 'transparent',
              }}
            >
              {updateStatus === 'error' ? (
                t('updates.updateFailed')
              ) : updateStatus === 'downloading' ? (
                <>
                  <Loader2 className="size-3.5 shrink-0 animate-spin" />
                  <span className="tabular-nums">{Math.round(downloadProgress)}%</span>
                </>
              ) : updateStatus === 'downloaded' ? (
                t('updates.restartToUpdate')
              ) : (
                t('updates.updateApp')
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {updateStatus === 'error'
              ? t('updates.updateFailed')
              : updateStatus === 'downloading'
                ? t('updates.updatingApp')
                : updateStatus === 'downloaded'
                  ? t('updates.downloadedRestartTooltip')
                  : t('updates.newVersionAvailable')}
          </TooltipContent>
        </Tooltip>
      )}

      <WorkspaceIndicator />

      {/* Notifications bell icon */}
      <GetTokSubscriptionIndicator onSettings={() => openSettingsTab('providers')} />
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={openNotificationsTab}
            className="relative rounded-md p-2 text-text-muted transition-colors hover:bg-surface-raised hover:text-text"
            aria-label={t('notifications.title')}
          >
            <Bell className="size-4" />
            {unreadCount > 0 && (
              <Badge className="absolute -right-0.5 -top-0.5 h-4 min-w-4 justify-center rounded-full px-1 py-0 text-[10px] leading-none dark:bg-[var(--color-text-secondary)]">
                {unreadCount > 99 ? '99+' : unreadCount}
              </Badge>
            )}
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{t('notifications.title')}</TooltipContent>
      </Tooltip>

      {/* Human attention is distinct from ordinary notification history. */}
      {attentionSupported && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={t('attention.title')}
              aria-describedby={attentionModel ? attentionCountDescriptionId : undefined}
              className="relative inline-flex items-center gap-1 rounded-md px-2 py-2 text-text-muted transition-colors hover:bg-surface-raised hover:text-text"
              onClick={() => {
                const state = useStore.getState();
                const focused = state.paneLayout.panes.find(
                  (p) => p.id === state.paneLayout.focusedPaneId
                );
                const existing = focused?.tabs.find((tab) => tab.type === 'attention');
                if (existing) state.setActiveTab(existing.id);
                else state.openTab({ type: 'attention', label: t('attention.tab') });
              }}
            >
              <Inbox className="size-4" aria-hidden="true" />
              {attentionModel && (
                <span id={attentionCountDescriptionId} className="sr-only">
                  {`${t('attention.tasks')}: ${attentionModel.taskCount}; ${t('attention.chats')}: ${attentionModel.chatCount}`}
                </span>
              )}
              {attentionModel && (attentionModel.taskCount > 0 || attentionModel.chatCount > 0) && (
                <span
                  data-testid="attention-toolbar-counts"
                  className="inline-flex items-center gap-1 text-[10px] font-medium tabular-nums"
                  aria-hidden="true"
                >
                  {attentionModel.taskCount > 0 && (
                    <span className="inline-flex h-6 min-w-6 items-center justify-center gap-1 rounded-full bg-red-600 px-1.5 text-xs text-white">
                      <AlertCircle size={12} />
                      {attentionModel.taskCount > 99 ? '99+' : attentionModel.taskCount}
                    </span>
                  )}
                  {attentionModel.chatCount > 0 && (
                    <Badge className="h-6 min-w-6 justify-center gap-1 rounded-full px-1.5 text-xs">
                      <MessageCircle size={12} />
                      {attentionModel.chatCount > 99 ? '99+' : attentionModel.chatCount}
                    </Badge>
                  )}
                </span>
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {t('attention.title')}
            {attentionModel && (
              <span className="block text-xs">
                {t('attention.tasks')}: {attentionModel.taskCount} · {t('attention.chats')}:{' '}
                {attentionModel.chatCount}
              </span>
            )}
          </TooltipContent>
        </Tooltip>
      )}

      {/* App menu */}
      <MoreMenu
        activeTab={activeTab}
        activeTabSessionDetail={activeTabSessionDetail}
        activeTabId={activeTabId}
      />

      {/* Expand sidebar — rightmost, only when collapsed */}
      {sidebarCollapsed && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={toggleSidebar}
              onMouseEnter={() => setExpandHover(true)}
              onMouseLeave={() => setExpandHover(false)}
              className="mr-1 rounded-md p-2 transition-colors"
              style={{
                color: expandHover ? 'var(--color-text)' : 'var(--color-text-muted)',
                backgroundColor: expandHover ? 'var(--color-surface-raised)' : 'transparent',
              }}
              aria-label={t('layout.expandSidebar')}
            >
              <PanelRight className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{t('layout.expandSidebar')}</TooltipContent>
        </Tooltip>
      )}
    </div>
  );
};
