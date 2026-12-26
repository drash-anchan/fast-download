import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray,
} from 'electron';
import type {
  AddDownloadRequest,
  AppSettings,
  AppStateSnapshot,
  DownloadItem,
  GrabberLink,
  QueueConfig,
} from '../shared/types';
import {
  categorizeFileName,
  extractFileNameFromUrl,
  isDownloadableClipboardUrl,
  isValidHttpUrl,
} from '../shared/utils';
import { ExtensionBridgeServer } from './bridgeServer';
import {
  buildUniqueFilePath,
  computeFileChecksums,
  DownloadEngine,
} from './downloadEngine';
import { crawlWebsite } from './siteGrabber';
import { TokenBucketLimiter } from './speedLimiter';
import { JsonStore } from './store';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let store: JsonStore;
let engine: DownloadEngine;
let globalLimiter: TokenBucketLimiter;
let bridge: ExtensionBridgeServer;
let clipboardTimer: NodeJS.Timeout | null = null;
let schedulerTimer: NodeJS.Timeout | null = null;
let lastClipboardText = '';
let lastBroadcastAt = 0;

function getCategorySaveDir(category: DownloadItem['category']): string {
  const rule = store.state.settings.categories.find((c) => c.category === category);
  if (rule?.saveDir) return rule.saveDir;
  return store.state.settings.defaultSaveDir;
}

function getSnapshot(): AppStateSnapshot {
  return {
    downloads: store.state.downloads,
    queues: store.state.queues,
    settings: store.state.settings,
    grabberProjects: store.state.grabberProjects,
    bridgeStatus: bridge ? bridge.getStatus() : { running: false, port: store.state.settings.bridgePort, url: '' },
  };
}

function broadcastState(force = false): void {
  const now = Date.now();
  if (!force && now - lastBroadcastAt < 180) return;
  lastBroadcastAt = now;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('idm:state-update', getSnapshot());
  }
}

function notifyComplete(item: DownloadItem): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('idm:download-complete', item);
  }
  if (Notification.isSupported()) {
    new Notification({
      title: 'Download Complete',
      body: item.fileName,
    }).show();
  }
  if (item.completionOptions.openFile) {
    shell.openPath(item.savePath).catch(() => {});
  } else if (item.completionOptions.openFolder) {
    shell.showItemInFolder(item.savePath);
  }
}

function processQueues(): void {
  for (const queue of store.state.queues) {
    if (!queue.running) continue;
    const queueItems = store.state.downloads.filter((d) => d.queueId === queue.id);
    const activeCount = queueItems.filter(
      (d) => engine.isActive(d.id) || d.status === 'downloading' || d.status === 'connecting' || d.status === 'merging'
    ).length;
    const availableSlots = Math.max(0, queue.maxSimultaneous - activeCount);
    if (availableSlots <= 0) continue;

    const queued = queueItems.filter((d) => d.status === 'queued').slice(0, availableSlots);
    for (const item of queued) {
      engine.start(item);
    }

    // Check if queue finished all pending items
    if (activeCount === 0 && queued.length === 0) {
      const hasAnyQueued = queueItems.some((d) => d.status === 'queued');
      if (!hasAnyQueued && queue.scheduleEnabled) {
        if (queue.onCompleteAction === 'exit') {
          isQuitting = true;
          app.quit();
        }
      }
    }
  }
}

function checkSchedules(): void {
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const day = now.getDay();

  let changed = false;
  for (const q of store.state.queues) {
    if (!q.scheduleEnabled) continue;
    const dayMatches = q.oneTimeDate ? q.oneTimeDate === todayStr : q.days.includes(day);
    if (!dayMatches) continue;
    if (q.startTime === hhmm && !q.running) {
      q.running = true;
      changed = true;
    }
    if (q.stopTime === hhmm && q.running) {
      q.running = false;
      for (const item of store.state.downloads) {
        if (item.queueId === q.id && engine.isActive(item.id)) {
          engine.pause(item.id);
        }
      }
      changed = true;
    }
  }
  if (changed) {
    store.scheduleSave();
    processQueues();
    broadcastState(true);
  }
}

function addDownloadItem(req: AddDownloadRequest): DownloadItem {
  const url = req.url.trim();
  if (!isValidHttpUrl(url)) {
    throw new Error('Please enter a valid http:// or https:// URL.');
  }

  const rawFileName = req.fileName?.trim() || extractFileNameFromUrl(url);
  const category = req.category || categorizeFileName(rawFileName, store.state.settings.categories);
  const saveDir = req.saveDir?.trim() || getCategorySaveDir(category);
  const unique = buildUniqueFilePath(saveDir, rawFileName);
  const queueId = req.queueId || 'main';
  const now = Date.now();

  const item: DownloadItem = {
    id: crypto.randomUUID(),
    url,
    fileName: unique.fileName,
    saveDir,
    savePath: unique.savePath,
    tempDir: store.state.settings.tempDir,
    category,
    queueId,
    description: req.description?.trim() || '',
    status: 'queued',
    totalSize: -1,
    downloadedSize: 0,
    speed: 0,
    eta: -1,
    resumable: false,
    maxConnections: req.maxConnections || store.state.settings.defaultMaxConnections,
    speedLimitBps: req.speedLimitBps || 0,
    segments: [],
    retries: 0,
    maxRetries: store.state.settings.maxRetries,
    createdAt: now,
    lastTryAt: now,
    headers: req.headers,
    auth: req.auth,
    completionOptions: {
      showCompleteDialog: req.completionOptions?.showCompleteDialog ?? store.state.settings.showCompleteDialog,
      playSound: req.completionOptions?.playSound ?? store.state.settings.playSoundOnComplete,
      openFile: req.completionOptions?.openFile ?? false,
      openFolder: req.completionOptions?.openFolder ?? false,
    },
  };

  store.state.downloads.unshift(item);
  store.scheduleSave();

  if (req.startImmediately !== false) {
    engine.start(item);
  } else {
    processQueues();
  }
  broadcastState(true);
  return item;
}

function createTrayIcon(): Electron.NativeImage {
  // Simple 16x16 blue arrow PNG encoded inline as base64 data URL
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <rect width="32" height="32" rx="7" fill="#0f62c9"/>
    <path d="M16 6v13m0 0l-5.5-5.5M16 19l5.5-5.5M7 24h18" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  </svg>`;
  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
}

function createTray(): void {
  tray = new Tray(createTrayIcon());
  tray.setToolTip('fast download');
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show fast download',
      click: () => {
        if (!mainWindow) createWindow();
        mainWindow?.show();
        mainWindow?.focus();
      },
    },
    { type: 'separator' },
    {
      label: 'Resume All',
      click: () => {
        for (const item of store.state.downloads) {
          if (item.status === 'paused' || item.status === 'error' || item.status === 'queued') {
            engine.start(item);
          }
        }
        broadcastState(true);
      },
    },
    {
      label: 'Stop All',
      click: () => {
        for (const item of store.state.downloads) {
          if (engine.isActive(item.id)) engine.pause(item.id);
        }
        broadcastState(true);
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => {
    if (!mainWindow) createWindow();
    mainWindow?.show();
    mainWindow?.focus();
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 720,
    minWidth: 880,
    minHeight: 540,
    title: 'fast download',
    icon: createTrayIcon(),
    backgroundColor: '#0f172a',
    show: !store.state.settings.startMinimized,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  const isDev = process.argv.includes('--dev');
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
  }

  mainWindow.on('close', (e) => {
    if (!isQuitting && store.state.settings.minimizeToTray && tray) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function startClipboardWatcher(): void {
  if (clipboardTimer) clearInterval(clipboardTimer);
  lastClipboardText = clipboard.readText().trim();
  clipboardTimer = setInterval(() => {
    if (!store.state.settings.clipboardWatch) return;
    const text = clipboard.readText().trim();
    if (!text || text === lastClipboardText) return;
    lastClipboardText = text;
    if (isDownloadableClipboardUrl(text, store.state.settings.clipboardExtensions)) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('idm:clipboard-url', text);
        if (!mainWindow.isVisible()) mainWindow.show();
      }
    }
  }, 1500);
}

function registerIpcHandlers(): void {
  ipcMain.handle('idm:get-state', () => getSnapshot());

  ipcMain.handle('idm:add-download', (_e, req: AddDownloadRequest) => addDownloadItem(req));

  ipcMain.handle('idm:add-batch-downloads', (_e, reqs: AddDownloadRequest[]) => {
    const items = reqs.map((req) => addDownloadItem(req));
    broadcastState(true);
    return items;
  });

  ipcMain.handle('idm:update-download', (_e, id: string, patch: Partial<DownloadItem>) => {
    const item = store.state.downloads.find((d) => d.id === id);
    if (!item) return null;
    if (patch.description !== undefined) item.description = patch.description;
    if (patch.category !== undefined) item.category = patch.category;
    if (patch.queueId !== undefined) item.queueId = patch.queueId;
    if (patch.maxConnections !== undefined) item.maxConnections = Math.max(1, Math.min(32, patch.maxConnections));
    if (patch.speedLimitBps !== undefined) {
      item.speedLimitBps = Math.max(0, patch.speedLimitBps);
      engine.updateItemSpeedLimit(item.id, item.speedLimitBps);
    }
    if (patch.url !== undefined && isValidHttpUrl(patch.url)) item.url = patch.url;
    if (patch.fileName !== undefined && patch.fileName.trim()) {
      item.fileName = patch.fileName.trim();
      item.savePath = path.join(item.saveDir, item.fileName);
    }
    if (patch.saveDir !== undefined && patch.saveDir.trim()) {
      item.saveDir = patch.saveDir.trim();
      item.savePath = path.join(item.saveDir, item.fileName);
    }
    if (patch.completionOptions) {
      item.completionOptions = { ...item.completionOptions, ...patch.completionOptions };
    }
    store.scheduleSave();
    broadcastState(true);
    return item;
  });

  ipcMain.handle('idm:start-download', (_e, id: string) => {
    const item = store.state.downloads.find((d) => d.id === id);
    if (!item) return;
    if (item.status === 'completed') return;
    engine.start(item);
    broadcastState(true);
  });

  ipcMain.handle('idm:pause-download', (_e, id: string) => {
    engine.pause(id);
    const item = store.state.downloads.find((d) => d.id === id);
    if (item && item.status === 'queued') {
      item.status = 'paused';
    }
    store.scheduleSave();
    broadcastState(true);
  });

  ipcMain.handle('idm:pause-all', () => {
    for (const item of store.state.downloads) {
      if (engine.isActive(item.id)) engine.pause(item.id);
      else if (item.status === 'queued') item.status = 'paused';
    }
    store.scheduleSave();
    broadcastState(true);
  });

  ipcMain.handle('idm:resume-all', () => {
    for (const item of store.state.downloads) {
      if (item.status === 'paused' || item.status === 'error' || item.status === 'queued') {
        engine.start(item);
      }
    }
    store.scheduleSave();
    broadcastState(true);
  });

  ipcMain.handle('idm:cancel-download', (_e, id: string) => {
    const item = store.state.downloads.find((d) => d.id === id);
    if (!item) return;
    engine.cancel(id);
    engine.cleanupTempFiles(item);
    item.status = 'cancelled';
    item.speed = 0;
    item.eta = -1;
    store.scheduleSave();
    broadcastState(true);
  });

  ipcMain.handle('idm:delete-download', (_e, id: string, deleteFile: boolean) => {
    const idx = store.state.downloads.findIndex((d) => d.id === id);
    if (idx === -1) return;
    const [item] = store.state.downloads.splice(idx, 1);
    if (engine.isActive(id)) engine.cancel(id);
    engine.cleanupTempFiles(item);
    if (deleteFile && item.savePath && fs.existsSync(item.savePath)) {
      try {
        fs.unlinkSync(item.savePath);
      } catch {
        // ignore
      }
    }
    store.scheduleSave();
    broadcastState(true);
  });

  ipcMain.handle('idm:delete-completed', (_e, deleteFiles: boolean) => {
    const remaining: DownloadItem[] = [];
    for (const item of store.state.downloads) {
      if (item.status === 'completed') {
        if (deleteFiles && item.savePath && fs.existsSync(item.savePath)) {
          try {
            fs.unlinkSync(item.savePath);
          } catch {
            // ignore
          }
        }
      } else {
        remaining.push(item);
      }
    }
    store.state.downloads = remaining;
    store.scheduleSave();
    broadcastState(true);
  });

  ipcMain.handle('idm:open-file', async (_e, id: string) => {
    const item = store.state.downloads.find((d) => d.id === id);
    if (!item) return 'Download not found';
    if (!fs.existsSync(item.savePath)) return 'File no longer exists on disk';
    return await shell.openPath(item.savePath);
  });

  ipcMain.handle('idm:show-in-folder', (_e, id: string) => {
    const item = store.state.downloads.find((d) => d.id === id);
    if (!item) return;
    if (fs.existsSync(item.savePath)) {
      shell.showItemInFolder(item.savePath);
    } else if (fs.existsSync(item.saveDir)) {
      shell.openPath(item.saveDir);
    }
  });

  ipcMain.handle('idm:compute-checksum', async (_e, id: string) => {
    const item = store.state.downloads.find((d) => d.id === id);
    if (!item || !fs.existsSync(item.savePath)) {
      throw new Error('Completed file not found on disk');
    }
    const checksum = await computeFileChecksums(item.savePath);
    item.checksum = checksum;
    store.scheduleSave();
    broadcastState(true);
    return checksum;
  });

  ipcMain.handle('idm:probe-url', async (_e, url: string, headers?: Record<string, string>, auth?: DownloadItem['auth']) => {
    if (!isValidHttpUrl(url)) throw new Error('Invalid HTTP/HTTPS URL');
    const info = await engine.probeUrl(url, headers, auth);
    return {
      ...info,
      category: categorizeFileName(info.fileName, store.state.settings.categories),
    };
  });

  ipcMain.handle('idm:select-folder', async (_e, defaultPath?: string) => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: defaultPath || store.state.settings.defaultSaveDir,
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('idm:start-queue', (_e, queueId: string) => {
    const q = store.state.queues.find((x) => x.id === queueId);
    if (!q) return;
    q.running = true;
    store.scheduleSave();
    processQueues();
    broadcastState(true);
  });

  ipcMain.handle('idm:stop-queue', (_e, queueId: string) => {
    const q = store.state.queues.find((x) => x.id === queueId);
    if (!q) return;
    q.running = false;
    for (const item of store.state.downloads) {
      if (item.queueId === queueId && engine.isActive(item.id)) {
        engine.pause(item.id);
      }
    }
    store.scheduleSave();
    broadcastState(true);
  });

  ipcMain.handle('idm:save-queue', (_e, queue: QueueConfig) => {
    const idx = store.state.queues.findIndex((x) => x.id === queue.id);
    if (idx >= 0) store.state.queues[idx] = queue;
    else store.state.queues.push(queue);
    store.scheduleSave();
    processQueues();
    broadcastState(true);
    return store.state.queues;
  });

  ipcMain.handle('idm:delete-queue', (_e, queueId: string) => {
    if (queueId === 'main') return store.state.queues;
    store.state.queues = store.state.queues.filter((x) => x.id !== queueId);
    for (const item of store.state.downloads) {
      if (item.queueId === queueId) item.queueId = 'main';
    }
    store.scheduleSave();
    broadcastState(true);
    return store.state.queues;
  });

  ipcMain.handle('idm:move-queue-item', (_e, id: string, queueId: string) => {
    const item = store.state.downloads.find((d) => d.id === id);
    if (!item) return;
    item.queueId = queueId;
    store.scheduleSave();
    processQueues();
    broadcastState(true);
  });

  ipcMain.handle('idm:save-settings', async (_e, patch: Partial<AppSettings>) => {
    store.state.settings = {
      ...store.state.settings,
      ...patch,
      proxy: {
        ...store.state.settings.proxy,
        ...(patch.proxy ?? {}),
      },
      categories: patch.categories ?? store.state.settings.categories,
    };
    const limitBps = store.state.settings.globalSpeedLimitEnabled
      ? store.state.settings.globalSpeedLimitBps
      : 0;
    globalLimiter.setRate(limitBps);
    bridge.setToken(store.state.settings.bridgeToken);
    if (store.state.settings.bridgeEnabled && !bridge.getStatus().running) {
      await bridge.start();
    } else if (!store.state.settings.bridgeEnabled && bridge.getStatus().running) {
      await bridge.stop();
    }
    store.scheduleSave();
    broadcastState(true);
    return store.state.settings;
  });

  ipcMain.handle('idm:crawl-site', async (_e, opts: {
    startUrl: string;
    depth: number;
    sameDomainOnly: boolean;
    filterTypes: GrabberLink['type'][];
    name?: string;
  }) => {
    const project = await crawlWebsite({
      ...opts,
      userAgent: store.state.settings.userAgent,
    });
    store.state.grabberProjects.unshift(project);
    store.scheduleSave();
    broadcastState(true);
    return project;
  });

  ipcMain.handle('idm:delete-grabber-project', (_e, id: string) => {
    store.state.grabberProjects = store.state.grabberProjects.filter((p) => p.id !== id);
    store.scheduleSave();
    broadcastState(true);
  });

  ipcMain.handle('idm:get-clipboard-url', () => {
    const text = clipboard.readText().trim();
    return isValidHttpUrl(text) ? text : null;
  });

  ipcMain.handle('idm:open-external', (_e, url: string) => {
    if (isValidHttpUrl(url)) return shell.openExternal(url);
  });

  ipcMain.handle('idm:get-extension-path', () => {
    return app.isPackaged
      ? path.join(process.resourcesPath, 'browser-extension')
      : path.join(app.getAppPath(), 'browser-extension');
  });
}

async function bootstrap(): Promise<void> {
  const defaultDlDir = path.join(app.getPath('downloads'), 'fast download');
  store = new JsonStore(app.getPath('userData'), defaultDlDir);

  globalLimiter = new TokenBucketLimiter(
    store.state.settings.globalSpeedLimitEnabled ? store.state.settings.globalSpeedLimitBps : 0
  );

  engine = new DownloadEngine({
    userAgent: store.state.settings.userAgent,
    globalLimiter,
    getProxy: () => store.state.settings.proxy,
    retryDelayMs: store.state.settings.retryDelayMs,
  });

  engine.on('progress', () => {
    broadcastState(false);
  });

  engine.on('update', (item: DownloadItem) => {
    const resolvedCategory = categorizeFileName(item.fileName, store.state.settings.categories);
    if (item.category === 'General' && resolvedCategory !== 'General') {
      item.category = resolvedCategory;
      if (item.status !== 'completed') {
        const nextDir = getCategorySaveDir(resolvedCategory);
        if (item.saveDir === store.state.settings.defaultSaveDir && nextDir !== item.saveDir) {
          const unique = buildUniqueFilePath(nextDir, item.fileName);
          item.saveDir = nextDir;
          item.fileName = unique.fileName;
          item.savePath = unique.savePath;
        }
      }
    }
    store.scheduleSave();
    processQueues();
    broadcastState(true);
  });

  engine.on('complete', (item: DownloadItem) => {
    store.scheduleSave();
    processQueues();
    broadcastState(true);
    notifyComplete(item);
  });

  engine.on('error', () => {
    store.scheduleSave();
    processQueues();
    broadcastState(true);
  });

  bridge = new ExtensionBridgeServer(
    store.state.settings.bridgePort,
    store.state.settings.bridgeToken,
    {
      onAddDownload: async (req) => {
        if (mainWindow && !mainWindow.isVisible()) mainWindow.show();
        return addDownloadItem(req);
      },
      onGetStats: () => ({
        activeCount: engine.getActiveCount(),
        totalCount: store.state.downloads.length,
        version: app.getVersion(),
      }),
    }
  );

  if (store.state.settings.bridgeEnabled) {
    await bridge.start();
  }

  registerIpcHandlers();
  createTray();
  createWindow();
  startClipboardWatcher();
  schedulerTimer = setInterval(checkSchedules, 20000);
}

app.whenReady().then(bootstrap);

app.on('before-quit', async () => {
  isQuitting = true;
  if (clipboardTimer) clearInterval(clipboardTimer);
  if (schedulerTimer) clearInterval(schedulerTimer);
  for (const item of store.state.downloads) {
    if (engine.isActive(item.id)) engine.pause(item.id);
  }
  store.saveNow();
  await bridge?.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});
