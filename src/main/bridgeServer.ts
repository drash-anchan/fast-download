import http from 'node:http';
import path from 'node:path';
import type { AddDownloadRequest } from '../shared/types';
import { isValidHttpUrl } from '../shared/utils';

export interface BridgeHandlers {
  onAddDownload: (req: AddDownloadRequest) => Promise<unknown>;
  onGetStats: () => { activeCount: number; totalCount: number; version: string };
}

export class ExtensionBridgeServer {
  private server: http.Server | null = null;
  private port: number;
  private token: string;
  private running = false;
  private lastRequestAt?: number;
  private readonly recentUrls = new Map<string, number>();
  private readonly handlers: BridgeHandlers;

  constructor(port: number, token: string, handlers: BridgeHandlers) {
    this.port = port;
    this.token = token;
    this.handlers = handlers;
  }

  public getStatus() {
    return {
      running: this.running,
      port: this.port,
      url: `http://127.0.0.1:${this.port}`,
      lastRequestAt: this.lastRequestAt,
    };
  }

  public setToken(token: string): void {
    this.token = token;
  }

  public start(): Promise<void> {
    if (this.server) return Promise.resolve();
    return new Promise((resolve) => {
      const server = http.createServer(async (req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-IDM-Token');

        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        const urlPath = (req.url || '/').split('?')[0];
        if (urlPath === '/health' && req.method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, ...this.handlers.onGetStats() }));
          return;
        }

        const suppliedToken = String(req.headers['x-idm-token'] ?? '');
        if (this.token && suppliedToken !== this.token) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Invalid bridge token' }));
          return;
        }

        if (urlPath === '/api/download' && req.method === 'POST') {
          try {
            const body = await readJsonBody(req);
            const targetUrl = String(body.url ?? '').trim();
            if (!isValidHttpUrl(targetUrl)) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: false, error: 'Invalid HTTP/HTTPS URL' }));
              return;
            }
            const now = Date.now();
            const prev = this.recentUrls.get(targetUrl) ?? 0;
            if (now - prev < 3000) {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: true, skipped: 'duplicate' }));
              return;
            }
            this.recentUrls.set(targetUrl, now);
            this.lastRequestAt = now;
            const rawName = typeof body.fileName === 'string' ? body.fileName : undefined;
            const bareName = rawName ? path.basename(rawName.replace(/\\/g, '/')) : undefined;
            const item = await this.handlers.onAddDownload({
              url: targetUrl,
              fileName: bareName,
              description: typeof body.description === 'string' ? body.description : 'Sent from browser extension',
              headers: body.headers && typeof body.headers === 'object' ? (body.headers as Record<string, string>) : undefined,
              startImmediately: body.startImmediately !== false,
            });
            res.writeHead(201, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, item }));
          } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Server error' }));
          }
          return;
        }

        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Not found' }));
      });

      server.on('error', () => {
        this.running = false;
        this.server = null;
        resolve();
      });

      server.listen(this.port, '127.0.0.1', () => {
        this.server = server;
        this.running = true;
        resolve();
      });
    });
  }

  public stop(): Promise<void> {
    if (!this.server) return Promise.resolve();
    return new Promise((resolve) => {
      this.server!.close(() => {
        this.server = null;
        this.running = false;
        resolve();
      });
    });
  }
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        req.destroy(new Error('Payload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8');
        resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}
