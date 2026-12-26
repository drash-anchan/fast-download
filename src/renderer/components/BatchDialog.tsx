import React, { useMemo, useState } from 'react';
import { Layers, X } from 'lucide-react';
import type { AddDownloadRequest, QueueConfig } from '../../shared/types';
import { expandBatchPattern, extractFileNameFromUrl, isValidHttpUrl } from '../../shared/utils';

interface BatchDialogProps {
  queues: QueueConfig[];
  onClose: () => void;
  onAddBatch: (reqs: AddDownloadRequest[]) => Promise<void>;
}

export function BatchDialog({ queues, onClose, onAddBatch }: BatchDialogProps) {
  const [pattern, setPattern] = useState('https://example.com/images/pic_[001-010].jpg');
  const [step, setStep] = useState(1);
  const [queueId, setQueueId] = useState(queues[0]?.id || 'main');
  const [startImmediately, setStartImmediately] = useState(false);
  const [deselected, setDeselected] = useState<Set<string>>(new Set());

  const urls = useMemo(() => expandBatchPattern(pattern, step, 500), [pattern, step]);
  const selectedUrls = urls.filter((u) => !deselected.has(u) && isValidHttpUrl(u));

  const toggle = (url: string) => {
    const next = new Set(deselected);
    if (next.has(url)) next.delete(url);
    else next.add(url);
    setDeselected(next);
  };

  const handleAdd = async () => {
    if (selectedUrls.length === 0) return;
    await onAddBatch(
      selectedUrls.map((url) => ({
        url,
        fileName: extractFileNameFromUrl(url),
        queueId,
        description: 'Batch download',
        startImmediately,
      }))
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-md border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center gap-2 font-semibold">
            <Layers className="h-4 w-4 text-idm-blue" />
            <span>Add Batch Download</span>
          </div>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-auto p-4 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">
              URL Pattern (use <code>[001-020]</code> or <code>[a-z]</code> wildcard)
            </label>
            <input
              type="text"
              value={pattern}
              onChange={(e) => {
                setPattern(e.target.value);
                setDeselected(new Set());
              }}
              className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-600 dark:bg-slate-800"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">Step size</label>
              <input
                type="number"
                min={1}
                max={100}
                value={step}
                onChange={(e) => setStep(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums dark:border-slate-600 dark:bg-slate-800"
              />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">Target Queue</label>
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
          </div>

          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={startImmediately}
              onChange={(e) => setStartImmediately(e.target.checked)}
            />
            <span>Start all immediately (otherwise add to queue)</span>
          </label>

          <div>
            <div className="mb-1 flex items-center justify-between text-slate-600 dark:text-slate-300">
              <span>Preview ({selectedUrls.length} / {urls.length} selected)</span>
              <button
                onClick={() => setDeselected(deselected.size === 0 ? new Set(urls) : new Set())}
                className="text-idm-blue hover:underline"
              >
                {deselected.size === 0 ? 'Uncheck All' : 'Check All'}
              </button>
            </div>
            <div className="max-h-56 overflow-auto rounded border border-slate-200 dark:border-slate-700">
              {urls.map((u) => (
                <label
                  key={u}
                  className="flex cursor-pointer items-center gap-2 border-b border-slate-100 px-2.5 py-1 font-mono text-[11px] last:border-b-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                >
                  <input
                    type="checkbox"
                    checked={!deselected.has(u)}
                    onChange={() => toggle(u)}
                  />
                  <span className="truncate">{u}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <button
            onClick={handleAdd}
            disabled={selectedUrls.length === 0}
            className="rounded bg-idm-blue px-4 py-1.5 text-xs font-semibold text-white hover:bg-idm-blue-hover disabled:opacity-50"
          >
            Add {selectedUrls.length} Downloads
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
