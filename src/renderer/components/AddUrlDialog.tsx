import React, { useEffect, useState } from 'react';
import { FolderOpen, Globe, Loader2, Lock, X } from 'lucide-react';
import type {
  AddDownloadRequest,
  AppSettings,
  DownloadCategory,
  QueueConfig,
} from '../../shared/types';
import { categorizeFileName, extractFileNameFromUrl, formatBytes, isValidHttpUrl } from '../../shared/utils';

interface AddUrlDialogProps {
  initialUrl?: string;
  settings: AppSettings;
  queues: QueueConfig[];
  onClose: () => void;
  onAdd: (req: AddDownloadRequest) => Promise<void>;
}

const CATEGORIES: DownloadCategory[] = ['General', 'Compressed', 'Documents', 'Music', 'Programs', 'Video'];

export function AddUrlDialog({ initialUrl, settings, queues, onClose, onAdd }: AddUrlDialogProps) {
  const [url, setUrl] = useState(initialUrl || '');
  const [fileName, setFileName] = useState('');
  const [category, setCategory] = useState<DownloadCategory>('General');
  const [saveDir, setSaveDir] = useState(settings.defaultSaveDir);
  const [queueId, setQueueId] = useState(queues[0]?.id || 'main');
  const [description, setDescription] = useState('');
  const [maxConnections, setMaxConnections] = useState(settings.defaultMaxConnections);
  const [useAuth, setUseAuth] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [probing, setProbing] = useState(false);
  const [probeInfo, setProbeInfo] = useState<{ totalSize: number; resumable: boolean; mimeType?: string } | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!url.trim() || !isValidHttpUrl(url)) return;
    const guessedName = extractFileNameFromUrl(url);
    const guessedCat = categorizeFileName(guessedName, settings.categories);
    setFileName((prev) => prev || guessedName);
    setCategory(guessedCat);
    const rule = settings.categories.find((c) => c.category === guessedCat);
    setSaveDir(rule?.saveDir || settings.defaultSaveDir);
  }, [url, settings.categories, settings.defaultSaveDir]);

  const handleProbe = async () => {
    if (!isValidHttpUrl(url)) {
      setError('Enter a valid http:// or https:// URL first.');
      return;
    }
    setError('');
    setProbing(true);
    try {
      const info = await window.idm.probeUrl(
        url.trim(),
        undefined,
        useAuth ? { username, password } : undefined
      );
      setFileName(info.fileName);
      setCategory(info.category);
      const rule = settings.categories.find((c) => c.category === info.category);
      setSaveDir(rule?.saveDir || settings.defaultSaveDir);
      setProbeInfo({ totalSize: info.totalSize, resumable: info.resumable, mimeType: info.mimeType });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to probe URL');
    } finally {
      setProbing(false);
    }
  };

  const handleCategoryChange = (next: DownloadCategory) => {
    setCategory(next);
    const rule = settings.categories.find((c) => c.category === next);
    setSaveDir(rule?.saveDir || settings.defaultSaveDir);
  };

  const handleBrowse = async () => {
    const dir = await window.idm.selectFolder(saveDir);
    if (dir) setSaveDir(dir);
  };

  const submit = async (startImmediately: boolean) => {
    if (!isValidHttpUrl(url)) {
      setError('Please enter a valid http:// or https:// URL.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onAdd({
        url: url.trim(),
        fileName: fileName.trim() || undefined,
        saveDir: saveDir.trim(),
        category,
        queueId,
        description: description.trim(),
        startImmediately,
        maxConnections,
        auth: useAuth ? { username, password } : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add download');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-xl rounded-md border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
            <Globe className="h-4 w-4 text-idm-blue" />
            <span>Download File Info</span>
          </div>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">URL Address</label>
            <div className="flex gap-2">
              <input
                type="url"
                autoFocus
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setProbeInfo(null);
                  if (!e.target.value.trim()) setFileName('');
                }}
                placeholder="https://example.com/file.zip"
                className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-idm-blue focus:ring-1 focus:ring-idm-blue dark:border-slate-600 dark:bg-slate-800"
              />
              <button
                onClick={handleProbe}
                disabled={probing || !url.trim()}
                className="flex items-center gap-1.5 rounded border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:hover:bg-slate-700"
              >
                {probing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Check</span>
              </button>
            </div>
            {probeInfo && (
              <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                <span>
                  Size: <strong className="tabular-nums">{formatBytes(probeInfo.totalSize)}</strong>
                </span>
                <span>
                  Resume:{' '}
                  <strong className={probeInfo.resumable ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}>
                    {probeInfo.resumable ? 'Yes' : 'No'}
                  </strong>
                </span>
                {probeInfo.mimeType && <span className="truncate opacity-75">{probeInfo.mimeType}</span>}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Category</label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as DownloadCategory)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-idm-blue dark:border-slate-600 dark:bg-slate-800"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Queue</label>
              <select
                value={queueId}
                onChange={(e) => setQueueId(e.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-idm-blue dark:border-slate-600 dark:bg-slate-800"
              >
                {queues.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">File Name</label>
            <input
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="Auto-detected from URL or server"
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-idm-blue dark:border-slate-600 dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Save To Folder</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={saveDir}
                onChange={(e) => setSaveDir(e.target.value)}
                className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-idm-blue dark:border-slate-600 dark:bg-slate-800"
              />
              <button
                onClick={handleBrowse}
                className="flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:hover:bg-slate-700"
                title="Browse folder"
              >
                <FolderOpen className="h-4 w-4" />
                <span>...</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional note"
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-idm-blue dark:border-slate-600 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Connections</label>
              <input
                type="number"
                min={1}
                max={32}
                value={maxConnections}
                onChange={(e) => setMaxConnections(Math.max(1, Math.min(32, Number(e.target.value) || 1)))}
                className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums outline-none focus:border-idm-blue dark:border-slate-600 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="rounded border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-slate-800/50">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={useAuth}
                onChange={(e) => setUseAuth(e.target.checked)}
                className="rounded border-slate-300 text-idm-blue"
              />
              <Lock className="h-3.5 w-3.5 text-slate-500" />
              <span>Use Authorization (HTTP Basic Auth)</span>
            </label>
            {useAuth && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-600 dark:bg-slate-900"
                />
                <input
                  type="password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-600 dark:bg-slate-900"
                />
              </div>
            )}
          </div>

          {error && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <button
            onClick={() => submit(false)}
            disabled={submitting}
            className="rounded border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-700 dark:hover:bg-slate-600"
          >
            Download Later
          </button>
          <button
            onClick={() => submit(true)}
            disabled={submitting}
            className="rounded bg-idm-blue px-4 py-1.5 text-xs font-semibold text-white hover:bg-idm-blue-hover disabled:opacity-50"
          >
            {submitting ? 'Starting...' : 'Start Download'}
          </button>
          <button
            onClick={onClose}
            className="rounded border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-700 dark:hover:bg-slate-600"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
