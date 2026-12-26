import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import type {
  DownloadAuth,
  DownloadItem,
  ProxySettings,
  SegmentState,
} from '../shared/types';
import {
  ensureFileExtension,
  extractFileNameFromUrl,
  getExtension,
  parseContentDispositionFileName,
  sanitizeFileName,
} from '../shared/utils';
import { TokenBucketLimiter, sleepAbortable } from './speedLimiter';

export interface ProbeResult {
  fileName: string;
  totalSize: number;
  resumable: boolean;
  mimeType?: string;
  etag?: string;
  lastModified?: string;
  finalUrl: string;
}

export interface EngineOptions {
  userAgent: string;
  globalLimiter: TokenBucketLimiter;
  getProxy?: () => ProxySettings;
  retryDelayMs?: number;
}

interface ActiveTask {
  item: DownloadItem;
  abortController: AbortController;
  itemLimiter: TokenBucketLimiter;
  pausedByUser: boolean;
  cancelledByUser: boolean;
  speedTimer?: NodeJS.Timeout;
  lastBytes: number;
  lastTick: number;
  segmentLastBytes: Map<number, number>;
}

const MAX_REDIRECTS = 10;
const MIN_SEGMENT_SIZE = 128 * 1024; // 128 KB

export function buildUniqueFilePath(saveDir: string, fileName: string): { fileName: string; savePath: string } {
  const safeName = sanitizeFileName(fileName);
  const candidate = path.join(saveDir, safeName);
  if (!fs.existsSync(candidate)) {
    return { fileName: safeName, savePath: candidate };
  }
  const ext = path.extname(safeName);
  const base = path.basename(safeName, ext);
  for (let i = 1; i < 10000; i++) {
    const nextName = `${base} (${i})${ext}`;
    const nextPath = path.join(saveDir, nextName);
    if (!fs.existsSync(nextPath)) {
      return { fileName: nextName, savePath: nextPath };
    }
  }
  const fallback = `${base}_${Date.now()}${ext}`;
  return { fileName: fallback, savePath: path.join(saveDir, fallback) };
}

export async function computeFileChecksums(filePath: string): Promise<{ md5: string; sha1: string; sha256: string }> {
  return new Promise((resolve, reject) => {
    const md5 = crypto.createHash('md5');
    const sha1 = crypto.createHash('sha1');
    const sha256 = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => {
      md5.update(chunk);
      sha1.update(chunk);
      sha256.update(chunk);
    });
    stream.on('end', () => {
      resolve({
        md5: md5.digest('hex'),
        sha1: sha1.digest('hex'),
        sha256: sha256.digest('hex'),
      });
    });
    stream.on('error', reject);
  });
}

function buildAuthHeader(auth?: DownloadAuth): string | undefined {
  if (!auth?.username && !auth?.password) return undefined;
  const creds = `${auth.username ?? ''}:${auth.password ?? ''}`;
  return `Basic ${Buffer.from(creds).toString('base64')}`;
}

function buildRequestOptions(
  targetUrl: string,
  method: 'GET' | 'HEAD',
  headers: Record<string, string>,
  proxy?: ProxySettings,
  signal?: AbortSignal
): { client: typeof http | typeof https; options: http.RequestOptions } {
  const parsed = new URL(targetUrl);
  const isHttps = parsed.protocol === 'https:';

  if (proxy?.enabled && proxy.host && proxy.port > 0 && !isHttps) {
    const proxyHeaders: Record<string, string> = {
      ...headers,
      Host: parsed.host,
    };
    if (proxy.username || proxy.password) {
      proxyHeaders['Proxy-Authorization'] = `Basic ${Buffer.from(
        `${proxy.username ?? ''}:${proxy.password ?? ''}`
      ).toString('base64')}`;
    }
    return {
      client: http,
      options: {
        hostname: proxy.host,
        port: proxy.port,
        path: targetUrl,
        method,
        headers: proxyHeaders,
        signal,
      },
    };
  }

  return {
    client: isHttps ? https : http,
    options: {
      hostname: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : isHttps ? 443 : 80,
      path: `${parsed.pathname}${parsed.search}`,
      method,
      headers,
      signal,
    },
  };
}

export function planSegments(totalSize: number, maxConnections: number, resumable: boolean): SegmentState[] {
  if (!resumable || totalSize <= 0) {
    return [
      {
        id: 0,
        start: 0,
        end: totalSize > 0 ? totalSize - 1 : -1,
        downloaded: 0,
        status: 'idle',
        speed: 0,
      },
    ];
  }
  const safeMax = Math.max(1, Math.min(32, Math.floor(maxConnections) || 1));
  const optimalCount = Math.max(1, Math.min(safeMax, Math.ceil(totalSize / MIN_SEGMENT_SIZE)));
  const chunkSize = Math.floor(totalSize / optimalCount);
  const segments: SegmentState[] = [];
  for (let i = 0; i < optimalCount; i++) {
    const start = i * chunkSize;
    const end = i === optimalCount - 1 ? totalSize - 1 : (i + 1) * chunkSize - 1;
    segments.push({
      id: i,
      start,
      end,
      downloaded: 0,
      status: 'idle',
      speed: 0,
    });
  }
  return segments;
}

export class DownloadEngine extends EventEmitter {
  private readonly active = new Map<string, ActiveTask>();
  private readonly options: EngineOptions;

  constructor(options: EngineOptions) {
    super();
    this.options = options;
  }

  public isActive(id: string): boolean {
    return this.active.has(id);
  }

  public getActiveCount(): number {
    return this.active.size;
  }

  public updateItemSpeedLimit(id: string, bps: number): void {
    const task = this.active.get(id);
    if (task) {
      task.item.speedLimitBps = bps;
      task.itemLimiter.setRate(bps);
    }
  }

  public async probeUrl(
    rawUrl: string,
    customHeaders?: Record<string, string>,
    auth?: DownloadAuth,
    signal?: AbortSignal
  ): Promise<ProbeResult> {
    let currentUrl = rawUrl;
    const baseHeaders: Record<string, string> = {
      'User-Agent': this.options.userAgent,
      Accept: '*/*',
      ...customHeaders,
    };
    const authHeader = buildAuthHeader(auth);
    if (authHeader) baseHeaders.Authorization = authHeader;

    for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect++) {
      const headRes = await this.singleRequest(currentUrl, 'HEAD', baseHeaders, signal).catch(() => null);
      if (headRes) {
        const status = headRes.statusCode ?? 0;
        if (status >= 300 && status < 400 && headRes.headers.location) {
          headRes.resume();
          currentUrl = new URL(headRes.headers.location, currentUrl).toString();
          continue;
        }
        if (status >= 200 && status < 300) {
          headRes.resume();
          const lenHeader = headRes.headers['content-length'];
          const totalSize = lenHeader ? parseInt(lenHeader, 10) : -1;
          const acceptRanges = String(headRes.headers['accept-ranges'] ?? '').toLowerCase();
          const cdName = parseContentDispositionFileName(
            typeof headRes.headers['content-disposition'] === 'string'
              ? headRes.headers['content-disposition']
              : undefined
          );
          const mimeType = typeof headRes.headers['content-type'] === 'string' ? headRes.headers['content-type'] : undefined;
          const rawName = cdName || extractFileNameFromUrl(currentUrl);
          return {
            fileName: ensureFileExtension(rawName, mimeType),
            totalSize: Number.isFinite(totalSize) && totalSize >= 0 ? totalSize : -1,
            resumable: acceptRanges.includes('bytes') && totalSize > 0,
            mimeType,
            etag: typeof headRes.headers.etag === 'string' ? headRes.headers.etag : undefined,
            lastModified: typeof headRes.headers['last-modified'] === 'string' ? headRes.headers['last-modified'] : undefined,
            finalUrl: currentUrl,
          };
        }
        headRes.resume();
      }

      // Fallback: GET with Range: bytes=0-0 (handles servers that reject HEAD)
      const rangeHeaders = { ...baseHeaders, Range: 'bytes=0-0' };
      const getRes = await this.singleRequest(currentUrl, 'GET', rangeHeaders, signal);
      const status = getRes.statusCode ?? 0;
      if (status >= 300 && status < 400 && getRes.headers.location) {
        getRes.resume();
        currentUrl = new URL(getRes.headers.location, currentUrl).toString();
        continue;
      }
      const contentRange = typeof getRes.headers['content-range'] === 'string' ? getRes.headers['content-range'] : '';
      const rangeMatch = contentRange.match(/bytes\s+\d+-\d+\/(\d+)/i);
      const cdName = parseContentDispositionFileName(
        typeof getRes.headers['content-disposition'] === 'string'
          ? getRes.headers['content-disposition']
          : undefined
      );
      const lenHeader = getRes.headers['content-length'];
      let totalSize = -1;
      let resumable = false;
      if (status === 206 && rangeMatch?.[1]) {
        totalSize = parseInt(rangeMatch[1], 10);
        resumable = true;
      } else if (lenHeader) {
        const parsed = parseInt(lenHeader, 10);
        totalSize = Number.isFinite(parsed) && parsed >= 0 ? parsed : -1;
        resumable = String(getRes.headers['accept-ranges'] ?? '').toLowerCase().includes('bytes') && totalSize > 0;
      }
      const mimeType = typeof getRes.headers['content-type'] === 'string' ? getRes.headers['content-type'] : undefined;
      const etag = typeof getRes.headers.etag === 'string' ? getRes.headers.etag : undefined;
      const lastModified = typeof getRes.headers['last-modified'] === 'string' ? getRes.headers['last-modified'] : undefined;
      getRes.destroy();
      if (status >= 400) {
        throw new Error(`HTTP ${status}: Unable to reach resource`);
      }
      const rawName = cdName || extractFileNameFromUrl(currentUrl);
      return {
        fileName: ensureFileExtension(rawName, mimeType),
        totalSize,
        resumable,
        mimeType,
        etag,
        lastModified,
        finalUrl: currentUrl,
      };
    }
    throw new Error('Too many HTTP redirects');
  }

  private singleRequest(
    url: string,
    method: 'GET' | 'HEAD',
    headers: Record<string, string>,
    signal?: AbortSignal
  ): Promise<http.IncomingMessage> {
    return new Promise((resolve, reject) => {
      const { client, options } = buildRequestOptions(
        url,
        method,
        headers,
        this.options.getProxy?.(),
        signal
      );
      const req = client.request(options, (res) => resolve(res));
      req.setTimeout(30000, () => {
        req.destroy(new Error('Connection timed out'));
      });
      req.on('error', reject);
      req.end();
    });
  }

  public start(item: DownloadItem): void {
    if (this.active.has(item.id)) return;
    if (item.status === 'completed') return;

    const abortController = new AbortController();
    const task: ActiveTask = {
      item,
      abortController,
      itemLimiter: new TokenBucketLimiter(item.speedLimitBps || 0),
      pausedByUser: false,
      cancelledByUser: false,
      lastBytes: item.downloadedSize,
      lastTick: Date.now(),
      segmentLastBytes: new Map(),
    };
    this.active.set(item.id, task);

    task.speedTimer = setInterval(() => {
      const now = Date.now();
      const elapsed = Math.max(0.1, (now - task.lastTick) / 1000);
      const totalDownloaded = item.segments.reduce((sum, s) => sum + s.downloaded, 0);
      item.downloadedSize = totalDownloaded;
      const instantSpeed = Math.max(0, (totalDownloaded - task.lastBytes) / elapsed);
      item.speed = item.speed > 0 ? item.speed * 0.4 + instantSpeed * 0.6 : instantSpeed;
      task.lastBytes = totalDownloaded;
      task.lastTick = now;

      for (const seg of item.segments) {
        const prev = task.segmentLastBytes.get(seg.id) ?? seg.downloaded;
        seg.speed = seg.status === 'receiving' ? Math.max(0, (seg.downloaded - prev) / elapsed) : 0;
        task.segmentLastBytes.set(seg.id, seg.downloaded);
      }

      if (item.totalSize > 0 && item.speed > 1) {
        item.eta = Math.max(0, (item.totalSize - item.downloadedSize) / item.speed);
      } else {
        item.eta = -1;
      }
      this.emit('progress', item);
    }, 350);

    this.runTask(task)
      .catch((err) => {
        if (!task.pausedByUser && !task.cancelledByUser) {
          item.status = 'error';
          item.error = err instanceof Error ? err.message : String(err);
          item.speed = 0;
          item.eta = -1;
          this.emit('error', item, err);
        }
      })
      .finally(() => {
        if (task.speedTimer) clearInterval(task.speedTimer);
        this.active.delete(item.id);
        this.emit('update', item);
      });
  }

  public pause(id: string): void {
    const task = this.active.get(id);
    if (!task) return;
    task.pausedByUser = true;
    task.item.status = 'paused';
    task.item.speed = 0;
    task.item.eta = -1;
    for (const seg of task.item.segments) {
      if (seg.status === 'receiving' || seg.status === 'connecting') {
        seg.status = 'paused';
        seg.speed = 0;
      }
    }
    task.abortController.abort();
    this.emit('update', task.item);
  }

  public cancel(id: string): void {
    const task = this.active.get(id);
    if (!task) return;
    task.cancelledByUser = true;
    task.item.status = 'cancelled';
    task.item.speed = 0;
    task.item.eta = -1;
    task.abortController.abort();
    this.emit('update', task.item);
  }

  private getPartPath(item: DownloadItem, segId: number): string {
    return path.join(item.tempDir, `${item.id}.part.${segId}`);
  }

  public cleanupTempFiles(item: DownloadItem): void {
    try {
      for (const seg of item.segments) {
        const p = this.getPartPath(item, seg.id);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
      if (fs.existsSync(item.tempDir)) {
        const entries = fs.readdirSync(item.tempDir).filter((f) => f.startsWith(`${item.id}.part.`));
        for (const f of entries) {
          fs.unlinkSync(path.join(item.tempDir, f));
        }
      }
    } catch {
      // ignore cleanup failures
    }
  }

  private async runTask(task: ActiveTask): Promise<void> {
    const { item, abortController } = task;
    const signal = abortController.signal;

    item.status = 'connecting';
    item.error = undefined;
    item.lastTryAt = Date.now();
    this.emit('update', item);

    await fs.promises.mkdir(item.tempDir, { recursive: true });
    await fs.promises.mkdir(item.saveDir, { recursive: true });

    const canResumeExisting = item.segments.length > 0 && item.resumable && item.totalSize > 0;
    if (!canResumeExisting) {
      const probe = await this.probeUrl(item.url, item.headers, item.auth, signal);
      item.finalUrl = probe.finalUrl;
      item.totalSize = probe.totalSize;
      item.resumable = probe.resumable;
      item.mimeType = probe.mimeType;
      item.etag = probe.etag;
      item.lastModified = probe.lastModified;

      // Resolve real filename & extension from server Content-Disposition / Content-Type / redirect URL
      const currentHasExt = Boolean(getExtension(item.fileName));
      const probeHasExt = Boolean(getExtension(probe.fileName));
      const isGenericName = !item.fileName || item.fileName === 'download' || item.fileName === 'file';
      if (isGenericName || (!currentHasExt && probe.fileName !== item.fileName)) {
        const candidateName = ensureFileExtension(probe.fileName || item.fileName, probe.mimeType);
        const unique = buildUniqueFilePath(item.saveDir, candidateName);
        item.fileName = unique.fileName;
        item.savePath = unique.savePath;
      } else if (!currentHasExt && !probeHasExt && probe.mimeType) {
        const withExt = ensureFileExtension(item.fileName, probe.mimeType);
        if (withExt !== item.fileName) {
          const unique = buildUniqueFilePath(item.saveDir, withExt);
          item.fileName = unique.fileName;
          item.savePath = unique.savePath;
        }
      }

      item.segments = planSegments(item.totalSize, item.maxConnections, item.resumable);
    } else {
      // Sync already-downloaded bytes from disk .part files for accurate resume
      for (const seg of item.segments) {
        const partPath = this.getPartPath(item, seg.id);
        if (fs.existsSync(partPath)) {
          const stat = fs.statSync(partPath);
          const expected = seg.end - seg.start + 1;
          seg.downloaded = Math.min(stat.size, expected);
          seg.status = seg.downloaded >= expected ? 'completed' : 'idle';
        } else {
          seg.downloaded = 0;
          seg.status = 'idle';
        }
      }
      if (!item.finalUrl) item.finalUrl = item.url;
    }

    if (signal.aborted) return;

    item.downloadedSize = item.segments.reduce((sum, s) => sum + s.downloaded, 0);
    task.lastBytes = item.downloadedSize;
    task.lastTick = Date.now();
    item.status = 'downloading';
    this.emit('update', item);

    await Promise.all(item.segments.map((seg) => this.downloadSegmentWithRetry(task, seg)));

    if (task.pausedByUser || task.cancelledByUser || signal.aborted) {
      if (task.cancelledByUser) {
        this.cleanupTempFiles(item);
      }
      return;
    }

    const failedSeg = item.segments.find((s) => s.status !== 'completed');
    if (failedSeg) {
      throw new Error(failedSeg.error || `Segment ${failedSeg.id + 1} did not complete`);
    }

    // Merge part files into final target path
    item.status = 'merging';
    item.speed = 0;
    item.eta = 0;
    this.emit('update', item);

    await this.mergeSegments(item);
    this.cleanupTempFiles(item);

    item.status = 'completed';
    item.completedAt = Date.now();
    item.downloadedSize = item.totalSize > 0 ? item.totalSize : item.segments.reduce((s, x) => s + x.downloaded, 0);
    if (item.totalSize <= 0) item.totalSize = item.downloadedSize;
    item.speed = 0;
    item.eta = 0;
    this.emit('complete', item);
  }

  private async downloadSegmentWithRetry(task: ActiveTask, seg: SegmentState): Promise<void> {
    const { item, abortController } = task;
    const signal = abortController.signal;
    const maxAttempts = Math.max(1, item.maxRetries || 5);
    const baseDelay = this.options.retryDelayMs ?? 1200;

    if (seg.end >= 0 && seg.downloaded >= seg.end - seg.start + 1) {
      seg.status = 'completed';
      return;
    }

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (signal.aborted) {
        if (task.pausedByUser) seg.status = 'paused';
        return;
      }
      try {
        await this.downloadSingleSegment(task, seg);
        seg.status = 'completed';
        seg.speed = 0;
        seg.error = undefined;
        return;
      } catch (err) {
        if (signal.aborted) {
          if (task.pausedByUser) seg.status = 'paused';
          return;
        }
        seg.error = err instanceof Error ? err.message : String(err);
        if (attempt < maxAttempts) {
          seg.status = 'connecting';
          item.retries += 1;
          await sleepAbortable(baseDelay * Math.min(attempt, 4), signal);
        } else {
          seg.status = 'error';
          throw err;
        }
      }
    }
  }

  private downloadSingleSegment(task: ActiveTask, seg: SegmentState): Promise<void> {
    const { item, abortController } = task;
    const signal = abortController.signal;
    const partPath = this.getPartPath(item, seg.id);

    const requestHeaders: Record<string, string> = {
      'User-Agent': this.options.userAgent,
      Accept: '*/*',
      ...item.headers,
    };
    const authHeader = buildAuthHeader(item.auth);
    if (authHeader) requestHeaders.Authorization = authHeader;

    const rangeStart = seg.start + seg.downloaded;
    const useRange = item.resumable && seg.end >= 0;
    if (useRange) {
      requestHeaders.Range = `bytes=${rangeStart}-${seg.end}`;
    } else if (seg.downloaded > 0) {
      // Non-resumable download restarted from scratch
      seg.downloaded = 0;
    }

    seg.status = 'connecting';

    return new Promise((resolve, reject) => {
      let currentUrl = item.finalUrl || item.url;
      let redirects = 0;
      let settled = false;

      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve();
      };

      const startRequest = () => {
        const { client, options } = buildRequestOptions(
          currentUrl,
          'GET',
          requestHeaders,
          this.options.getProxy?.(),
          signal
        );

        const req = client.request(options, (res) => {
          const status = res.statusCode ?? 0;
          if (status >= 300 && status < 400 && res.headers.location && redirects < MAX_REDIRECTS) {
            redirects += 1;
            res.resume();
            currentUrl = new URL(res.headers.location, currentUrl).toString();
            startRequest();
            return;
          }

          if (status >= 400) {
            res.resume();
            finish(new Error(`HTTP ${status} while downloading segment ${seg.id + 1}`));
            return;
          }

          const shouldAppend = useRange && status === 206 && seg.downloaded > 0;
          if (!shouldAppend && seg.downloaded > 0 && status === 200) {
            // Server ignored Range; restart this segment cleanly
            seg.downloaded = 0;
          }

          const writeStream = fs.createWriteStream(partPath, {
            flags: shouldAppend ? 'a' : 'w',
          });
          seg.status = 'receiving';

          const onAbort = () => {
            res.destroy();
            writeStream.end(() => finish());
          };
          signal.addEventListener('abort', onAbort, { once: true });

          const pump = async () => {
            try {
              for await (const rawChunk of res) {
                if (signal.aborted) {
                  res.destroy();
                  break;
                }
                const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
                await Promise.all([
                  this.options.globalLimiter.consume(chunk.length, signal),
                  task.itemLimiter.consume(chunk.length, signal),
                ]);
                if (signal.aborted) {
                  res.destroy();
                  break;
                }
                let slice = chunk;
                if (seg.end >= 0) {
                  const maxRemaining = seg.end - seg.start + 1 - seg.downloaded;
                  if (maxRemaining <= 0) {
                    res.destroy();
                    break;
                  }
                  if (slice.length > maxRemaining) {
                    slice = slice.subarray(0, maxRemaining);
                  }
                }
                const ok = writeStream.write(slice);
                seg.downloaded += slice.length;
                if (!ok) {
                  await new Promise<void>((r) => writeStream.once('drain', () => r()));
                }
                if (seg.end >= 0 && seg.downloaded >= seg.end - seg.start + 1) {
                  res.destroy();
                  break;
                }
              }
              signal.removeEventListener('abort', onAbort);
              await new Promise<void>((r, rej) => {
                writeStream.once('error', rej);
                writeStream.end(() => r());
              });
              if (seg.end >= 0 && seg.downloaded < seg.end - seg.start + 1 && !signal.aborted) {
                finish(new Error(`Unexpected end of stream on segment ${seg.id + 1}`));
              } else {
                finish();
              }
            } catch (err) {
              signal.removeEventListener('abort', onAbort);
              writeStream.destroy();
              res.destroy();
              if (signal.aborted) finish();
              else finish(err instanceof Error ? err : new Error(String(err)));
            }
          };

          void pump();
        });

        req.setTimeout(30000, () => {
          req.destroy(new Error(`Timeout on segment ${seg.id + 1}`));
        });
        req.on('error', (err) => {
          if (signal.aborted) finish();
          else finish(err);
        });
        req.end();
      };

      startRequest();
    });
  }

  private async mergeSegments(item: DownloadItem): Promise<void> {
    await fs.promises.mkdir(path.dirname(item.savePath), { recursive: true });
    const tempOut = `${item.savePath}.idm_tmp`;
    const sorted = [...item.segments].sort((a, b) => a.start - b.start);

    if (sorted.length === 1) {
      const partPath = this.getPartPath(item, sorted[0].id);
      await fs.promises.copyFile(partPath, tempOut);
      await fs.promises.rename(tempOut, item.savePath);
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const out = fs.createWriteStream(tempOut);
      out.on('error', reject);
      const pipeNext = (idx: number) => {
        if (idx >= sorted.length) {
          out.end(() => resolve());
          return;
        }
        const partPath = this.getPartPath(item, sorted[idx].id);
        const inp = fs.createReadStream(partPath);
        inp.on('error', reject);
        inp.on('end', () => pipeNext(idx + 1));
        inp.pipe(out, { end: false });
      };
      pipeNext(0);
    });

    await fs.promises.rename(tempOut, item.savePath);
  }
}
