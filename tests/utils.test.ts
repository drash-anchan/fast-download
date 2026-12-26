import { describe, expect, it } from 'vitest';
import {
  categorizeFileName,
  ensureFileExtension,
  expandBatchPattern,
  extractFileNameFromUrl,
  formatBytes,
  formatEta,
  formatSpeed,
  getExtensionFromMimeType,
  isDownloadableClipboardUrl,
  parseContentDispositionFileName,
} from '../src/shared/utils';

describe('shared utils', () => {
  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1.00 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.00 MB');
    expect(formatBytes(-1)).toBe('Unknown');
  });

  it('formats speed and ETA', () => {
    expect(formatSpeed(0)).toBe('0 B/s');
    expect(formatSpeed(2 * 1024 * 1024)).toBe('2.00 MB/s');
    expect(formatEta(65)).toBe('1m 5s');
    expect(formatEta(3661)).toBe('1h 1m 1s');
    expect(formatEta(-1)).toBe('—');
  });

  it('parses Content-Disposition filenames (plain and UTF-8*)', () => {
    expect(parseContentDispositionFileName('attachment; filename="setup.exe"')).toBe('setup.exe');
    expect(parseContentDispositionFileName("attachment; filename*=UTF-8''my%20file%20v2.zip")).toBe('my file v2.zip');
    expect(parseContentDispositionFileName(undefined)).toBeNull();
  });

  it('extracts and categorizes filenames from URLs', () => {
    expect(extractFileNameFromUrl('https://example.com/files/ubuntu.iso?token=123')).toBe('ubuntu.iso');
    expect(categorizeFileName('archive.7z')).toBe('Compressed');
    expect(categorizeFileName('movie.mp4')).toBe('Video');
    expect(categorizeFileName('track.flac')).toBe('Music');
    expect(categorizeFileName('installer.msi')).toBe('Programs');
    expect(categorizeFileName('report.pdf')).toBe('Documents');
    expect(categorizeFileName('unknown.xyz')).toBe('General');
  });

  it('expands numeric and alphabetical batch wildcard patterns', () => {
    expect(expandBatchPattern('https://site.test/img_[001-003].jpg')).toEqual([
      'https://site.test/img_001.jpg',
      'https://site.test/img_002.jpg',
      'https://site.test/img_003.jpg',
    ]);
    expect(expandBatchPattern('https://site.test/p_[0-4].bin', 2)).toEqual([
      'https://site.test/p_0.bin',
      'https://site.test/p_2.bin',
      'https://site.test/p_4.bin',
    ]);
    expect(expandBatchPattern('https://site.test/part_[a-c].zip')).toEqual([
      'https://site.test/part_a.zip',
      'https://site.test/part_b.zip',
      'https://site.test/part_c.zip',
    ]);
  });

  it('detects downloadable clipboard URLs', () => {
    expect(isDownloadableClipboardUrl('https://example.com/app.zip', ['zip', 'exe'])).toBe(true);
    expect(isDownloadableClipboardUrl('https://example.com/index.html', ['zip', 'exe'])).toBe(false);
    expect(isDownloadableClipboardUrl('not-a-url', ['zip'])).toBe(false);
  });

  it('infers file extensions from Content-Type MIME headers', () => {
    expect(getExtensionFromMimeType('application/pdf; charset=utf-8')).toBe('pdf');
    expect(getExtensionFromMimeType('video/mp4')).toBe('mp4');
    expect(getExtensionFromMimeType('application/zip')).toBe('zip');
    expect(ensureFileExtension('abc123', 'image/png')).toBe('abc123.png');
    expect(ensureFileExtension('movie.mkv', 'video/mp4')).toBe('movie.mkv');
  });
});
