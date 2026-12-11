import { ipcRenderer } from 'electron';

import { WEB_UI_SETTINGS_CHANNELS, type WebUiSettingsApi } from '../contracts/settings';

export function createWebUiSettingsBridge(): WebUiSettingsApi {
  return {
    get: () => ipcRenderer.invoke(WEB_UI_SETTINGS_CHANNELS.get),
    save: (update) => ipcRenderer.invoke(WEB_UI_SETTINGS_CHANNELS.save, update),
  };
}
