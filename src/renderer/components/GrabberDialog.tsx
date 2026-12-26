import React, { useState } from 'react';
import { Loader2, Radar, X } from 'lucide-react';
import type { AddDownloadRequest, GrabberLink, GrabberProject, QueueConfig } from '../../shared/types';
import { isValidHttpUrl } from '../../shared/utils';

interface GrabberDialogProps {
  queues: QueueConfig[];
  onClose: () => void;
  onAddBatch: (reqs: AddDownloadRequest[]) => Promise<void>;
}

const ALL_TYPES: Array<{ id: GrabberLink['type']; label: string }> = [
  { id: 'image', label: 'Images' },
  { id: 'audio', label: 'Audio' },
  { id: 'video', label: 'Video' },
  { id: 'archive', label: 'Archives' },
  { id: 'document', label: 'Documents' },
  { id: 'other', label: 'Other' },
];

export function GrabberDialog({ queues, onClose, onAddBatch }: GrabberDialogProps) {
  const [startUrl, setStartUrl] = useState('https://');
  const [depth, setDepth] = useState(1);
  const [sameDomainOnly, setSameDomainOnly] = useState(true);
  const [filterTypes, setFilterTypes] = useState<GrabberLink['type'][]>(['image', 'audio', 'video', 'archive', 'document']);
  const [queueId, setQueueId] = useState(queues[0]?.id || 'main');
  const [crawling, setCrawling] = useState(false);
  const [project, setProject] = useState<GrabberProject | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');

  const toggleType = (t: GrabberLink['type']) => {
    setFilterTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const handleCrawl = async () => {
    if (!isValidHttpUrl(startUrl)) {
      setError('Enter a valid http:// or https:// URL.');
      return;
    }
    setError('');
    setCrawling(true);
    try {
      const res = await window.idm.crawlSite({
        startUrl: startUrl.trim(),
        depth,
        sameDomainOnly,
        filterTypes,
      });
      setProject(res);
      setSelected(new Set(res.links.map((l) => l.url)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Site grabber failed');
    } finally {
      setCrawling(false);
    }
  };

  const handleEnqueue = async () => {
    if (!project) return;
    const picked = project.links.filter((l) => selected.has(l.url));
    if (picked.length === 0) return;
    await onAddBatch(
      picked.map((l) => ({
        url: l.url,
        fileName: l.fileName,
        queueId,
        description: `Grabbed from ${project.name}`,
        startImmediately: false,
      }))
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-md border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center gap-2 font-semibold">
            <Radar className="h-4 w-4 text-idm-blue" />
            <span>fast download Site Grabber</span>
          </div>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-auto p-4 text-xs">
          <div className="flex gap-2">
            <input
              type="url"
              value={startUrl}
              onChange={(e) => setStartUrl(e.target.value)}
              placeholder="https://example.com/gallery"
              className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800"
            />
            <button
              onClick={handleCrawl}
              disabled={crawling}
              className="flex items-center gap-1.5 rounded bg-idm-blue px-4 py-1.5 font-semibold text-white hover:bg-idm-blue-hover disabled:opacity-50"
            >
              {crawling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{crawling ? 'Scanning...' : 'Scan Site'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-slate-800/50">
            <div className="flex items-center gap-2">
              <span className="font-medium">Depth:</span>
              <select
                value={depth}
                onChange={(e) => setDepth(Number(e.target.value))}
                className="rounded border border-slate-300 bg-white px-2 py-0.5 dark:border-slate-600 dark:bg-slate-800"
              >
                <option value={1}>1 (Start page only)</option>
                <option value={2}>2 (Follow links)</option>
                <option value={3}>3 (Deep crawl)</option>
              </select>
            </div>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={sameDomainOnly}
                onChange={(e) => setSameDomainOnly(e.target.checked)}
              />
              <span>Same domain only</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {ALL_TYPES.map((t) => (
                <label key={t.id} className="flex cursor-pointer items-center gap-1">
                  <input
                    type="checkbox"
                    checked={filterTypes.includes(t.id)}
                    onChange={() => toggleType(t.id)}
                  />
                  <span>{t.label}</span>
                </label>
              ))}
            </div>
          </div>

          {error && (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          {project && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="font-semibold">
                  Found {project.links.length} files ({selected.size} selected)
                </span>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() =>
                      setSelected(
                        selected.size === project.links.length
                          ? new Set()
                          : new Set(project.links.map((l) => l.url))
                      )
                    }
                    className="text-idm-blue hover:underline"
                  >
                    {selected.size === project.links.length ? 'Uncheck All' : 'Check All'}
                  </button>
                  <select
                    value={queueId}
                    onChange={(e) => setQueueId(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 dark:border-slate-600 dark:bg-slate-800"
                  >
                    {queues.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="max-h-64 overflow-auto rounded border border-slate-200 dark:border-slate-700">
                {project.links.length === 0 ? (
                  <div className="p-4 text-center text-slate-400">No matching files found on this page.</div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <tr>
                        <th className="w-8 px-2 py-1" />
                        <th className="px-2 py-1">File Name</th>
                        <th className="px-2 py-1">Type</th>
                        <th className="px-2 py-1">URL</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {project.links.map((link) => (
                        <tr key={link.url} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="px-2 py-1">
                            <input
                              type="checkbox"
                              checked={selected.has(link.url)}
                              onChange={() => {
                                const next = new Set(selected);
                                if (next.has(link.url)) next.delete(link.url);
                                else next.add(link.url);
                                setSelected(next);
                              }}
                            />
                          </td>
                          <td className="max-w-[180px] truncate px-2 py-1 font-medium">{link.fileName}</td>
                          <td className="px-2 py-1 uppercase text-slate-500">{link.extension}</td>
                          <td className="max-w-[260px] truncate px-2 py-1 text-slate-500">{link.url}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          {project && (
            <button
              onClick={handleEnqueue}
              disabled={selected.size === 0}
              className="rounded bg-idm-blue px-4 py-1.5 text-xs font-semibold text-white hover:bg-idm-blue-hover disabled:opacity-50"
            >
              Add {selected.size} Files to Queue
            </button>
          )}
          <button
            onClick={onClose}
            className="rounded border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
