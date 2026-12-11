import { ipcRenderer } from 'electron';

import { DEV_PIPELINE_CHANNELS, type DevPipelineApi } from '../contracts';

export function createDevPipelineBridge(): DevPipelineApi {
  return {
    get: () => ipcRenderer.invoke(DEV_PIPELINE_CHANNELS.get),
    saveConnection: (update) => ipcRenderer.invoke(DEV_PIPELINE_CHANNELS.saveConnection, update),
    removeConnection: (id) => ipcRenderer.invoke(DEV_PIPELINE_CHANNELS.removeConnection, id),
    saveGrant: (grant) => ipcRenderer.invoke(DEV_PIPELINE_CHANNELS.saveGrant, grant),
    removeGrant: (teamName, connectionId) =>
      ipcRenderer.invoke(DEV_PIPELINE_CHANNELS.removeGrant, teamName, connectionId),
  };
}
