import { ConfigManager } from '@main/services/infrastructure/ConfigManager';
import { getAppIconPath, getTrayIconPath } from '@main/utils/appIcon';
import { app, Menu, nativeImage, Notification, Tray } from 'electron';

import { createTrayPresence } from './createTrayPresence';

export type { TrayPresenceDeps, TrayWindow } from './createTrayPresence';
export { createTrayPresence, revealWindow } from './createTrayPresence';

const TRAY_ICON_SIZE = 22;

export const trayPresence = createTrayPresence({
  isEnabled: () => ConfigManager.getInstance().getConfig().general.minimizeToTray === true,
  createTray: ({ open, quit }) => {
    const trayIconPath = getTrayIconPath();
    const appIconPath = getAppIconPath();
    const icon = trayIconPath
      ? nativeImage.createFromPath(trayIconPath)
      : appIconPath
        ? nativeImage.createFromPath(appIconPath).resize({ width: TRAY_ICON_SIZE, height: TRAY_ICON_SIZE })
        : nativeImage.createEmpty();
    if (trayIconPath && process.platform === 'darwin') icon.setTemplateImage(true);
    const tray = new Tray(icon);
    tray.setToolTip('Working Accord');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open Working Accord', click: open },
        { type: 'separator' },
        { label: 'Quit', click: quit },
      ])
    );
    tray.on('click', open);
    return tray;
  },
  notify: (message, onClick) => {
    const settings = ConfigManager.getInstance().getConfig().notifications;
    const snoozed = settings.snoozedUntil !== null && Date.now() < settings.snoozedUntil;
    if (!settings.enabled || snoozed || !Notification.isSupported()) return;
    const notification = new Notification({ ...message, icon: getAppIconPath() });
    notification.on('click', onClick);
    notification.show();
  },
  quit: () => app.quit(),
});
