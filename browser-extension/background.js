const DEFAULT_CONFIG = {
  port: 41923,
  token: '',
  interceptDownloads: false,
};

async function getConfig() {
  const stored = await chrome.storage.local.get(DEFAULT_CONFIG);
  return { ...DEFAULT_CONFIG, ...stored };
}

async function sendToIdm(url, fileName, description) {
  const cfg = await getConfig();
  const res = await fetch(`http://127.0.0.1:${cfg.port}/api/download`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-IDM-Token': cfg.token || '',
    },
    body: JSON.stringify({
      url,
      fileName: fileName || undefined,
      description: description || 'Sent from browser extension',
      startImmediately: true,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'fast-download-link',
    title: 'Download with fast download',
    contexts: ['link', 'image', 'video', 'audio'],
  });
});

chrome.contextMenus.onClicked.addListener(async (info) => {
  const targetUrl = info.linkUrl || info.srcUrl;
  if (!targetUrl) return;
  try {
    await sendToIdm(targetUrl, '', 'Context menu download');
  } catch (err) {
    console.warn('fast download bridge error:', err);
  }
});

chrome.downloads.onCreated.addListener(async (downloadItem) => {
  const cfg = await getConfig();
  if (!cfg.interceptDownloads) return;

  // Never intercept historical downloads replayed by the browser on startup/sync
  if (downloadItem.state !== 'in_progress') return;
  const startedAt = downloadItem.startTime ? Date.parse(downloadItem.startTime) : Date.now();
  if (Number.isFinite(startedAt) && Date.now() - startedAt > 10000) return;

  const url = downloadItem.finalUrl || downloadItem.url;
  if (!url || !/^https?:\/\//i.test(url)) return;

  // Strip local directory paths so only the bare filename is sent
  const bareName = downloadItem.filename ? downloadItem.filename.split(/[/\\]/).pop() : '';

  try {
    await sendToIdm(url, bareName || '', 'Intercepted browser download');
    chrome.downloads.cancel(downloadItem.id);
    chrome.downloads.erase({ id: downloadItem.id });
  } catch {
    // Allow browser download if desktop app is offline
  }
});
