import type { CategoryRule, DownloadCategory, GrabberLink } from './types';

export const DEFAULT_CATEGORY_RULES: Omit<CategoryRule, 'saveDir'>[] = [
  {
    category: 'Compressed',
    extensions: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso', 'cab', 'zst'],
  },
  {
    category: 'Documents',
    extensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'rtf', 'epub', 'md', 'odt'],
  },
  {
    category: 'Music',
    extensions: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'wma', 'opus', 'mid'],
  },
  {
    category: 'Programs',
    extensions: ['exe', 'msi', 'msix', 'dmg', 'pkg', 'deb', 'rpm', 'appimage', 'apk', 'bat', 'ps1', 'sh'],
  },
  {
    category: 'Video',
    extensions: ['mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'm4v', 'mpg', 'mpeg', 'ts', 'm3u8'],
  },
];

export function formatBytes(bytes: number, decimals = 2): string {
  if (!Number.isFinite(bytes) || bytes < 0) return 'Unknown';
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : dm)} ${sizes[i]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s';
  return `${formatBytes(bytesPerSec, bytesPerSec >= 1024 * 1024 ? 2 : 1)}/s`;
}

export function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const s = Math.max(0, Math.round(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function getExtension(fileNameOrUrl: string): string {
  const clean = fileNameOrUrl.split('?')[0].split('#')[0];
  const lastDot = clean.lastIndexOf('.');
  const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  if (lastDot === -1 || lastDot < lastSlash) return '';
  return clean.slice(lastDot + 1).toLowerCase().trim();
}

const MIME_EXTENSION_MAP: Record<string, string> = {
  // Archives / Disk Images
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
  'application/x-rar-compressed': 'rar',
  'application/vnd.rar': 'rar',
  'application/x-7z-compressed': '7z',
  'application/gzip': 'gz',
  'application/x-gzip': 'gz',
  'application/x-tar': 'tar',
  'application/x-bzip2': 'bz2',
  'application/x-xz': 'xz',
  'application/zstd': 'zst',
  'application/x-iso9660-image': 'iso',
  // Programs / Installers
  'application/x-msdownload': 'exe',
  'application/x-msdos-program': 'exe',
  'application/x-msi': 'msi',
  'application/vnd.microsoft.portable-executable': 'exe',
  'application/vnd.android.package-archive': 'apk',
  'application/x-debian-package': 'deb',
  'application/x-rpm': 'rpm',
  'application/x-apple-diskimage': 'dmg',
  // Documents
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/epub+zip': 'epub',
  'application/rtf': 'rtf',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'text/html': 'html',
  'text/markdown': 'md',
  'application/json': 'json',
  'application/xml': 'xml',
  'text/xml': 'xml',
  // Video
  'video/mp4': 'mp4',
  'video/x-matroska': 'mkv',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-msvideo': 'avi',
  'video/x-ms-wmv': 'wmv',
  'video/x-flv': 'flv',
  'video/mpeg': 'mpg',
  'video/mp2t': 'ts',
  'application/vnd.apple.mpegurl': 'm3u8',
  'application/x-mpegurl': 'm3u8',
  // Audio
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
  'audio/aac': 'aac',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/opus': 'opus',
  // Images
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
};

export function getExtensionFromMimeType(mimeType?: string): string {
  if (!mimeType) return '';
  const clean = mimeType.split(';')[0].trim().toLowerCase();
  return MIME_EXTENSION_MAP[clean] || '';
}

export function ensureFileExtension(fileName: string, mimeType?: string): string {
  const safe = sanitizeFileName(fileName);
  if (getExtension(safe)) return safe;
  const ext = getExtensionFromMimeType(mimeType);
  return ext ? `${safe}.${ext}` : safe;
}

export function sanitizeFileName(name: string): string {
  const trimmed = name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  const collapsed = trimmed.replace(/\.+$/, '').trim();
  return collapsed || 'download';
}

export function extractFileNameFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (last) {
      return sanitizeFileName(decodeURIComponent(last));
    }
    return sanitizeFileName(parsed.hostname || 'download');
  } catch {
    return 'download';
  }
}

export function parseContentDispositionFileName(header?: string): string | null {
  if (!header) return null;
  const starMatch = header.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')?([^;\r\n]+)/i);
  if (starMatch?.[1]) {
    try {
      return sanitizeFileName(decodeURIComponent(starMatch[1].trim().replace(/^["']|["']$/g, '')));
    } catch {
      return sanitizeFileName(starMatch[1].trim().replace(/^["']|["']$/g, ''));
    }
  }
  const plainMatch = header.match(/filename\s*=\s*(?:"([^"]+)"|'([^']+)'|([^;\r\n]+))/i);
  const value = plainMatch?.[1] || plainMatch?.[2] || plainMatch?.[3];
  if (value) {
    return sanitizeFileName(value.trim());
  }
  return null;
}

export function categorizeFileName(
  fileName: string,
  rules: CategoryRule[] = DEFAULT_CATEGORY_RULES.map((r) => ({ ...r, saveDir: '' }))
): DownloadCategory {
  const ext = getExtension(fileName);
  if (!ext) return 'General';
  for (const rule of rules) {
    if (rule.extensions.map((e) => e.toLowerCase()).includes(ext)) {
      return rule.category;
    }
  }
  return 'General';
}

export function classifyGrabberType(ext: string): GrabberLink['type'] {
  const e = ext.toLowerCase();
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif'].includes(e)) return 'image';
  if (['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'wma', 'opus'].includes(e)) return 'audio';
  if (['mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'm4v', 'mpg', 'mpeg'].includes(e)) return 'video';
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso'].includes(e)) return 'archive';
  if (['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'epub'].includes(e)) return 'document';
  return 'other';
}

/**
 * Expands IDM-style batch wildcard patterns:
 *   https://example.com/file_[001-010].jpg  -> 10 URLs zero-padded to width 3
 *   https://example.com/part_[a-d].zip      -> 4 URLs
 */
export function expandBatchPattern(pattern: string, step = 1, maxCount = 500): string[] {
  const safeStep = Math.max(1, Math.floor(step) || 1);
  const numericMatch = pattern.match(/\[(\d+)-(\d+)\]/);
  if (numericMatch) {
    const startStr = numericMatch[1];
    const endStr = numericMatch[2];
    const start = parseInt(startStr, 10);
    const end = parseInt(endStr, 10);
    const padWidth = startStr.startsWith('0') ? startStr.length : 0;
    const out: string[] = [];
    const dir = start <= end ? 1 : -1;
    for (let i = start; dir > 0 ? i <= end : i >= end; i += dir * safeStep) {
      if (out.length >= maxCount) break;
      const token = padWidth > 0 ? String(i).padStart(padWidth, '0') : String(i);
      out.push(pattern.replace(numericMatch[0], token));
    }
    return out;
  }

  const alphaMatch = pattern.match(/\[([a-zA-Z])-([a-zA-Z])\]/);
  if (alphaMatch) {
    const start = alphaMatch[1].charCodeAt(0);
    const end = alphaMatch[2].charCodeAt(0);
    const out: string[] = [];
    const dir = start <= end ? 1 : -1;
    for (let c = start; dir > 0 ? c <= end : c >= end; c += dir * safeStep) {
      if (out.length >= maxCount) break;
      out.push(pattern.replace(alphaMatch[0], String.fromCharCode(c)));
    }
    return out;
  }

  return pattern.trim() ? [pattern.trim()] : [];
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isDownloadableClipboardUrl(value: string, extensions: string[]): boolean {
  if (!isValidHttpUrl(value)) return false;
  const ext = getExtension(value);
  if (!ext) return false;
  return extensions.map((e) => e.toLowerCase()).includes(ext);
}
