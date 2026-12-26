import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AppSettings,
  DownloadItem,
  GrabberProject,
  QueueConfig,
} from '../shared/types';
import { DEFAULT_CATEGORY_RULES } from '../shared/utils';

export interface PersistedState {
  downloads: DownloadItem[];
  queues: QueueConfig[];
  settings: AppSettings;
  grabberProjects: GrabberProject[];
}

export function createDefaultSettings(baseDownloadDir?: string): AppSettings {
  const downloadsRoot = baseDownloadDir || path.join(os.homedir(), 'Downloads', 'fast download');
  const tempDir = path.join(downloadsRoot, '.temp');
  return {
    theme: 'dark',
    defaultSaveDir: downloadsRoot,
    tempDir,
    defaultMaxConnections: 8,
    maxRetries: 5,
    retryDelayMs: 1200,
    clipboardWatch: true,
    clipboardExtensions: [
      'zip', 'rar', '7z', 'tar', 'gz', 'iso',
      'exe', 'msi', 'dmg', 'apk',
      'mp4', 'mkv', 'avi', 'mov', 'webm', 'mp3', 'flac', 'wav',
      'pdf', 'docx', 'xlsx', 'pptx',
    ],
    startMinimized: false,
    minimizeToTray: true,
    showCompleteDialog: true,
    playSoundOnComplete: true,
    globalSpeedLimitEnabled: false,
    globalSpeedLimitBps: 2 * 1024 * 1024, // 2 MB/s default when enabled
    bridgePort: 41923,
    bridgeToken: crypto.randomBytes(12).toString('hex'),
    bridgeEnabled: true,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) fast-download/1.0',
    proxy: {
      enabled: false,
      host: '',
      port: 8080,
    },
    categories: DEFAULT_CATEGORY_RULES.map((rule) => ({
      ...rule,
      saveDir: path.join(downloadsRoot, rule.category),
    })),
  };
}

export function createDefaultQueues(): QueueConfig[] {
  return [
    {
      id: 'main',
      name: 'Main Download Queue',
      maxSimultaneous: 4,
      running: true,
      scheduleEnabled: false,
      startTime: '02:00',
      stopTime: '06:00',
      days: [0, 1, 2, 3, 4, 5, 6],
      onCompleteAction: 'notify',
    },
    {
      id: 'sync',
      name: 'Synchronization Queue',
      maxSimultaneous: 2,
      running: false,
      scheduleEnabled: false,
      startTime: '03:00',
      stopTime: '05:00',
      days: [1, 2, 3, 4, 5],
      onCompleteAction: 'none',
    },
  ];
}

export class JsonStore {
  private readonly filePath: string;
  private saveTimer: NodeJS.Timeout | null = null;
  public state: PersistedState;

  constructor(userDataDir: string, defaultDownloadDir?: string) {
    this.filePath = path.join(userDataDir, 'idm-store.json');
    this.state = this.load(defaultDownloadDir);
  }

  private load(defaultDownloadDir?: string): PersistedState {
    const defaultSettings = createDefaultSettings(defaultDownloadDir);
    const defaultQueues = createDefaultQueues();
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        const downloads = Array.isArray(parsed.downloads)
          ? parsed.downloads.map((d) => ({
              ...d,
              // Any download that was in-flight when app closed becomes paused so user can resume
              status:
                d.status === 'downloading' || d.status === 'connecting' || d.status === 'merging'
                  ? 'paused'
                  : d.status,
              speed: 0,
              eta: -1,
            }))
          : [];
        return {
          downloads,
          queues: Array.isArray(parsed.queues) && parsed.queues.length > 0 ? parsed.queues : defaultQueues,
          settings: {
            ...defaultSettings,
            ...(parsed.settings ?? {}),
            proxy: { ...defaultSettings.proxy, ...(parsed.settings?.proxy ?? {}) },
            categories:
              Array.isArray(parsed.settings?.categories) && parsed.settings.categories.length > 0
                ? parsed.settings.categories
                : defaultSettings.categories,
          },
          grabberProjects: Array.isArray(parsed.grabberProjects) ? parsed.grabberProjects : [],
        };
      }
    } catch {
      // fall through to defaults on corrupted file
    }
    return {
      downloads: [],
      queues: defaultQueues,
      settings: defaultSettings,
      grabberProjects: [],
    };
  }

  public scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 300);
  }

  public saveNow(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf-8');
      fs.renameSync(tmp, this.filePath);
    } catch {
      // ignore disk write errors transiently
    }
  }
}
