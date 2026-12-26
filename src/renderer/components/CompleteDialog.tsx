import React, { useState } from 'react';
import { CheckCircle2, ExternalLink, FolderOpen, ShieldCheck, X } from 'lucide-react';
import type { DownloadItem } from '../../shared/types';
import { formatBytes } from '../../shared/utils';

interface CompleteDialogProps {
  item: DownloadItem;
  onClose: () => void;
}

export function CompleteDialog({ item, onClose }: CompleteDialogProps) {
  const [checksum, setChecksum] = useState(item.checksum || null);
  const [hashing, setHashing] = useState(false);

  const handleVerify = async () => {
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
        <div className="flex items-center justify-between border-b border-slate-200 bg-emerald-50 px-4 py-2.5 dark:border-slate-700 dark:bg-emerald-950/40">
          <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            <span>Download Complete</span>
          </div>
          <button onClick={onClose} className="rounded p-1 hover:bg-emerald-100 dark:hover:bg-emerald-900/50">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4 text-xs">
          <div>
            <div className="text-slate-500">File Name</div>
            <div className="break-all text-sm font-semibold text-slate-900 dark:text-slate-100">{item.fileName}</div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-slate-500">Downloaded</div>
              <div className="tabular-nums font-medium">{formatBytes(item.downloadedSize)}</div>
            </div>
            <div>
              <div className="text-slate-500">Category</div>
              <div className="font-medium">{item.category}</div>
            </div>
          </div>
          <div>
            <div className="text-slate-500">Saved As</div>
            <div className="break-all rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
              {item.savePath}
            </div>
          </div>
          {checksum && (
            <div className="space-y-1 rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-800">
              <div className="break-all"><strong>MD5:</strong> {checksum.md5}</div>
              <div className="break-all"><strong>SHA-256:</strong> {checksum.sha256}</div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
          <button
            onClick={handleVerify}
            disabled={hashing}
            className="mr-auto flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-700"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{hashing ? 'Hashing...' : 'Verify Checksum'}</span>
          </button>
          <button
            onClick={() => window.idm.openFile(item.id)}
            className="flex items-center gap-1.5 rounded bg-idm-blue px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-idm-blue-hover"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Open</span>
          </button>
          <button
            onClick={() => window.idm.showInFolder(item.id)}
            className="flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-700"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Open Folder</span>
          </button>
          <button
            onClick={onClose}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
