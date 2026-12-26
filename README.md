# IDM Clone (Internet Download Manager Clone)

A full-featured Windows desktop clone of **Internet Download Manager** built with **Electron**, **React**, **TypeScript**, **Tailwind CSS**, and a native **Node.js multi-threaded HTTP/HTTPS Range download engine**.

## Features Included

- **Multi-threaded Segmented Downloads** — configurable 1–32 parallel HTTP Range connections per file, automatic single-connection fallback when Range isn't supported, redirect handling (up to 10 hops), `Content-Disposition` filename detection, retry with backoff, and automatic merging of `.part` chunks.
- **Pause / Resume / Cancel** — persists `.part` files on disk so unfinished downloads survive app restarts.
- **Classic IDM Progress Dialog** — live overall progress, transfer rate, ETA, resume capability badge, **visual per-segment progress map**, per-connection thread table, **Speed Limiter** tab, and **Options on Completion** tab.
- **Categories & Smart Auto-Sorting** — `All Downloads`, `Compressed`, `Documents`, `Music`, `Programs`, `Video`, `Unfinished`, `Finished`, plus customizable extension rules and per-category download folders.
- **Queues & Scheduler** — multiple named queues (`Main Download Queue`, `Synchronization Queue`, custom queues), max simultaneous downloads, day/time scheduling, and completion actions.
- **Batch Download Generator** — wildcard pattern expansion like `https://example.com/img_[001-020].jpg` or `[a-z]` with step size and live preview.
- **Site Grabber** — crawl web pages (depth 1–3, same-domain lock) and filter discovered links by type (Images, Audio, Video, Archives, Documents) to enqueue in bulk.
- **Speed Limiter** — both global (status bar toggle) and per-download token-bucket throttling.
- **Clipboard URL Watcher** — automatically detects downloadable links copied to the clipboard and prompts you in-app.
- **Browser Integration (Chrome / Edge MV3 Extension)** — companion extension in `browser-extension/` connects to the local authenticated HTTP bridge (`http://127.0.0.1:41923`) with a right-click *"Download with IDM Clone"* menu and optional automatic browser download interception.
- **Checksums & Properties** — compute MD5, SHA-1, and SHA-256 hashes from the Complete or Properties dialog.
- **System Tray, Proxy & Light/Dark Theme** — minimize to tray, HTTP proxy support, and clean light (classic IDM) or dark mode.

## Quick Start

```powershell
cd C:\Users\mysel\Documents\idm-clone
npm install
npm run start
```

### Development Mode (Hot Reload)

```powershell
npm run dev
```

### Run Tests & Build

```powershell
npm test
npm run typecheck
npm run build
```

## Installing the Companion Browser Extension

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `C:\Users\mysel\Documents\idm-clone\browser-extension`.
4. Open **Options → Browser Integration** inside the IDM Clone app, copy the **Bridge Auth Token**, paste it into the extension popup, and click **Save & Test Connection**.
