import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeFileChecksums, DownloadEngine, planSegments } from '../src/main/downloadEngine';
import { TokenBucketLimiter } from '../src/main/speedLimiter';
import type { DownloadItem } from '../src/shared/types';

function makeTestItem(url: string, saveDir: string, tempDir: string, fileName: string, maxConnections = 4): DownloadItem {
  return {
    id: crypto.randomUUID(),
    url,
    fileName,
    saveDir,
    savePath: path.join(saveDir, fileName),
    tempDir,
    category: 'General',
    queueId: 'main',
    description: '',
    status: 'queued',
    totalSize: -1,
    downloadedSize: 0,
    speed: 0,
    eta: -1,
    resumable: false,
    maxConnections,
    speedLimitBps: 0,
    segments: [],
    retries: 0,
    maxRetries: 3,
    createdAt: Date.now(),
    lastTryAt: Date.now(),
    completionOptions: {
      showCompleteDialog: false,
      playSound: false,
      openFile: false,
      openFolder: false,
    },
  };
}

describe('DownloadEngine integration', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'idm-clone-test-'));
  const payload = crypto.randomBytes(1024 * 1024 + 137); // ~1 MB + odd tail
  const expectedSha256 = crypto.createHash('sha256').update(payload).digest('hex');
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/redirect') {
        res.writeHead(302, { Location: '/range-file.bin' });
        res.end();
        return;
      }

      if (req.url === '/range-file.bin') {
        const range = req.headers.range;
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', 'attachment; filename="range-file.bin"');

        if (req.method === 'HEAD') {
          res.setHeader('Content-Length', payload.length);
          res.writeHead(200);
          res.end();
          return;
        }

        if (range) {
          const match = range.match(/bytes=(\d+)-(\d*)/);
          const start = match ? parseInt(match[1], 10) : 0;
          const end = match && match[2] ? Math.min(payload.length - 1, parseInt(match[2], 10)) : payload.length - 1;
          const slice = payload.subarray(start, end + 1);
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${payload.length}`,
            'Content-Length': slice.length,
          });
          res.end(slice);
          return;
        }

        res.setHeader('Content-Length', payload.length);
        res.writeHead(200);
        res.end(payload);
        return;
      }

      if (req.url === '/no-range.bin') {
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Length', payload.length);
        if (req.method === 'HEAD') {
          res.writeHead(200);
          res.end();
          return;
        }
        res.writeHead(200);
        res.end(payload);
        return;
      }

      if (req.url === '/api/blob/999') {
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', 'attachment; filename="archive-release.zip"');
        res.setHeader('Content-Length', payload.length);
        res.setHeader('Accept-Ranges', 'bytes');
        if (req.method === 'HEAD') {
          res.writeHead(200);
          res.end();
          return;
        }
        res.writeHead(200);
        res.end(payload);
        return;
      }

      res.writeHead(404);
      res.end('not found');
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('plans multiple balanced segments for resumable files', () => {
    const segs = planSegments(1024 * 1024, 4, true);
    expect(segs).toHaveLength(4);
    expect(segs[0].start).toBe(0);
    expect(segs[3].end).toBe(1024 * 1024 - 1);
    const covered = segs.reduce((sum, s) => sum + (s.end - s.start + 1), 0);
    expect(covered).toBe(1024 * 1024);
  });

  it('downloads a file across 4 HTTP Range segments with exact SHA-256 match', async () => {
    const saveDir = path.join(tmpRoot, 'save-multi');
    const tempDir = path.join(tmpRoot, 'temp-multi');
    const engine = new DownloadEngine({
      userAgent: 'fast-download-test',
      globalLimiter: new TokenBucketLimiter(0),
    });
    const item = makeTestItem(`${baseUrl}/range-file.bin`, saveDir, tempDir, 'multi.bin', 4);

    await new Promise<void>((resolve, reject) => {
      engine.on('complete', () => resolve());
      engine.on('error', (_i, err) => reject(err));
      engine.start(item);
    });

    expect(item.status).toBe('completed');
    expect(item.segments.length).toBe(4);
    expect(item.resumable).toBe(true);
    const checksum = await computeFileChecksums(item.savePath);
    expect(checksum.sha256).toBe(expectedSha256);
  });

  it('follows HTTP redirects and preserves integrity', async () => {
    const saveDir = path.join(tmpRoot, 'save-redir');
    const tempDir = path.join(tmpRoot, 'temp-redir');
    const engine = new DownloadEngine({
      userAgent: 'fast-download-test',
      globalLimiter: new TokenBucketLimiter(0),
    });
    const item = makeTestItem(`${baseUrl}/redirect`, saveDir, tempDir, 'redir.bin', 4);

    await new Promise<void>((resolve, reject) => {
      engine.on('complete', () => resolve());
      engine.on('error', (_i, err) => reject(err));
      engine.start(item);
    });

    expect(item.status).toBe('completed');
    const checksum = await computeFileChecksums(item.savePath);
    expect(checksum.sha256).toBe(expectedSha256);
  });

  it('falls back to single connection when server does not support Range', async () => {
    const saveDir = path.join(tmpRoot, 'save-norange');
    const tempDir = path.join(tmpRoot, 'temp-norange');
    const engine = new DownloadEngine({
      userAgent: 'fast-download-test',
      globalLimiter: new TokenBucketLimiter(0),
    });
    const item = makeTestItem(`${baseUrl}/no-range.bin`, saveDir, tempDir, 'norange.bin', 8);

    await new Promise<void>((resolve, reject) => {
      engine.on('complete', () => resolve());
      engine.on('error', (_i, err) => reject(err));
      engine.start(item);
    });

    expect(item.status).toBe('completed');
    expect(item.segments).toHaveLength(1);
    const checksum = await computeFileChecksums(item.savePath);
    expect(checksum.sha256).toBe(expectedSha256);
  });

  it('replaces extensionless URL filename with server Content-Disposition filename', async () => {
    const saveDir = path.join(tmpRoot, 'save-cd');
    const tempDir = path.join(tmpRoot, 'temp-cd');
    const engine = new DownloadEngine({
      userAgent: 'fast-download-test',
      globalLimiter: new TokenBucketLimiter(0),
    });
    const item = makeTestItem(`${baseUrl}/api/blob/999`, saveDir, tempDir, '999', 4);

    await new Promise<void>((resolve, reject) => {
      engine.on('complete', () => resolve());
      engine.on('error', (_i, err) => reject(err));
      engine.start(item);
    });

    expect(item.fileName).toBe('archive-release.zip');
    expect(item.savePath.endsWith('archive-release.zip')).toBe(true);
    expect(fs.existsSync(item.savePath)).toBe(true);
  });
});
