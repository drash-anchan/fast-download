import React, { useEffect, useState } from 'react';
import { FolderOpen, Settings, X } from 'lucide-react';
import type { AppSettings, AppStateSnapshot } from '../../shared/types';

interface OptionsDialogProps {
  settings: AppSettings;
  bridgeStatus: AppStateSnapshot['bridgeStatus'];
  onClose: () => void;
  onSave: (patch: Partial<AppSettings>) => Promise<void>;
}

type TabId = 'general' | 'filetypes' | 'saveto' | 'connection' | 'proxy' | 'browser';

export function OptionsDialog({ settings, bridgeStatus, onClose, onSave }: OptionsDialogProps) {
  const [tab, setTab] = useState<TabId>('general');
  const [draft, setDraft] = useState<AppSettings>({ ...settings, proxy: { ...settings.proxy }, categories: settings.categories.map((c) => ({ ...c, extensions: [...c.extensions] })) });
  const [extPath, setExtPath] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    window.idm.getExtensionPath().then(setExtPath).catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex h-[520px] w-full max-w-2xl flex-col rounded-md border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <div className="flex items-center gap-2 font-semibold">
            <Settings className="h-4 w-4 text-idm-blue" />
            <span>fast download Configuration</span>
          </div>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex border-b border-slate-200 bg-slate-50/70 px-3 pt-1 dark:border-slate-700 dark:bg-slate-800/60">
          {[
            { id: 'general', label: 'General' },
            { id: 'filetypes', label: 'File Types' },
            { id: 'saveto', label: 'Save To' },
            { id: 'connection', label: 'Connection' },
            { id: 'proxy', label: 'Proxy' },
            { id: 'browser', label: 'Browser Integration' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as TabId)}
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

        <div className="flex-1 space-y-3 overflow-auto p-4 text-xs">
          {tab === 'general' && (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block font-medium">Theme</label>
                <select
                  value={draft.theme}
                  onChange={(e) => setDraft({ ...draft, theme: e.target.value as AppSettings['theme'] })}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 dark:border-slate-600 dark:bg-slate-800"
                >
                  <option value="dark">Dark (Default)</option>
                  <option value="light">Light</option>
                </select>
              </div>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.clipboardWatch}
                  onChange={(e) => setDraft({ ...draft, clipboardWatch: e.target.checked })}
                />
                <span>Monitor clipboard for downloadable URLs</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.minimizeToTray}
                  onChange={(e) => setDraft({ ...draft, minimizeToTray: e.target.checked })}
                />
                <span>Minimize to system tray when closing window</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.showCompleteDialog}
                  onChange={(e) => setDraft({ ...draft, showCompleteDialog: e.target.checked })}
                />
                <span>Show Download Complete dialog by default</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.playSoundOnComplete}
                  onChange={(e) => setDraft({ ...draft, playSoundOnComplete: e.target.checked })}
                />
                <span>Play completion sound</span>
              </label>
            </div>
          )}

          {tab === 'filetypes' && (
            <div className="space-y-3">
              <div className="text-slate-500">Comma-separated extensions used for automatic categorization:</div>
              {draft.categories.map((cat, idx) => (
                <div key={cat.category}>
                  <label className="mb-1 block font-medium">{cat.category}</label>
                  <input
                    type="text"
                    value={cat.extensions.join(', ')}
                    onChange={(e) => {
                      const next = [...draft.categories];
                      next[idx] = {
                        ...cat,
                        extensions: e.target.value
                          .split(',')
                          .map((s) => s.trim().toLowerCase().replace(/^\./, ''))
                          .filter(Boolean),
                      };
                      setDraft({ ...draft, categories: next });
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] dark:border-slate-600 dark:bg-slate-800"
                  />
                </div>
              ))}
            </div>
          )}

          {tab === 'saveto' && (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block font-medium">Default Download Folder</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft.defaultSaveDir}
                    onChange={(e) => setDraft({ ...draft, defaultSaveDir: e.target.value })}
                    className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
                  />
                  <button
                    onClick={async () => {
                      const d = await window.idm.selectFolder(draft.defaultSaveDir);
                      if (d) setDraft({ ...draft, defaultSaveDir: d });
                    }}
                    className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-100 dark:border-slate-600"
                  >
                    <FolderOpen className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">Temporary Directory (for segmented parts)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft.tempDir}
                    onChange={(e) => setDraft({ ...draft, tempDir: e.target.value })}
                    className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
                  />
                  <button
                    onClick={async () => {
                      const d = await window.idm.selectFolder(draft.tempDir);
                      if (d) setDraft({ ...draft, tempDir: d });
                    }}
                    className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-100 dark:border-slate-600"
                  >
                    <FolderOpen className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="border-t border-slate-200 pt-2 dark:border-slate-700">
                <div className="mb-2 font-medium text-slate-600 dark:text-slate-300">Category Folders</div>
                {draft.categories.map((cat, idx) => (
                  <div key={cat.category} className="mb-2 flex items-center gap-2">
                    <span className="w-24 font-medium">{cat.category}</span>
                    <input
                      type="text"
                      value={cat.saveDir}
                      onChange={(e) => {
                        const next = [...draft.categories];
                        next[idx] = { ...cat, saveDir: e.target.value };
                        setDraft({ ...draft, categories: next });
                      }}
                      className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'connection' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block font-medium">Default max connections per download</label>
                  <input
                    type="number"
                    min={1}
                    max={32}
                    value={draft.defaultMaxConnections}
                    onChange={(e) =>
                      setDraft({ ...draft, defaultMaxConnections: Math.max(1, Math.min(32, Number(e.target.value) || 8)) })
                    }
                    className="w-24 rounded border border-slate-300 bg-white px-2 py-1 tabular-nums dark:border-slate-600 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Max retries per segment</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={draft.maxRetries}
                    onChange={(e) => setDraft({ ...draft, maxRetries: Math.max(1, Math.min(20, Number(e.target.value) || 5)) })}
                    className="w-24 rounded border border-slate-300 bg-white px-2 py-1 tabular-nums dark:border-slate-600 dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="rounded border border-slate-200 p-3 dark:border-slate-700">
                <label className="flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={draft.globalSpeedLimitEnabled}
                    onChange={(e) => setDraft({ ...draft, globalSpeedLimitEnabled: e.target.checked })}
                  />
                  <span>Enable Global Speed Limiter</span>
                </label>
                <div className="mt-2 flex items-center gap-2 pl-5">
                  <span>Max combined speed:</span>
                  <input
                    type="number"
                    min={10}
                    max={1024000}
                    disabled={!draft.globalSpeedLimitEnabled}
                    value={Math.round(draft.globalSpeedLimitBps / 1024)}
                    onChange={(e) =>
                      setDraft({ ...draft, globalSpeedLimitBps: Math.max(10, Number(e.target.value) || 10) * 1024 })
                    }
                    className="w-28 rounded border border-slate-300 bg-white px-2 py-1 tabular-nums disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800"
                  />
                  <span>KB/s</span>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">User-Agent Header</label>
                <input
                  type="text"
                  value={draft.userAgent}
                  onChange={(e) => setDraft({ ...draft, userAgent: e.target.value })}
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] dark:border-slate-600 dark:bg-slate-800"
                />
              </div>
            </div>
          )}

          {tab === 'proxy' && (
            <div className="space-y-3">
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={draft.proxy.enabled}
                  onChange={(e) => setDraft({ ...draft, proxy: { ...draft.proxy, enabled: e.target.checked } })}
                />
                <span>Use HTTP Proxy Server</span>
              </label>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="mb-1 block">Host</label>
                  <input
                    type="text"
                    disabled={!draft.proxy.enabled}
                    value={draft.proxy.host}
                    onChange={(e) => setDraft({ ...draft, proxy: { ...draft.proxy, host: e.target.value } })}
                    placeholder="127.0.0.1"
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Port</label>
                  <input
                    type="number"
                    disabled={!draft.proxy.enabled}
                    value={draft.proxy.port}
                    onChange={(e) => setDraft({ ...draft, proxy: { ...draft.proxy, port: Number(e.target.value) || 8080 } })}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 tabular-nums disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block">Username (optional)</label>
                  <input
                    type="text"
                    disabled={!draft.proxy.enabled}
                    value={draft.proxy.username || ''}
                    onChange={(e) => setDraft({ ...draft, proxy: { ...draft.proxy, username: e.target.value } })}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Password (optional)</label>
                  <input
                    type="password"
                    disabled={!draft.proxy.enabled}
                    value={draft.proxy.password || ''}
                    onChange={(e) => setDraft({ ...draft, proxy: { ...draft.proxy, password: e.target.value } })}
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800"
                  />
                </div>
              </div>
            </div>
          )}

          {tab === 'browser' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                <div>
                  <div className="font-semibold">Local Browser Bridge</div>
                  <div className="text-slate-500">
                    Endpoint: <code>http://127.0.0.1:{draft.bridgePort}</code>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    bridgeStatus.running
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {bridgeStatus.running ? 'Listening' : 'Stopped'}
                </span>
              </div>

              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.bridgeEnabled}
                  onChange={(e) => setDraft({ ...draft, bridgeEnabled: e.target.checked })}
                />
                <span>Enable browser extension bridge server</span>
              </label>

              <div>
                <label className="mb-1 block font-medium">Bridge Auth Token (paste into Chrome/Edge extension popup)</label>
                <input
                  type="text"
                  value={draft.bridgeToken}
                  onChange={(e) => setDraft({ ...draft, bridgeToken: e.target.value.trim() })}
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] dark:border-slate-600 dark:bg-slate-800"
                />
              </div>

              <div className="rounded border border-sky-200 bg-sky-50/70 p-3 text-slate-700 dark:border-sky-900 dark:bg-sky-950/30 dark:text-slate-300">
                <div className="mb-1 font-semibold">How to install the companion Chrome / Edge extension:</div>
                <ol className="list-decimal space-y-1 pl-4">
                  <li>Open <code>chrome://extensions</code> or <code>edge://extensions</code></li>
                  <li>Enable <strong>Developer mode</strong></li>
                  <li>Click <strong>Load unpacked</strong> and select:</li>
                </ol>
                <div className="mt-1.5 break-all rounded bg-white px-2 py-1 font-mono text-[10px] dark:bg-slate-900">
                  {extPath || 'browser-extension/'}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <button
            onClick={handleSave}
            disabled={saving}
            className="rounded bg-idm-blue px-4 py-1.5 text-xs font-semibold text-white hover:bg-idm-blue-hover disabled:opacity-50"
          >
            OK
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
