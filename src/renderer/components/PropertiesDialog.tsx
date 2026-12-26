import React, { useState } from 'react';
import { Info, ShieldCheck, X } from 'lucide-react';
import type { DownloadItem, QueueConfig } from '../../shared/types';
import { formatBytes } from '../../shared/utils';

interface PropertiesDialogProps {
  item: DownloadItem;
  queues: QueueConfig[];
  onClose: () => void;
  onUpdate: (id: string, patch: Partial<DownloadItem>) => Promise<unknown>;
}

export function PropertiesDialog({ item, queues, onClose, onUpdate }: PropertiesDialogProps) {
  const [description, setDescription] = useState(item.description);
  const [queueId, setQueueId] = useState(item.queueId);
  const [maxConnections, setMaxConnections] = useState(item.maxConnections);
  const [url, setUrl] = useState(item.url);
  const [checksum, setChecksum] = useState(item.checksum || null);
  const [hashing, setHashing] = useState(false);

  const handleSave = async () => {
    await onUpdate(item.id, { description, queueId, maxConnections, url });
    onClose();
  };

  const handleHash = async () => {
    setHashing(true);
    try {
      const res = await window.idm.computeChecksum(item.id);
      setChecksum(res);
    } finally {
      setHashing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-lg rounded-md border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center gap-2 font-semibold">
            <Info className="h-4 w-4 text-idm-blue" />
            <span>File Properties</span>
          </div>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4 text-xs">
          <div>
            <div className="text-slate-500">File Name</div>
            <div className="break-all font-semibold">{item.fileName}</div>
          </div>
          <div>
            <label className="mb-1 block text-slate-500">URL Address</label>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] dark:border-slate-600 dark:bg-slate-800"
            />
          </div>
          <div>
            <div className="text-slate-500">Saved To</div>
            <div className="break-all font-mono text-[11px]">{item.savePath}</div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <div className="text-slate-500">Size</div>
              <div className="tabular-nums font-medium">{formatBytes(item.totalSize)}</div>
            </div>
            <div>
              <div className="text-slate-500">Type</div>
              <div className="font-medium">{item.category}</div>
            </div>
            <div>
              <div className="text-slate-500">Resume</div>
              <div className="font-medium">{item.resumable ? 'Yes' : 'No'}</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-slate-500">Queue</label>
              <select
                value={queueId}
                onChange={(e) => setQueueId(e.target.value)}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
              >
                {queues.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-slate-500">Max Connections</label>
              <input
                type="number"
                min={1}
                max={32}
                value={maxConnections}
                onChange={(e) => setMaxConnections(Math.max(1, Math.min(32, Number(e.target.value) || 1)))}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums dark:border-slate-600 dark:bg-slate-800"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-slate-500">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
            />
          </div>
          {item.status === 'completed' && (
            <div className="space-y-1.5 rounded border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800">
              <div className="flex items-center justify-between">
                <span className="font-semibold">File Checksums</span>
                <button
                  onClick={handleHash}
                  disabled={hashing}
                  className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-700"
                >
                  <ShieldCheck className="h-3 w-3" />
                  <span>{hashing ? 'Computing...' : 'Compute'}</span>
                </button>
              </div>
              {checksum && (
                <div className="space-y-0.5 break-all font-mono text-[10px]">
                  <div><strong>MD5:</strong> {checksum.md5}</div>
                  <div><strong>SHA-1:</strong> {checksum.sha1}</div>
                  <div><strong>SHA-256:</strong> {checksum.sha256}</div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <button
            onClick={handleSave}
            className="rounded bg-idm-blue px-4 py-1.5 text-xs font-semibold text-white hover:bg-idm-blue-hover"
          >
            Save
          </button>
          <button
            onClick={onClose}
            className="rounded border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-700"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
