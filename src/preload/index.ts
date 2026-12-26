import { contextBridge, ipcRenderer } from 'electron';
import type {
  AddDownloadRequest,
  AppSettings,
  AppStateSnapshot,
  DownloadItem,
  GrabberLink,
  IdmApi,
  QueueConfig,
} from '../shared/types';

const api: IdmApi = {
  getState: () => ipcRenderer.invoke('idm:get-state'),
  addDownload: (req: AddDownloadRequest) => ipcRenderer.invoke('idm:add-download', req),
  addBatchDownloads: (reqs: AddDownloadRequest[]) => ipcRenderer.invoke('idm:add-batch-downloads', reqs),
  updateDownload: (id, patch) => ipcRenderer.invoke('idm:update-download', id, patch),
  startDownload: (id: string) => ipcRenderer.invoke('idm:start-download', id),
  pauseDownload: (id: string) => ipcRenderer.invoke('idm:pause-download', id),
  pauseAll: () => ipcRenderer.invoke('idm:pause-all'),
  resumeAll: () => ipcRenderer.invoke('idm:resume-all'),
  cancelDownload: (id: string) => ipcRenderer.invoke('idm:cancel-download', id),
  deleteDownload: (id: string, deleteFile: boolean) => ipcRenderer.invoke('idm:delete-download', id, deleteFile),
  deleteCompleted: (deleteFiles: boolean) => ipcRenderer.invoke('idm:delete-completed', deleteFiles),
  openFile: (id: string) => ipcRenderer.invoke('idm:open-file', id),
  showInFolder: (id: string) => ipcRenderer.invoke('idm:show-in-folder', id),
  computeChecksum: (id: string) => ipcRenderer.invoke('idm:compute-checksum', id),
  probeUrl: (url, headers, auth) => ipcRenderer.invoke('idm:probe-url', url, headers, auth),
  selectFolder: (defaultPath?: string) => ipcRenderer.invoke('idm:select-folder', defaultPath),
  startQueue: (queueId: string) => ipcRenderer.invoke('idm:start-queue', queueId),
  stopQueue: (queueId: string) => ipcRenderer.invoke('idm:stop-queue', queueId),
  saveQueue: (queue: QueueConfig) => ipcRenderer.invoke('idm:save-queue', queue),
  deleteQueue: (queueId: string) => ipcRenderer.invoke('idm:delete-queue', queueId),
  moveQueueItem: (id: string, queueId: string) => ipcRenderer.invoke('idm:move-queue-item', id, queueId),
  saveSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke('idm:save-settings', patch),
  crawlSite: (opts: {
    startUrl: string;
    depth: number;
    sameDomainOnly: boolean;
    filterTypes: GrabberLink['type'][];
    name?: string;
  }) => ipcRenderer.invoke('idm:crawl-site', opts),
  deleteGrabberProject: (id: string) => ipcRenderer.invoke('idm:delete-grabber-project', id),
  getClipboardUrl: () => ipcRenderer.invoke('idm:get-clipboard-url'),
  openExternal: (url: string) => ipcRenderer.invoke('idm:open-external', url),
  getExtensionPath: () => ipcRenderer.invoke('idm:get-extension-path'),
  onStateUpdate: (cb: (snapshot: AppStateSnapshot) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, snapshot: AppStateSnapshot) => cb(snapshot);
    ipcRenderer.on('idm:state-update', handler);
    return () => ipcRenderer.removeListener('idm:state-update', handler);
  },
  onDownloadComplete: (cb: (item: DownloadItem) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, item: DownloadItem) => cb(item);
    ipcRenderer.on('idm:download-complete', handler);
    return () => ipcRenderer.removeListener('idm:download-complete', handler);
  },
  onClipboardUrl: (cb: (url: string) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, url: string) => cb(url);
    ipcRenderer.on('idm:clipboard-url', handler);
    return () => ipcRenderer.removeListener('idm:clipboard-url', handler);
  },
};

contextBridge.exposeInMainWorld('idm', api);
