<div align="center">
  <img src="assets/icon.svg" width="84" height="84" alt="XPlus Logo" />
  <h1>XPlus</h1>
  <p>
    <strong>Your all-in-one companion for X — unlock hidden metrics, extended insights, lossless downloads, Markdown copy, and a cleaner feed in one lightweight extension.</strong>
  </p>
  <p>
    <strong>你的 X 全能增强助手</strong> —— 一个插件搞定<strong>隐藏数据显影</strong>、<strong>拓展数据洞察</strong>、存素材与去广告，装这一个就够了。
  </p>
  <p>
    <img src="https://img.shields.io/badge/version-v0.6.0-FF7A00?style=flat-square" alt="Version v0.6.0" />
    <img src="https://img.shields.io/badge/Chrome-Manifest%20V3-1D9BF0?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/permissions-storage%20only-00BA7C?style=flat-square" alt="Storage Permission Only" />
    <img src="https://img.shields.io/badge/build-zero%20deps-2F3336?style=flat-square" alt="Zero Build" />
    <img src="https://img.shields.io/badge/license-MIT-536471?style=flat-square" alt="MIT License" />
  </p>
  <p>
    <strong>English</strong> ·
    <a href="README.zh-CN.md">简体中文</a> ·
    <a href="https://github.com/016/x-plus/releases">Releases</a> ·
    <a href="https://github.com/016/x-plus/issues">Report Issue</a> ·
    <a href="https://dpit.lib00.com">Website</a> ·
    <a href="https://x.com/DPIT_HQ">X (@DPIT_HQ)</a>
  </p>
</div>

> 中文用户请直接阅读完整中文文档：[简体中文 README](README.zh-CN.md) · [架构与模块指南](docs/ARCHITECTURE.zh-CN.md) · [产品路线图](docs/ROADMAP.zh-CN.md)

---

## Preview

<div align="center">
  <table>
    <tr>
      <td align="center" valign="top">
        <img src="docs/images/timeline-en.jpg" width="491" alt="XPlus enhanced timeline annotated 1 to 9: followers badge, exact timestamp, high-save and breakout signals, quote split, 4-metric +N growth deltas, one-click Markdown copy, and floating traffic trend chart" />
        <br />
        <sub><strong>Enhanced X Feed &amp; Traffic Trend Popover</strong> (annotated <code>1–9</code> below)</sub>
      </td>
      <td align="center" valign="top">
        <img src="docs/images/popup-en.png" width="315" alt="XPlus 4-Tab Workbench Popup settings panel in English" />
        <br />
        <sub><strong>4-Tab Workbench Popup</strong> — every module toggleable with instant EN / 中 switching</sub>
      </td>
    </tr>
  </table>
</div>

**Screenshot Callouts (`1–9`)**

- **Header Meta Row**
  - **1. Author Followers Badge** — Inline follower count (`471`) right after `@handle`, plus new-account highlights (`< 180d`)
  - **2. Exact Timestamp** — Clean local post time (`12-04 17:01`) with optional native relative-time replacement
  - **3. High-Save & Breakout Signals** — Language-neutral pills for high-save ratio (`88%`) and breakout reach (`19x`)
- **Action Bar Metrics & Tools**
  - **4. Quote Split & Repost Delta** — Quote count `(59)` beside Repost plus live growth delta (`+36`)
  - **5. Like Delta** — Live local like growth indicator (`+105`)
  - **6. Restored Views, ER% & Delta** — Views (`1.3M`), Engagement Rate (`0.5%`), and views growth (`+38.1K`)
  - **7. Bookmark Count & Delta** — Inline bookmark count (`216`) with live delta (`+3`) and instant `+1 / -1`
  - **8. One-Click Copy Markdown** — Copies full untruncated text, metrics snapshot, quote, and original media links
- **Local Growth Popover**
  - **9. Traffic Trend Popover** — Hover or click any `+N` badge for 4-metric KPI cards, an SVG growth curve, and snapshot history

---

## Why XPlus?

Tired of juggling 4–5 extensions just to see views, download videos, copy long posts, and hide ads? **XPlus** replaces them all in one tiny, open-source toolkit — surfacing the **hidden data** X already sends to your browser (views, bookmarks, author followers, full text, lossless media) and computing **extended insights** (ER%, high-save ratios, breakout multipliers, and local growth curves) right where you read:

- **Zero Extra X API Calls** — Never calls X endpoints, never reads cookies or CSRF tokens, and never polls in the background. Everything is passively extracted from X's own GraphQL responses (`x.com` & `api.x.com`) and in-memory React/Redux/Relay state.
- **Minimal Permissions & 100% Auditable** — Requests only `storage` in `manifest.json` (no `host_permissions`, no `tabs`, no `cookies`), written in clean, zero-dependency, zero-build JavaScript with zero `.innerHTML`.
- **Dual-Frontend Native Experience (Classic RNW + Next `x-web`)** — Dynamically adapts per card across both Classic timelines and X's new Tailwind XDS / Relay frontend (profiles, detail pages, replies) with seamless SPA hot-switching, 3-theme adaptation, and EN / 中 switching.
- **Modular Micro-Kernel Foundation** — Cleanly separates entity store (`tweets` + `users`), event bus, DOM anchor resolver, and pluggable modules (`window.XPlus.registerModule`).

---

## What's Included (v0.6.0)

Features are organized 1-to-1 with the **4-Tab Workbench Popup**:

### 1. Metrics & Signals (`Metrics` Tab)

| Feature | Default | Highlights |
| :--- | :---: | :--- |
| **Restore View Counts** | ON | Restores timeline views in 4-column equal alignment (`equal` / `left` / `right`) and enhances `/status/:id` detail pages with exact tooltips; clicking opens `/analytics`. |
| **Show Bookmark Counts** | ON | Displays bookmark count beside the native Bookmark button with instant optimistic `+1 / -1`; automatically avoids duplicating native counts on detail pages and hides `0` by default. |
| **Engagement Rate (ER%)** | Hover | Calculated as `(likes + replies + retweets + quotes + bookmarks) / views × 100%`; always visible on Views hover tooltips, with an optional inline toggle. |
| **High-Save & Breakout Signals** | ON | Crisp, language-neutral SVG pills beside the timestamp highlighting high-save posts (`Bookmark/Like ≥ 30%`) and breakout reach (`Views/Followers ≥ 5x`). |
| **Quote vs Repost Breakdown** | ON | Shows a compact `(N)` quote counter beside Repost on both timelines and detail pages, with a full pure-repost vs quote split on hover. |

### 2. Author Info, Workflow & Declutter (`Enhance` Tab)

| Feature | Default | Highlights |
| :--- | :---: | :--- |
| **Author Followers & New Accounts** | OFF | Inline follower badge right after `@handle` (including pre-2013 legacy short User IDs), with amber highlight for accounts `< 180 days` old. |
| **Exact Post Timestamp** | OFF | Compact local time (`MM-DD HH:mm`), with an optional toggle to replace X's relative time and avoid duplicate timestamps. |
| **Client Source & Content Flags** | ON | Surfaces publishing client (when returned by X), edit count (`✎N`), and sensitive-content warnings. |
| **One-Click Copy Markdown** | ON | Copies untruncated long-form text (no need to click `Show more`), metrics snapshot, quoted post, and lossless `?name=orig` / HD MP4 links. |
| **Lossless Media Download** | ON | Zero-permission one-click save for original-resolution images & highest-bitrate `.mp4` videos (with automatic new-tab fallback on CORS limits). |
| **Soft-Collapse Promoted Ads** | OFF | Folds Ad cards into a subtle bar (click anytime to expand, virtual-scroll safe, never touches organic video posts). |
| **Hide Grok Buttons** | OFF | Hides Grok icons in both post headers and action bars for a cleaner layout. |

### 3. Local Growth Monitor & Export (`Data` Tab)

| Feature | Default | Highlights |
| :--- | :---: | :--- |
| **Local Growth Monitor** | ON | Locally snapshots Views, Likes, Bookmarks & Reposts (`24h`–`28d` retention, 20k stale-first cap), displays compact emerald `+N` deltas on timelines & detail pages, and opens a custom SVG trend popover on hover/click. |
| **Session CSV / JSON Export** | ON | Export all captured posts in the current session to Excel-ready UTF-8 BOM CSV (with formula-injection defense) or structured JSON. |
| **Diagnostic Report** | ON | One-click Markdown report covering visible field coverage & recent logs for easy troubleshooting. |

### 4. Workbench Popup & Updates (`About` Tab)

- **368px 4-Tab Control Panel** with keyboard navigation, instant `EN / 中` switching, and persistent quick-link footer.
- **Zero-Permission Update Check**: Checks public GitHub release metadata in the Popup (24h local cache + manual **Check Now**), keeping `manifest.json` strictly `storage`-only.
- **Diagnostic-Assisted Feedback**: One-click **Copy Diagnostic Report & Open Issue** straight to [GitHub Issues](https://github.com/016/x-plus/issues).

---

## Installation

Works on **Chrome, Edge, Brave, and Arc** (Manifest V3 — zero build tools required). Choose whichever method fits you best:

### Option 1: Download Release Zip (Recommended — No Git Required)

1. Go to **[GitHub Releases](https://github.com/016/x-plus/releases)** and download the latest `x-plus-vX.Y.Z.zip`.
2. **Unzip** the archive into a permanent folder on your computer (Chrome cannot load a `.zip` file directly — make sure `manifest.json` is inside the extracted folder).
3. Open `chrome://extensions/` and turn on **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the unzipped folder.
5. Open or refresh `https://x.com/`, then click the **XPlus** icon in your toolbar to customize your setup.

> **Updating**: Download and unzip the newer release into the same folder (replacing old files), then click the **Reload** icon on XPlus in `chrome://extensions/`. All settings and local growth snapshots stay intact.

### Option 2: Chrome Web Store (Coming Soon)

<!-- Replace CHROME_WEB_STORE_ID with your live Chrome Web Store listing URL once approved -->
> **Coming Soon** — One-click install & automatic updates once Chrome Web Store review completes:  
> **[Install XPlus on Chrome Web Store (Link Pending Review)](https://chromewebstore.google.com/detail/xplus/CHROME_WEB_STORE_ID)**

### Option 3: Install from Source (Developers)

```bash
git clone https://github.com/016/x-plus.git
```

Open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**, and select the cloned `x-plus` folder. Refresh `https://x.com/` to start using XPlus.

---

## Privacy & Permissions Transparency

| Area | Behavior |
| :--- | :--- |
| **Manifest Permissions** | `["storage"]` only — no `host_permissions`, `tabs`, `cookies`, or `downloads`. |
| **While browsing `x.com`** | **0 extra network requests** — passively reads responses X already fetches for your tab. |
| **Local Growth Snapshots** | Stored strictly on your device inside `x.com` IndexedDB; clear anytime in the `Data` tab. |
| **Popup Version Check** | When you open the Popup (at most once every 24h, or when clicking **Check Now**), it fetches public version info from GitHub with zero user identifiers or telemetry. |

---

## Developer Console & Verification

Open DevTools Console on any `x.com` page to inspect live state:

```js
// Inspect visible posts and extracted hidden fields
window.XPlus.inspectPage();

// Check live kernel status & registered modules
window.XPlus.getStatus();

// Preview the Traffic Growth SVG popover instantly on the first visible post
window.XPlus.traffic.seedDemo();
```

Run the zero-dependency unit test suite (Node.js 18+) and build a clean store archive:

```bash
node --test tests/*.test.mjs
./scripts/pack.sh   # -> dist/x-plus-v0.6.0.zip
```

---

## Documentation & Community

- **Docs**: [Architecture & Module Guide](docs/ARCHITECTURE.md) · [Product Roadmap (v0.1 → v0.9)](docs/ROADMAP.md)
- **Feedback & Bugs**: [GitHub Issues](https://github.com/016/x-plus/issues)
- **Official Links**: [GitHub](https://github.com/016/x-plus) · [Website (dpit.lib00.com)](https://dpit.lib00.com) · [X (@DPIT_HQ)](https://x.com/DPIT_HQ)

MIT © 2026 [DP_IT](https://dpit.lib00.com) · [@DPIT_HQ](https://x.com/DPIT_HQ)
