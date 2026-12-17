# XPlus (`x-plus`)

**Open Enhancement Hub for X** — Zero-request Chrome extension foundation that restores hidden timeline metrics (views, bookmarks, ER%) and surfaces rich post metadata natively on X.

**X 开源数据增强底座** —— 零额外网络请求、零账号风控隐患的轻量级 Chrome 扩展，原位恢复 X 时间线隐藏的曝光量、书签收藏数与帖子元信息，并提供模块化底座支持自由定制与扩展。

> **English** | [简体中文](README.zh-CN.md)
>
> 中文完整文档：[简体中文 README](README.zh-CN.md) · [架构与模块指南](docs/ARCHITECTURE.zh-CN.md) · [产品路线图](docs/ROADMAP.zh-CN.md)
>
> [GitHub](https://github.com/016/x-plus) · [Website / 官网 (dpit.lib00.com)](https://dpit.lib00.com) · [X (@DPIT_HQ)](https://x.com/DPIT_HQ)

---

## Why XPlus?

- **Zero Extra API Calls & Zero Account Risk**
  XPlus never sends background requests, never reads cookies or CSRF tokens, and never polls private endpoints. It passively extracts fields already delivered in X's own GraphQL responses and in-memory React/Redux state.
- **Minimal Permissions**
  Only requests `storage` in `manifest.json` — no `host_permissions`, no `tabs`, no `cookies`, and zero analytics or telemetry.
- **Zero Build & Fully Auditable**
  Written in pure, human-readable native JavaScript with zero runtime dependencies. Clone the repo and load it unpacked straight into Chrome.
- **Modular Foundation**
  Clean separation between the normalized entity store (`tweets` + `users`), event bus (`tweet:ingested`), DOM anchor resolver, and pluggable modules (`window.XPlus.registerModule`).
- **Native X Feel**
  Adapts automatically to Lights Out, Dim, and Light themes, restores 4-column equal alignment, uses zero `innerHTML` (Trusted Types safe), and includes instant English / Chinese UI switching.

---

## Features in v0.5.0

| Module | Default | Description |
| :--- | :---: | :--- |
| **Timeline & Detail View Counts / ER%** | ON | Restores the Views icon & count on timelines (`equal` / `left` / `right`) and enhances focal `/status/:id` metadata strips with exact tooltips & inline ER%. |
| **Bookmark Counts** | ON | Injects bookmark count beside X's native bookmark button with instant optimistic `+1 / -1` updates on click; avoids duplicating native counts on focal detail pages and hides `0` by default. |
| **Engagement Rate (ER%)** | Hover | Calculated as `(likes + replies + retweets + quotes + bookmarks) / views × 100%`; always visible on hover tooltips (timeline & focal detail), with an optional inline display toggle. |
| **Local Traffic Delta Monitor** | ON | Passively snapshots Views, Likes, Bookmarks & Reposts into local IndexedDB (`24h`–`28d` TTL + 3-tier stale-first cap), displays compact `+N` deltas on both timelines and focal detail pages, and opens a custom SVG trend popover on hover/click. |
| **High-Save & Breakout Signals** | ON | Displays crisp icon-only header badges beside the timestamp for high-save (`BM/Like ≥ 30%`) and breakout (`Views/Followers ≥ 5x`) posts. |
| **Quote vs Repost Split** | ON | Displays a compact, language-neutral quote tag (`(N)`) beside reposts and a full total/repost/quote breakdown on hover. |
| **One-Click Copy Markdown** | ON | Copies untruncated `note_tweet` full text (without clicking `Show more`), metrics snapshot, quoted tweet, and lossless `?name=orig` / HD MP4 links. |
| **Lossless Media Download** | ON | Zero-permission one-click download for original-resolution images & highest-bitrate `.mp4` videos (with automatic lossless new-tab fallback on CORS limits). |
| **Author Followers & New-Account Tag** | OFF | Optional inline badge after `@handle` showing follower tier and highlighting accounts `< 180 days` old. |
| **Exact Timestamp / Source / Flags** | Mixed | Subtitle-style exact timestamp (with optional native relative time replacement), client source, edit count (`✎N`), and `possibly_sensitive` flags. |
| **Feed Declutter** | OFF | Optional soft-collapse for Promoted Ad cards (click to expand, virtual-scroll safe) and one-click toggle to hide the action-bar Grok button. |
| **Timeline CSV / JSON Export & Diagnostics** | ON | Export all captured posts in the current session to Excel-ready UTF-8 BOM CSV or JSON, plus one-click Markdown diagnostic report copy. |
| **4-Tab Workbench Popup & Update Check** | ON | Organized 368px 4-Tab control panel (`Metrics` · `Display` · `Data` · `About`) with zero-permission 24h GitHub update checks, one-click diagnostic-assisted Issue reporting, and quick links. |

---

## Local Installation (Chrome / Edge / Brave / Arc)

No build step required:

1. Clone this repository:
   ```bash
   git clone https://github.com/016/x-plus.git
   ```
2. Open `chrome://extensions/` and enable **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select the `x-plus` repository root folder.
4. Open or refresh `https://x.com/` and click the **XPlus** icon in your toolbar to customize settings.

---

## Developer Console & Verification

Open DevTools Console on any `x.com` page and run:

```js
// Print a summary table of all visible tweets and extracted hidden fields
window.XPlus.inspectPage();

// Inspect live kernel status and registered modules
window.XPlus.getStatus();
```

Run the zero-dependency unit test suite (Node.js 18+):

```bash
node --test tests/*.test.mjs
```

Build a clean Chrome Web Store release archive (`dist/x-plus-v0.5.0.zip`):

```bash
./scripts/pack.sh
```

---

## Documentation

- [Architecture & Module Development Guide](docs/ARCHITECTURE.md)
- [Product Roadmap (v0.1 → v0.9)](docs/ROADMAP.md)

---

## Links & License

- Repository: [github.com/016/x-plus](https://github.com/016/x-plus)
- Website: [dpit.lib00.com](https://dpit.lib00.com)
- X / Twitter: [@DPIT_HQ](https://x.com/DPIT_HQ)

MIT © 2026 [DP_IT](https://dpit.lib00.com) · [@DPIT_HQ](https://x.com/DPIT_HQ)
