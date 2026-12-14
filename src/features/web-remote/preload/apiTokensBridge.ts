import { ipcRenderer } from 'electron';

import { API_TOKEN_CHANNELS, type ApiTokensApi } from '../contracts/apiTokens';

export function createApiTokensBridge(): ApiTokensApi {
  if ('browserTokens' in ipcRenderer) return ipcRenderer.browserTokens as ApiTokensApi;
  return {
    getPaidActivation: () => ipcRenderer.invoke(API_TOKEN_CHANNELS.getPaidActivation),
    setPaidActivation: (enabled) =>
      ipcRenderer.invoke(API_TOKEN_CHANNELS.setPaidActivation, enabled),
    listApiTokens: () => ipcRenderer.invoke(API_TOKEN_CHANNELS.list),
    createApiToken: (request) => ipcRenderer.invoke(API_TOKEN_CHANNELS.create, request),
    revokeApiToken: (id) => ipcRenderer.invoke(API_TOKEN_CHANNELS.revoke, id),
    getApiOrigins: () => ipcRenderer.invoke(API_TOKEN_CHANNELS.getOrigins),
    setApiOrigins: (origins) => ipcRenderer.invoke(API_TOKEN_CHANNELS.setOrigins, origins),
  };
}
