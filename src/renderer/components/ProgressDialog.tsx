import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, X, Square } from 'lucide-react';
import type { DownloadItem } from '../../shared/types';
import { formatBytes, formatEta, formatSpeed } from '../../shared/utils';

interface ProgressDialogProps {
  item: DownloadItem;
  onClose: () => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onUpdate: (id: string, patch: Partial<DownloadItem>) => Promise<unknown>;
}

const SEGMENT_STATUS_COLORS: Record<string, string> = {
  completed: 'bg-emerald-500',
  receiving: 'bg-idm-blue',
  connecting: 'bg-sky-400',
  paused: 'bg-amber-400',
  error: 'bg-red-500',
  idle: 'bg-slate-300 dark:bg-slate-700',
};

export function ProgressDialog({ item, onClose, onPause, onResume, onCancel, onUpdate }: ProgressDialogProps) {
  const [tab, setTab] = useState<'status' | 'limiter' | 'completion'>('status');
  const [showDetails, setShowDetails] = useState(true);
  const [limitEnabled, setLimitEnabled] = useState(item.speedLimitBps > 0);
  const [limitKBps, setLimitKBps] = useState(item.speedLimitBps > 0 ? Math.round(item.speedLimitBps / 1024) : 512);

  const percent =
    item.totalSize > 0 ? Math.min(100, (item.downloadedSize / item.totalSize) * 100) : 0;
  const isRunning = item.status === 'downloading' || item.status === 'connecting' || item.status === 'merging';

  const applySpeedLimit = async (enabled: boolean, kbps: number) => {
    setLimitEnabled(enabled);
    setLimitKBps(kbps);
    await onUpdate(item.id, { speedLimitBps: enabled ? Math.max(10, kbps) * 1024 : 0 });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4">
      <div className="w-full max-w-2xl rounded-md border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Titlebar */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-700 dark:bg-slate-800">
          <div className="truncate font-semibold text-slate-800 dark:text-slate-100">
            {item.totalSize > 0 ? `${percent.toFixed(1)}% ` : ''}
            {item.fileName}
          </div>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Classic IDM Tabs */}
        <div className="flex border-b border-slate-200 bg-slate-50/70 px-3 pt-1 dark:border-slate-700 dark:bg-slate-800/60">
          {[
            { id: 'status', label: 'Download status' },
            { id: 'limiter', label: 'Speed Limiter' },
            { id: 'completion', label: 'Options on completion' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`border-b-2 px-3 py-1.5 text-xs font-medium transition ${
                tab === t.id
                  ? 'border-idm-blue bg-white text-idm-blue dark:bg-slate-900 dark:text-sky-400'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-4">
          {tab === 'status' && (
            <div className="space-y-3">
              <div className="truncate text-xs text-slate-500 dark:text-slate-400" title={item.url}>
                {item.url}
              </div>

              <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Status</span>
                  <span className="font-semibold capitalize text-idm-blue dark:text-sky-400">
                    {item.status === 'downloading' ? 'Receiving data...' : item.status}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Resume capability</span>
                  <span className={item.resumable ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}>
                    {item.resumable ? 'Yes' : 'No'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">File size</span>
                  <span className="tabular-nums font-medium">{formatBytes(item.totalSize)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Transfer rate</span>
                  <span className="tabular-nums font-medium">{formatSpeed(item.speed)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Downloaded</span>
                  <span className="tabular-nums font-medium">
                    {formatBytes(item.downloadedSize)}
                    {item.totalSize > 0 ? ` (${percent.toFixed(2)}%)` : ''}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Time left</span>
                  <span className="tabular-nums font-medium">{formatEta(item.eta)}</span>
                </div>
              </div>

              {/* Overall Progress Bar */}
              <div className="h-4 w-full overflow-hidden rounded-sm border border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                <div
                  className={`h-full transition-all duration-200 ${
                    item.status === 'completed'
                      ? 'bg-emerald-500'
                      : item.status === 'error'
                      ? 'bg-red-500'
                      : item.status === 'paused'
                      ? 'bg-amber-400'
                      : 'bg-idm-blue'
                  }`}
                  style={{ width: `${item.totalSize > 0 ? percent : isRunning ? 35 : 0}%` }}
                />
              </div>

              {item.error && (
                <div className="rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
                  {item.error}
                </div>
              )}

              {/* Actions Row */}
              <div className="flex items-center justify-between pt-1">
                <button
                  onClick={() => setShowDetails((s) => !s)}
                  className="flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800"
                >
                  {showDetails ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  <span>{showDetails ? 'Hide details' : 'Show details'}</span>
                </button>
                <div className="flex items-center gap-2">
                  {isRunning ? (
                    <button
                      onClick={() => onPause(item.id)}
                      className="flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      <span>Pause</span>
                    </button>
                  ) : item.status !== 'completed' ? (
                    <button
                      onClick={() => onResume(item.id)}
                      className="flex items-center gap-1.5 rounded bg-idm-blue px-3 py-1 text-xs font-medium text-white hover:bg-idm-blue-hover"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Resume</span>
                    </button>
                  ) : null}
                  {item.status !== 'completed' && (
                    <button
                      onClick={() => {
                        onCancel(item.id);
                        onClose();
                      }}
                      className="flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1 text-xs font-medium hover:bg-red-50 hover:text-red-600 dark:border-slate-600 dark:bg-slate-800"
                    >
                      <Square className="h-3 w-3" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Segment Visualization + Table */}
              {showDetails && (
                <div className="space-y-2 pt-2">
                  <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Start positions and download progress by connections ({item.segments.length || 1} threads)
                  </div>
                  <div className="flex h-3 w-full overflow-hidden rounded-sm border border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                    {item.segments.map((seg) => {
                      const len = seg.end >= 0 ? seg.end - seg.start + 1 : 1;
                      const pct = Math.min(100, (seg.downloaded / len) * 100);
                      const widthShare = item.totalSize > 0 && seg.end >= 0 ? (len / item.totalSize) * 100 : 100 / Math.max(1, item.segments.length);
                      return (
                        <div
                          key={seg.id}
                          style={{ width: `${widthShare}%` }}
                          className="relative h-full border-r border-white/70 last:border-r-0 dark:border-slate-900"
                          title={`Connection #${seg.id + 1}: ${pct.toFixed(1)}% (${formatBytes(seg.downloaded)})`}
                        >
                          <div
                            className={`h-full transition-all duration-200 ${SEGMENT_STATUS_COLORS[seg.status] || 'bg-idm-blue'}`}
                            style={{ width: `${item.totalSize > 0 ? pct : seg.status === 'receiving' ? 50 : 0}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>

                  <div className="max-h-40 overflow-auto rounded border border-slate-200 dark:border-slate-700">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        <tr>
                          <th className="px-2 py-1">N.</th>
                          <th className="px-2 py-1">Downloaded</th>
                          <th className="px-2 py-1">Speed</th>
                          <th className="px-2 py-1">Info</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {item.segments.map((seg) => {
                          const segTotal = seg.end >= 0 ? seg.end - seg.start + 1 : -1;
                          return (
                            <tr key={seg.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="px-2 py-1 tabular-nums font-medium">{seg.id + 1}</td>
                              <td className="px-2 py-1 tabular-nums">
                                {formatBytes(seg.downloaded)}
                                {segTotal > 0 ? ` / ${formatBytes(segTotal)}` : ''}
                              </td>
                              <td className="px-2 py-1 tabular-nums">{formatSpeed(seg.speed)}</td>
                              <td className="px-2 py-1 capitalize">
                                {seg.status === 'receiving' ? 'Receiving data...' : seg.error || seg.status}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'limiter' && (
            <div className="space-y-4 py-2 text-xs">
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={limitEnabled}
                  onChange={(e) => applySpeedLimit(e.target.checked, limitKBps)}
                />
                <span>Use Speed Limiter for this download</span>
              </label>
              <div className="flex items-center gap-2 pl-5">
                <span className="text-slate-600 dark:text-slate-300">Maximum download speed:</span>
                <input
                  type="number"
                  min={10}
                  max={102400}
                  disabled={!limitEnabled}
                  value={limitKBps}
                  onChange={(e) => applySpeedLimit(limitEnabled, Math.max(10, Number(e.target.value) || 10))}
                  className="w-28 rounded border border-slate-300 bg-white px-2 py-1 tabular-nums disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800"
                />
                <span>KB/sec</span>
              </div>
              <p className="pl-5 text-slate-500">
                Changes apply immediately to all active connections for this file.
              </p>
            </div>
          )}

          {tab === 'completion' && (
            <div className="space-y-2.5 py-2 text-xs">
              {[
                { key: 'showCompleteDialog', label: 'Show download complete dialog' },
                { key: 'playSound', label: 'Play notification sound on completion' },
                { key: 'openFile', label: 'Open file automatically when done' },
                { key: 'openFolder', label: 'Open containing folder when done' },
              ].map((opt) => (
                <label key={opt.key} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(item.completionOptions[opt.key as keyof typeof item.completionOptions])}
                    onChange={(e) =>
                      onUpdate(item.id, {
                        completionOptions: {
                          ...item.completionOptions,
                          [opt.key]: e.target.checked,
                        },
                      })
                    }
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
