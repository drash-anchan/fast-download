export type DownloadCategory =
  | 'Compressed'
  | 'Documents'
  | 'Music'
  | 'Programs'
  | 'Video'
  | 'General';

export type DownloadStatus =
  | 'queued'
  | 'connecting'
  | 'downloading'
  | 'merging'
  | 'paused'
  | 'completed'
  | 'error'
  | 'cancelled';

export interface SegmentState {
  id: number;
  start: number;
  end: number; // inclusive; -1 when total size is unknown
  downloaded: number;
  status: 'idle' | 'connecting' | 'receiving' | 'paused' | 'completed' | 'error';
  speed: number; // bytes/sec
  error?: string;
}

export interface DownloadCompletionOptions {
  showCompleteDialog: boolean;
  playSound: boolean;
  openFile: boolean;
  openFolder: boolean;
}

export interface DownloadAuth {
  username?: string;
  password?: string;
}

export interface DownloadItem {
  id: string;
  url: string;
  finalUrl?: string;
  fileName: string;
  saveDir: string;
  savePath: string;
  tempDir: string;
  category: DownloadCategory;
  queueId: string;
  description: string;
  status: DownloadStatus;
  totalSize: number; // -1 if unknown
  downloadedSize: number;
  speed: number; // bytes/sec
  eta: number; // seconds, -1 if unknown
  resumable: boolean;
  maxConnections: number;
  speedLimitBps: number; // 0 = unlimited
  segments: SegmentState[];
  mimeType?: string;
  etag?: string;
  lastModified?: string;
  error?: string;
  retries: number;
  maxRetries: number;
  createdAt: number;
  lastTryAt: number;
  completedAt?: number;
  headers?: Record<string, string>;
  auth?: DownloadAuth;
  checksum?: {
    md5?: string;
    sha1?: string;
    sha256?: string;
  };
  completionOptions: DownloadCompletionOptions;
}

export interface QueueConfig {
  id: string;
  name: string;
  maxSimultaneous: number;
  running: boolean;
  scheduleEnabled: boolean;
  startTime: string; // HH:MM
  stopTime: string; // HH:MM
  days: number[]; // 0 (Sun) - 6 (Sat)
  oneTimeDate?: string; // YYYY-MM-DD
  onCompleteAction: 'none' | 'notify' | 'exit';
}

export interface CategoryRule {
  category: Exclude<DownloadCategory, 'General'>;
  extensions: string[];
  saveDir: string;
}

export interface ProxySettings {
  enabled: boolean;
  host: string;
  port: number;
  username?: string;
  password?: string;
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  defaultSaveDir: string;
  tempDir: string;
  defaultMaxConnections: number;
  maxRetries: number;
  retryDelayMs: number;
  clipboardWatch: boolean;
  clipboardExtensions: string[];
  startMinimized: boolean;
  minimizeToTray: boolean;
  showCompleteDialog: boolean;
  playSoundOnComplete: boolean;
  globalSpeedLimitEnabled: boolean;
  globalSpeedLimitBps: number; // bytes/sec
  bridgePort: number;
  bridgeToken: string;
  bridgeEnabled: boolean;
  userAgent: string;
  proxy: ProxySettings;
  categories: CategoryRule[];
}

export interface GrabberLink {
  url: string;
  fileName: string;
  type: 'image' | 'audio' | 'video' | 'archive' | 'document' | 'other';
  extension: string;
  sourcePage: string;
  selected: boolean;
}

export interface GrabberProject {
  id: string;
  name: string;
  startUrl: string;
  depth: number;
  sameDomainOnly: boolean;
  filterTypes: GrabberLink['type'][];
  links: GrabberLink[];
  createdAt: number;
}

export interface AppStateSnapshot {
  downloads: DownloadItem[];
  queues: QueueConfig[];
  settings: AppSettings;
  grabberProjects: GrabberProject[];
  bridgeStatus: {
    running: boolean;
    port: number;
    url: string;
    lastRequestAt?: number;
  };
}

export interface AddDownloadRequest {
  url: string;
  fileName?: string;
  saveDir?: string;
  category?: DownloadCategory;
  queueId?: string;
  description?: string;
  startImmediately?: boolean;
  maxConnections?: number;
  speedLimitBps?: number;
  headers?: Record<string, string>;
  auth?: DownloadAuth;
  completionOptions?: Partial<DownloadCompletionOptions>;
}

export interface IdmApi {
  getState: () => Promise<AppStateSnapshot>;
  addDownload: (req: AddDownloadRequest) => Promise<DownloadItem>;
  addBatchDownloads: (reqs: AddDownloadRequest[]) => Promise<DownloadItem[]>;
  updateDownload: (id: string, patch: Partial<Pick<DownloadItem, 'description' | 'category' | 'queueId' | 'maxConnections' | 'speedLimitBps' | 'url' | 'fileName' | 'saveDir' | 'completionOptions'>>) => Promise<DownloadItem | null>;
  startDownload: (id: string) => Promise<void>;
  pauseDownload: (id: string) => Promise<void>;
  pauseAll: () => Promise<void>;
  resumeAll: () => Promise<void>;
  cancelDownload: (id: string) => Promise<void>;
  deleteDownload: (id: string, deleteFile: boolean) => Promise<void>;
  deleteCompleted: (deleteFiles: boolean) => Promise<void>;
  openFile: (id: string) => Promise<string>;
  showInFolder: (id: string) => Promise<void>;
  computeChecksum: (id: string) => Promise<{ md5: string; sha1: string; sha256: string }>;
  probeUrl: (url: string, headers?: Record<string, string>, auth?: DownloadAuth) => Promise<{
    fileName: string;
    totalSize: number;
    resumable: boolean;
    mimeType?: string;
    finalUrl: string;
    category: DownloadCategory;
  }>;
  selectFolder: (defaultPath?: string) => Promise<string | null>;
  startQueue: (queueId: string) => Promise<void>;
  stopQueue: (queueId: string) => Promise<void>;
  saveQueue: (queue: QueueConfig) => Promise<QueueConfig[]>;
  deleteQueue: (queueId: string) => Promise<QueueConfig[]>;
  moveQueueItem: (id: string, queueId: string) => Promise<void>;
  saveSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  crawlSite: (opts: {
    startUrl: string;
    depth: number;
    sameDomainOnly: boolean;
    filterTypes: GrabberLink['type'][];
    name?: string;
  }) => Promise<GrabberProject>;
  deleteGrabberProject: (id: string) => Promise<void>;
  getClipboardUrl: () => Promise<string | null>;
  openExternal: (url: string) => Promise<void>;
  getExtensionPath: () => Promise<string>;
  onStateUpdate: (cb: (snapshot: AppStateSnapshot) => void) => () => void;
  onDownloadComplete: (cb: (item: DownloadItem) => void) => () => void;
  onClipboardUrl: (cb: (url: string) => void) => () => void;
}

declare global {
  interface Window {
    idm: IdmApi;
  }
}
