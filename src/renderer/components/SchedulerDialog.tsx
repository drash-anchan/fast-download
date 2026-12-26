import React, { useState } from 'react';
import { CalendarClock, Play, Plus, Square, Trash2, X } from 'lucide-react';
import type { DownloadItem, QueueConfig } from '../../shared/types';

interface SchedulerDialogProps {
  queues: QueueConfig[];
  downloads: DownloadItem[];
  onClose: () => void;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function SchedulerDialog({ queues, downloads, onClose }: SchedulerDialogProps) {
  const [selectedId, setSelectedId] = useState(queues[0]?.id || 'main');
  const current = queues.find((q) => q.id === selectedId) || queues[0];
  const [draft, setDraft] = useState<QueueConfig>(current);
  const [newQueueName, setNewQueueName] = useState('');

  const selectQueue = (q: QueueConfig) => {
    setSelectedId(q.id);
    setDraft({ ...q });
  };

  const handleSave = async () => {
    await window.idm.saveQueue(draft);
  };

  const handleCreateQueue = async () => {
    const name = newQueueName.trim();
    if (!name) return;
    const created: QueueConfig = {
      id: `q_${Date.now()}`,
      name,
      maxSimultaneous: 3,
      running: false,
      scheduleEnabled: false,
      startTime: '02:00',
      stopTime: '06:00',
      days: [0, 1, 2, 3, 4, 5, 6],
      onCompleteAction: 'none',
    };
    await window.idm.saveQueue(created);
    setNewQueueName('');
    selectQueue(created);
  };

  const handleDeleteQueue = async () => {
    if (draft.id === 'main') return;
    await window.idm.deleteQueue(draft.id);
    const fallback = queues.find((q) => q.id === 'main');
    if (fallback) selectQueue(fallback);
  };

  const queueItems = downloads.filter((d) => d.queueId === draft.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex h-[540px] w-full max-w-3xl flex-col rounded-md border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center gap-2 font-semibold">
            <CalendarClock className="h-4 w-4 text-idm-blue" />
            <span>Scheduler & Queues</span>
          </div>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Left Queue List */}
          <div className="flex w-56 flex-col border-r border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/60">
            <div className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Queues
            </div>
            <div className="flex-1 space-y-1 overflow-auto">
              {queues.map((q) => (
                <button
                  key={q.id}
                  onClick={() => selectQueue(q)}
                  className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs ${
                    draft.id === q.id
                      ? 'bg-idm-blue text-white'
                      : 'hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <span className="truncate font-medium">{q.name}</span>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      q.running ? 'bg-emerald-400' : 'bg-slate-400/50'
                    }`}
                  />
                </button>
              ))}
            </div>
            <div className="mt-2 flex gap-1 border-t border-slate-200 pt-2 dark:border-slate-700">
              <input
                type="text"
                placeholder="New queue..."
                value={newQueueName}
                onChange={(e) => setNewQueueName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCreateQueue()}
                className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-600 dark:bg-slate-900"
              />
              <button
                onClick={handleCreateQueue}
                className="rounded bg-idm-blue p-1 text-white hover:bg-idm-blue-hover"
                title="Add queue"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Right Queue Settings */}
          <div className="flex-1 space-y-4 overflow-auto p-4 text-xs">
            <div className="flex items-center justify-between">
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-sm font-semibold dark:border-slate-600 dark:bg-slate-800"
              />
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.idm.startQueue(draft.id)}
                  className="flex items-center gap-1 rounded bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Start Now</span>
                </button>
                <button
                  onClick={() => window.idm.stopQueue(draft.id)}
                  className="flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 font-medium hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800"
                >
                  <Square className="h-3 w-3" />
                  <span>Stop</span>
                </button>
                {draft.id !== 'main' && (
                  <button
                    onClick={handleDeleteQueue}
                    className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950/50"
                    title="Delete queue"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 rounded border border-slate-200 p-3 dark:border-slate-700">
              <div>
                <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">
                  Max simultaneous downloads
                </label>
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={draft.maxSimultaneous}
                  onChange={(e) =>
                    setDraft({ ...draft, maxSimultaneous: Math.max(1, Math.min(16, Number(e.target.value) || 1)) })
                  }
                  className="w-24 rounded border border-slate-300 bg-white px-2 py-1 tabular-nums dark:border-slate-600 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">
                  When queue finishes
                </label>
                <select
                  value={draft.onCompleteAction}
                  onChange={(e) =>
                    setDraft({ ...draft, onCompleteAction: e.target.value as QueueConfig['onCompleteAction'] })
                  }
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
                >
                  <option value="none">Do nothing</option>
                  <option value="notify">Show notification</option>
                  <option value="exit">Exit fast download</option>
                </select>
              </div>
            </div>

            <div className="space-y-3 rounded border border-slate-200 p-3 dark:border-slate-700">
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={draft.scheduleEnabled}
                  onChange={(e) => setDraft({ ...draft, scheduleEnabled: e.target.checked })}
                />
                <span>Enable automatic schedule</span>
              </label>

              <div className="grid grid-cols-2 gap-3 pl-5">
                <div>
                  <label className="mb-1 block text-slate-500">Start download at</label>
                  <input
                    type="time"
                    disabled={!draft.scheduleEnabled}
                    value={draft.startTime}
                    onChange={(e) => setDraft({ ...draft, startTime: e.target.value })}
                    className="rounded border border-slate-300 bg-white px-2 py-1 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-500">Stop download at</label>
                  <input
                    type="time"
                    disabled={!draft.scheduleEnabled}
                    value={draft.stopTime}
                    onChange={(e) => setDraft({ ...draft, stopTime: e.target.value })}
                    className="rounded border border-slate-300 bg-white px-2 py-1 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="pl-5">
                <div className="mb-1 text-slate-500">Repeat on days</div>
                <div className="flex flex-wrap gap-1.5">
                  {DAY_LABELS.map((label, idx) => {
                    const active = draft.days.includes(idx);
                    return (
                      <button
                        key={label}
                        disabled={!draft.scheduleEnabled}
                        onClick={() => {
                          const next = active
                            ? draft.days.filter((d) => d !== idx)
                            : [...draft.days, idx].sort();
                          setDraft({ ...draft, days: next });
                        }}
                        className={`rounded border px-2 py-0.5 text-[11px] font-medium disabled:opacity-50 ${
                          active
                            ? 'border-idm-blue bg-idm-blue text-white'
                            : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1 font-semibold text-slate-600 dark:text-slate-300">
                Files in queue ({queueItems.length})
              </div>
              <div className="max-h-36 overflow-auto rounded border border-slate-200 dark:border-slate-700">
                {queueItems.length === 0 ? (
                  <div className="p-3 text-center text-slate-400">No files in this queue.</div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {queueItems.map((item) => (
                        <tr key={item.id}>
                          <td className="truncate px-2 py-1 font-medium">{item.fileName}</td>
                          <td className="px-2 py-1 capitalize text-slate-500">{item.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <button
            onClick={handleSave}
            className="rounded bg-idm-blue px-4 py-1.5 text-xs font-semibold text-white hover:bg-idm-blue-hover"
          >
            Apply
          </button>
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
