import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  FileArchive,
  FileCode2,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Gauge,
  Globe,
  Info,
  Layers,
  ListChecks,
  Moon,
  Music,
  Pause,
  Play,
  Plus,
  Radar,
  Search,
  Settings,
  Square,
  Sun,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  AddDownloadRequest,
  AppStateSnapshot,
  DownloadItem,
} from '../shared/types';
import { formatBytes, formatEta, formatSpeed } from '../shared/utils';
import { AddUrlDialog } from './components/AddUrlDialog';
import { BatchDialog } from './components/BatchDialog';
import { CompleteDialog } from './components/CompleteDialog';
import { GrabberDialog } from './components/GrabberDialog';
import { OptionsDialog } from './components/OptionsDialog';
import { ProgressDialog } from './components/ProgressDialog';
import { PropertiesDialog } from './components/PropertiesDialog';
import { SchedulerDialog } from './components/SchedulerDialog';

type NavFilter =
  | { kind: 'all' }
  | { kind: 'category'; category: DownloadItem['category'] }
  | { kind: 'unfinished' }
  | { kind: 'finished' }
  | { kind: 'queue'; queueId: string };

type SortKey = 'fileName' | 'totalSize' | 'status' | 'speed' | 'eta' | 'lastTryAt';

function StatusBadge({ status }: { status: DownloadItem['status'] }) {
  const styles: Record<DownloadItem['status'], string> = {
    downloading: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
    connecting: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
    merging: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
    completed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    paused: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    queued: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    error: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
    cancelled: 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
  };
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold capitalize ${styles[status]}`}>
      {status === 'downloading' ? 'Downloading' : status}
    </span>
  );
}

function CategoryIcon({ category }: { category: DownloadItem['category'] }) {
  switch (category) {
    case 'Compressed':
      return <FileArchive className="h-4 w-4 text-amber-500" />;
    case 'Documents':
      return <FileText className="h-4 w-4 text-sky-500" />;
    case 'Music':
      return <Music className="h-4 w-4 text-pink-500" />;
    case 'Programs':
      return <FileCode2 className="h-4 w-4 text-indigo-500" />;
    case 'Video':
      return <Film className="h-4 w-4 text-purple-500" />;
    default:
      return <Download className="h-4 w-4 text-slate-500" />;
  }
}

export function App() {
  const [snapshot, setSnapshot] = useState<AppStateSnapshot | null>(null);
  const [nav, setNav] = useState<NavFilter>({ kind: 'all' });
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('lastTryAt');
  const [sortAsc, setSortAsc] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; item: DownloadItem } | null>(null);

  const [addUrlOpen, setAddUrlOpen] = useState<string | null | false>(false);
  const [progressId, setProgressId] = useState<string | null>(null);
  const [completeItem, setCompleteItem] = useState<DownloadItem | null>(null);
  const [schedulerOpen, setSchedulerOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [grabberOpen, setGrabberOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [propsId, setPropsId] = useState<string | null>(null);
  const [clipboardBanner, setClipboardBanner] = useState<string | null>(null);

  useEffect(() => {
    window.idm.getState().then(setSnapshot);
    const unsubState = window.idm.onStateUpdate(setSnapshot);
    const unsubComplete = window.idm.onDownloadComplete((item) => {
      if (item.completionOptions.showCompleteDialog) {
        setCompleteItem(item);
      }
    });
    const unsubClip = window.idm.onClipboardUrl((url) => {
      setClipboardBanner(url);
    });
    return () => {
      unsubState();
      unsubComplete();
      unsubClip();
    };
  }, []);

  useEffect(() => {
    if (!snapshot) return;
    document.documentElement.classList.toggle('dark', snapshot.settings.theme === 'dark');
  }, [snapshot?.settings.theme]);

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  const filteredDownloads = useMemo(() => {
    if (!snapshot) return [];
    const q = search.trim().toLowerCase();
    const list = snapshot.downloads.filter((item) => {
      if (nav.kind === 'category' && item.category !== nav.category) return false;
      if (nav.kind === 'unfinished' && item.status === 'completed') return false;
      if (nav.kind === 'finished' && item.status !== 'completed') return false;
      if (nav.kind === 'queue' && item.queueId !== nav.queueId) return false;
      if (q) {
        return (
          item.fileName.toLowerCase().includes(q) ||
          item.url.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
    list.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'string' && typeof bv === 'string') {
        return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      return sortAsc ? Number(av) - Number(bv) : Number(bv) - Number(av);
    });
    return list;
  }, [snapshot, nav, search, sortKey, sortAsc]);

  if (!snapshot) {
    return (
      <div className="flex h-full items-center justify-center bg-[#0f172a] text-slate-400">
        Loading fast download...
      </div>
    );
  }

  const selectedItem = snapshot.downloads.find((d) => d.id === selectedId) || null;
  const progressItem = snapshot.downloads.find((d) => d.id === progressId) || null;
  const propsItem = snapshot.downloads.find((d) => d.id === propsId) || null;
  const activeDownloads = snapshot.downloads.filter(
    (d) => d.status === 'downloading' || d.status === 'connecting' || d.status === 'merging'
  );
  const totalSpeed = activeDownloads.reduce((sum, d) => sum + d.speed, 0);
  const countBy = (fn: (d: DownloadItem) => boolean) => snapshot.downloads.filter(fn).length;

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(key === 'fileName');
    }
  };

  const handleAddDownload = async (req: AddDownloadRequest) => {
    const item = await window.idm.addDownload(req);
    setSelectedId(item.id);
    if (req.startImmediately !== false) setProgressId(item.id);
  };

  const toolbarBtn =
    'flex flex-col items-center justify-center gap-0.5 rounded px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-200/80 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800';

  return (
    <div className="flex h-full flex-col bg-[#f5f7fa] text-slate-900 dark:bg-[#0f172a] dark:text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-300 bg-gradient-to-b from-white to-slate-100 px-2 py-1 dark:border-slate-800 dark:from-slate-900 dark:to-slate-950">
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            className={toolbarBtn}
            onClick={async () => {
              const clip = await window.idm.getClipboardUrl();
              setAddUrlOpen(clip || '');
            }}
          >
            <Plus className="h-5 w-5 text-idm-blue" />
            <span>Add URL</span>
          </button>
          <button
            className={toolbarBtn}
            disabled={!selectedItem || selectedItem.status === 'completed'}
            onClick={() => selectedItem && window.idm.startDownload(selectedItem.id)}
          >
            <Play className="h-5 w-5 text-emerald-600" />
            <span>Resume</span>
          </button>
          <button
            className={toolbarBtn}
            disabled={!selectedItem || selectedItem.status === 'completed' || selectedItem.status === 'paused'}
            onClick={() => selectedItem && window.idm.pauseDownload(selectedItem.id)}
          >
            <Pause className="h-5 w-5 text-amber-500" />
            <span>Stop</span>
          </button>
          <button className={toolbarBtn} onClick={() => window.idm.pauseAll()}>
            <Square className="h-5 w-5 text-red-500" />
            <span>Stop All</span>
          </button>
          <div className="mx-1 h-8 w-px bg-slate-300 dark:bg-slate-700" />
          <button
            className={toolbarBtn}
            disabled={!selectedItem}
            onClick={() => {
              if (!selectedItem) return;
              window.idm.deleteDownload(selectedItem.id, false);
              setSelectedId(null);
            }}
          >
            <Trash2 className="h-5 w-5 text-slate-600 dark:text-slate-300" />
            <span>Delete</span>
          </button>
          <button className={toolbarBtn} onClick={() => window.idm.deleteCompleted(false)}>
            <XCircle className="h-5 w-5 text-slate-600 dark:text-slate-300" />
            <span>Clear Done</span>
          </button>
          <div className="mx-1 h-8 w-px bg-slate-300 dark:bg-slate-700" />
          <button className={toolbarBtn} onClick={() => setSchedulerOpen(true)}>
            <CalendarClock className="h-5 w-5 text-sky-600" />
            <span>Scheduler</span>
          </button>
          <button className={toolbarBtn} onClick={() => window.idm.startQueue('main')}>
            <ListChecks className="h-5 w-5 text-emerald-600" />
            <span>Start Queue</span>
          </button>
          <button className={toolbarBtn} onClick={() => setBatchOpen(true)}>
            <Layers className="h-5 w-5 text-indigo-500" />
            <span>Batch</span>
          </button>
          <button className={toolbarBtn} onClick={() => setGrabberOpen(true)}>
            <Radar className="h-5 w-5 text-purple-500" />
            <span>Grabber</span>
          </button>
          <button className={toolbarBtn} onClick={() => setOptionsOpen(true)}>
            <Settings className="h-5 w-5 text-slate-600 dark:text-slate-300" />
            <span>Options</span>
          </button>
        </div>

        <div className="flex items-center gap-2 pr-1">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter downloads..."
              className="w-44 rounded border border-slate-300 bg-white py-1 pl-7 pr-2 text-xs outline-none focus:border-idm-blue dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <button
            onClick={() => window.idm.saveSettings({ theme: snapshot.settings.theme === 'dark' ? 'light' : 'dark' })}
            className="rounded p-1.5 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
            title="Toggle Light/Dark theme"
          >
            {snapshot.settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {clipboardBanner && (
        <div className="flex items-center justify-between border-b border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-900 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-200">
          <div className="flex min-w-0 items-center gap-2">
            <Globe className="h-3.5 w-3.5 shrink-0 text-idm-blue" />
            <span className="truncate">
              Downloadable link detected in clipboard: <strong>{clipboardBanner}</strong>
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2 pl-3">
            <button
              onClick={() => {
                setAddUrlOpen(clipboardBanner);
                setClipboardBanner(null);
              }}
              className="rounded bg-idm-blue px-2.5 py-0.5 font-semibold text-white hover:bg-idm-blue-hover"
            >
              Download
            </button>
            <button onClick={() => setClipboardBanner(null)} className="hover:underline">
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-52 shrink-0 flex-col overflow-auto border-r border-slate-300 bg-white p-2 text-xs dark:border-slate-800 dark:bg-slate-900/90">
          <div className="mb-1 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Categories</div>
          <nav className="space-y-0.5">
            {[
              { label: 'All Downloads', filter: { kind: 'all' } as NavFilter, count: snapshot.downloads.length, icon: <Folder className="h-4 w-4 text-idm-blue" /> },
              { label: 'Compressed', filter: { kind: 'category', category: 'Compressed' } as NavFilter, count: countBy((d) => d.category === 'Compressed'), icon: <FileArchive className="h-4 w-4 text-amber-500" /> },
              { label: 'Documents', filter: { kind: 'category', category: 'Documents' } as NavFilter, count: countBy((d) => d.category === 'Documents'), icon: <FileText className="h-4 w-4 text-sky-500" /> },
              { label: 'Music', filter: { kind: 'category', category: 'Music' } as NavFilter, count: countBy((d) => d.category === 'Music'), icon: <Music className="h-4 w-4 text-pink-500" /> },
              { label: 'Programs', filter: { kind: 'category', category: 'Programs' } as NavFilter, count: countBy((d) => d.category === 'Programs'), icon: <FileCode2 className="h-4 w-4 text-indigo-500" /> },
              { label: 'Video', filter: { kind: 'category', category: 'Video' } as NavFilter, count: countBy((d) => d.category === 'Video'), icon: <Film className="h-4 w-4 text-purple-500" /> },
              { label: 'Unfinished', filter: { kind: 'unfinished' } as NavFilter, count: countBy((d) => d.status !== 'completed'), icon: <Clock className="h-4 w-4 text-amber-600" /> },
              { label: 'Finished', filter: { kind: 'finished' } as NavFilter, count: countBy((d) => d.status === 'completed'), icon: <CheckCircle2 className="h-4 w-4 text-emerald-600" /> },
            ].map((entry) => {
              const active = JSON.stringify(nav) === JSON.stringify(entry.filter);
              return (
                <button
                  key={entry.label}
                  onClick={() => setNav(entry.filter)}
                  className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left transition ${
                    active
                      ? 'bg-idm-blue/10 font-semibold text-idm-blue dark:bg-idm-blue/25 dark:text-sky-300'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    {entry.icon}
                    <span className="truncate">{entry.label}</span>
                  </span>
                  <span className="tabular-nums text-[10px] text-slate-400">{entry.count}</span>
                </button>
              );
            })}
          </nav>

          <div className="mb-1 mt-4 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Queues</div>
          <nav className="space-y-0.5">
            {snapshot.queues.map((q) => {
              const filter: NavFilter = { kind: 'queue', queueId: q.id };
              const active = JSON.stringify(nav) === JSON.stringify(filter);
              return (
                <button
                  key={q.id}
                  onClick={() => setNav(filter)}
                  className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left transition ${
                    active
                      ? 'bg-idm-blue/10 font-semibold text-idm-blue dark:bg-idm-blue/25 dark:text-sky-300'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${q.running ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                    <span className="truncate">{q.name}</span>
                  </span>
                  <span className="tabular-nums text-[10px] text-slate-400">
                    {countBy((d) => d.queueId === q.id)}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white dark:bg-slate-950">
          <div className="flex-1 overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-slate-300 bg-slate-100 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                <tr>
                  {[
                    { key: 'fileName', label: 'File Name', cls: 'w-[30%]' },
                    { key: 'totalSize', label: 'Size', cls: 'w-[10%]' },
                    { key: 'status', label: 'Status', cls: 'w-[18%]' },
                    { key: 'eta', label: 'Time Left', cls: 'w-[10%]' },
                    { key: 'speed', label: 'Transfer Rate', cls: 'w-[11%]' },
                    { key: 'lastTryAt', label: 'Last Try', cls: 'w-[11%]' },
                  ].map((col) => (
                    <th
                      key={col.key}
                      onClick={() => handleSort(col.key as SortKey)}
                      className={`cursor-pointer border-r border-slate-200 px-2.5 py-1.5 hover:bg-slate-200/70 dark:border-slate-800 dark:hover:bg-slate-800 ${col.cls}`}
                    >
                      {col.label}
                      {sortKey === col.key ? (sortAsc ? ' ▲' : ' ▼') : ''}
                    </th>
                  ))}
                  <th className="px-2.5 py-1.5">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredDownloads.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-16 text-center text-slate-400">
                      <Download className="mx-auto mb-2 h-8 w-8 opacity-40" />
                      <div className="font-medium">No downloads yet</div>
                      <div className="mt-0.5 text-[11px]">
                        Click <strong>Add URL</strong>, use <strong>Batch</strong>, or send a link from the companion browser extension.
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredDownloads.map((item) => {
                    const isSelected = item.id === selectedId;
                    const pct = item.totalSize > 0 ? Math.min(100, (item.downloadedSize / item.totalSize) * 100) : 0;
                    return (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedId(item.id)}
                        onDoubleClick={() => {
                          if (item.status === 'completed') window.idm.openFile(item.id);
                          else setProgressId(item.id);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setSelectedId(item.id);
                          setContextMenu({ x: e.clientX, y: e.clientY, item });
                        }}
                        className={`cursor-default select-none transition ${
                          isSelected ? 'bg-idm-blue/10 dark:bg-idm-blue/25' : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                        }`}
                      >
                        <td className="max-w-0 truncate px-2.5 py-1.5">
                          <div className="flex items-center gap-2">
                            <CategoryIcon category={item.category} />
                            <span className="truncate font-medium" title={item.fileName}>
                              {item.fileName}
                            </span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 tabular-nums text-slate-600 dark:text-slate-300">
                          {formatBytes(item.totalSize)}
                        </td>
                        <td className="px-2.5 py-1.5">
                          <div className="flex items-center gap-2">
                            <StatusBadge status={item.status} />
                            {item.status !== 'completed' && item.totalSize > 0 && (
                              <span className="tabular-nums text-[10px] text-slate-500">{pct.toFixed(1)}%</span>
                            )}
                          </div>
                          {item.status !== 'completed' && item.status !== 'cancelled' && (
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                              <div
                                className={`h-full transition-all ${
                                  item.status === 'error'
                                    ? 'bg-red-500'
                                    : item.status === 'paused'
                                    ? 'bg-amber-400'
                                    : 'bg-idm-blue'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 tabular-nums text-slate-600 dark:text-slate-300">
                          {item.status === 'downloading' ? formatEta(item.eta) : '—'}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 tabular-nums text-slate-600 dark:text-slate-300">
                          {item.speed > 0 ? formatSpeed(item.speed) : '—'}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 tabular-nums text-[11px] text-slate-500">
                          {new Date(item.lastTryAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="max-w-0 truncate px-2.5 py-1.5 text-slate-500" title={item.error || item.description}>
                          {item.error ? <span className="text-red-500">{item.error}</span> : item.description || ''}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </main>
      </div>

      <footer className="flex items-center justify-between border-t border-slate-300 bg-slate-100 px-3 py-1 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <div className="flex items-center gap-4">
          <span>
            Active: <strong className="tabular-nums text-slate-900 dark:text-slate-100">{activeDownloads.length}</strong>
          </span>
          <span>
            Total Speed:{' '}
            <strong className="tabular-nums text-idm-blue dark:text-sky-400">{formatSpeed(totalSpeed)}</strong>
          </span>
          <span>
            Bridge:{' '}
            <strong className={snapshot.bridgeStatus.running ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
              {snapshot.bridgeStatus.running ? `127.0.0.1:${snapshot.bridgeStatus.port}` : 'Off'}
            </strong>
          </span>
        </div>

        <button
          onClick={() =>
            window.idm.saveSettings({
              globalSpeedLimitEnabled: !snapshot.settings.globalSpeedLimitEnabled,
            })
          }
          className={`flex items-center gap-1.5 rounded px-2 py-0.5 font-medium transition ${
            snapshot.settings.globalSpeedLimitEnabled
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              : 'hover:bg-slate-200 dark:hover:bg-slate-800'
          }`}
        >
          <Gauge className="h-3.5 w-3.5" />
          <span>
            Speed Limiter:{' '}
            {snapshot.settings.globalSpeedLimitEnabled
              ? `ON (${Math.round(snapshot.settings.globalSpeedLimitBps / 1024)} KB/s)`
              : 'OFF'}
          </span>
        </button>
      </footer>

      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-50 w-48 rounded-md border border-slate-300 bg-white py-1 text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          {contextMenu.item.status === 'completed' ? (
            <>
              <button
                onClick={() => window.idm.openFile(contextMenu.item.id)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" /> Open
              </button>
              <button
                onClick={() => window.idm.showInFolder(contextMenu.item.id)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <FolderOpen className="h-3.5 w-3.5" /> Open Folder
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setProgressId(contextMenu.item.id)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" /> Show Progress
              </button>
              {contextMenu.item.status === 'downloading' ? (
                <button
                  onClick={() => window.idm.pauseDownload(contextMenu.item.id)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Pause className="h-3.5 w-3.5" /> Stop Download
                </button>
              ) : (
                <button
                  onClick={() => window.idm.startDownload(contextMenu.item.id)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Play className="h-3.5 w-3.5" /> Resume Download
                </button>
              )}
            </>
          )}
          <div className="my-1 border-t border-slate-200 dark:border-slate-700" />
          <button
            onClick={() => setPropsId(contextMenu.item.id)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Info className="h-3.5 w-3.5" /> Properties
          </button>
          <button
            onClick={() => window.idm.deleteDownload(contextMenu.item.id, false)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <Trash2 className="h-3.5 w-3.5" /> Remove from list
          </button>
          <button
            onClick={() => window.idm.deleteDownload(contextMenu.item.id, true)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete with file
          </button>
        </div>
      )}

      {addUrlOpen !== false && (
        <AddUrlDialog
          initialUrl={addUrlOpen || ''}
          settings={snapshot.settings}
          queues={snapshot.queues}
          onClose={() => setAddUrlOpen(false)}
          onAdd={handleAddDownload}
        />
      )}
      {progressItem && (
        <ProgressDialog
          item={progressItem}
          onClose={() => setProgressId(null)}
          onPause={(id) => window.idm.pauseDownload(id)}
          onResume={(id) => window.idm.startDownload(id)}
          onCancel={(id) => window.idm.cancelDownload(id)}
          onUpdate={(id, patch) => window.idm.updateDownload(id, patch)}
        />
      )}
      {completeItem && <CompleteDialog item={completeItem} onClose={() => setCompleteItem(null)} />}
      {schedulerOpen && (
        <SchedulerDialog
          queues={snapshot.queues}
          downloads={snapshot.downloads}
          onClose={() => setSchedulerOpen(false)}
        />
      )}
      {batchOpen && (
        <BatchDialog
          queues={snapshot.queues}
          onClose={() => setBatchOpen(false)}
          onAddBatch={async (reqs) => {
            await window.idm.addBatchDownloads(reqs);
          }}
        />
      )}
      {grabberOpen && (
        <GrabberDialog
          queues={snapshot.queues}
          onClose={() => setGrabberOpen(false)}
          onAddBatch={async (reqs) => {
            await window.idm.addBatchDownloads(reqs);
          }}
        />
      )}
      {optionsOpen && (
        <OptionsDialog
          settings={snapshot.settings}
          bridgeStatus={snapshot.bridgeStatus}
          onClose={() => setOptionsOpen(false)}
          onSave={async (patch) => {
            await window.idm.saveSettings(patch);
          }}
        />
      )}
      {propsItem && (
        <PropertiesDialog
          item={propsItem}
          queues={snapshot.queues}
          onClose={() => setPropsId(null)}
          onUpdate={(id, patch) => window.idm.updateDownload(id, patch)}
        />
      )}
    </div>
  );
}
