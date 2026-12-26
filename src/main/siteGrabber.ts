import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import type { GrabberLink, GrabberProject } from '../shared/types';
import {
  classifyGrabberType,
  extractFileNameFromUrl,
  getExtension,
  isValidHttpUrl,
} from '../shared/utils';

const MAX_PAGES = 25;
const MAX_LINKS = 300;

function fetchHtml(url: string, userAgent: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.get(
      {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
        },
        timeout: 10000,
      },
      (res) => {
        const contentType = String(res.headers['content-type'] ?? '');
        if (!contentType.includes('html') && !contentType.includes('xml')) {
          res.resume();
          resolve('');
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total <= 1.5 * 1024 * 1024) {
            chunks.push(chunk);
          } else {
            res.destroy();
          }
        });
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
        res.on('error', reject);
      }
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Timeout fetching page')));
  });
}

function extractUrls(html: string, baseUrl: string): string[] {
  const results: string[] = [];
  const regex = /(?:href|src|data-src)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const raw = (match[1] || match[2] || match[3] || '').trim();
    if (!raw || raw.startsWith('#') || raw.startsWith('javascript:') || raw.startsWith('mailto:') || raw.startsWith('data:')) {
      continue;
    }
    try {
      const abs = new URL(raw, baseUrl).toString().split('#')[0];
      if (isValidHttpUrl(abs)) {
        results.push(abs);
      }
    } catch {
      // skip invalid URLs
    }
  }
  return results;
}

export async function crawlWebsite(opts: {
  startUrl: string;
  depth: number;
  sameDomainOnly: boolean;
  filterTypes: GrabberLink['type'][];
  userAgent: string;
  name?: string;
}): Promise<GrabberProject> {
  const start = new URL(opts.startUrl);
  const maxDepth = Math.max(1, Math.min(3, opts.depth || 1));
  const visitedPages = new Set<string>();
  const discovered = new Map<string, GrabberLink>();
  const queue: Array<{ url: string; depth: number }> = [{ url: start.toString(), depth: 0 }];

  while (queue.length > 0 && visitedPages.size < MAX_PAGES && discovered.size < MAX_LINKS) {
    const current = queue.shift()!;
    if (visitedPages.has(current.url)) continue;
    visitedPages.add(current.url);

    let html = '';
    try {
      html = await fetchHtml(current.url, opts.userAgent);
    } catch {
      continue;
    }
    if (!html) continue;

    const links = extractUrls(html, current.url);
    for (const link of links) {
      if (discovered.size >= MAX_LINKS) break;
      const ext = getExtension(link);
      const type = classifyGrabberType(ext);
      const sameHost = new URL(link).hostname === start.hostname;

      if (opts.sameDomainOnly && !sameHost) continue;

      if (ext && (opts.filterTypes.length === 0 || opts.filterTypes.includes(type))) {
        if (!discovered.has(link)) {
          discovered.set(link, {
            url: link,
            fileName: extractFileNameFromUrl(link),
            type,
            extension: ext,
            sourcePage: current.url,
            selected: true,
          });
        }
      }

      if (
        current.depth + 1 < maxDepth &&
        sameHost &&
        !visitedPages.has(link) &&
        (!ext || ['html', 'htm', 'php', 'asp', 'aspx', 'jsp'].includes(ext))
      ) {
        queue.push({ url: link, depth: current.depth + 1 });
      }
    }
  }

  return {
    id: crypto.randomUUID(),
    name: opts.name?.trim() || `${start.hostname} (${new Date().toLocaleDateString()})`,
    startUrl: opts.startUrl,
    depth: maxDepth,
    sameDomainOnly: opts.sameDomainOnly,
    filterTypes: opts.filterTypes,
    links: Array.from(discovered.values()),
    createdAt: Date.now(),
  };
}
