const portEl = document.getElementById('port');
const tokenEl = document.getElementById('token');
const interceptEl = document.getElementById('intercept');
const saveBtn = document.getElementById('save');
const statusEl = document.getElementById('status');

async function checkHealth(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    const data = await res.json();
    if (data.ok) {
      statusEl.textContent = `Connected (${data.activeCount} active / ${data.totalCount} total)`;
      statusEl.style.color = '#059669';
      return;
    }
  } catch {
    // offline
  }
  statusEl.textContent = 'fast download desktop app not reachable';
  statusEl.style.color = '#dc2626';
}

chrome.storage.local.get(
  { port: 41923, token: '', interceptDownloads: false },
  (cfg) => {
    portEl.value = cfg.port;
    tokenEl.value = cfg.token;
    interceptEl.checked = cfg.interceptDownloads;
    checkHealth(cfg.port);
  }
);

saveBtn.addEventListener('click', () => {
  const port = Number(portEl.value) || 41923;
  const token = tokenEl.value.trim();
  const interceptDownloads = interceptEl.checked;
  chrome.storage.local.set({ port, token, interceptDownloads }, () => {
    checkHealth(port);
  });
});
