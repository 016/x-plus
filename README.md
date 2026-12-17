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

## Features in v0.1.0

| Module | Default | Description |
| :--- | :---: | :--- |
| **Timeline View Counts** | ON | Restores the Views icon & count in 4-column equal alignment (`equal` / `left` / `right`); clicking opens `/analytics`; hovering shows exact count + ER%. |
| **Bookmark Counts** | ON | Injects bookmark count beside X's native bookmark button with instant optimistic `+1 / -1` updates on click; hides `0` by default to match native counters. |
| **Engagement Rate (ER%)** | Hover | Calculated as `(likes + replies + retweets + quotes + bookmarks) / views × 100%`; always visible in the Views hover tooltip, with an optional inline display toggle. |
| **Client Source** | ON | Displays the posting client (`Web`, `iPhone`, `Studio`, etc.) beside the timestamp whenever provided by X. |
| **Edit & Sensitive Flags** | ON | Marks edited posts (`✎N`) and `possibly_sensitive` flags (`⚠ Sensitive`) for quick creator diagnostics. |
| **Live Popup Status** | ON | Toolbar popup featuring a master power toggle, EN/中文 switcher, and live cached post/author counts via zero-permission cross-world RPC. |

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

Build a clean Chrome Web Store release archive (`dist/x-plus-v0.1.0.zip`):

```bash
./scripts/pack.sh
```

---

## Documentation

- [Architecture & Module Development Guide](docs/ARCHITECTURE.md)
- [Product Roadmap (v0.1 → v0.3)](docs/ROADMAP.md)

---

## Links & License

- Repository: [github.com/016/x-plus](https://github.com/016/x-plus)
- Website: [dpit.lib00.com](https://dpit.lib00.com)
- X / Twitter: [@DPIT_HQ](https://x.com/DPIT_HQ)

MIT © 2026 [DP_IT](https://dpit.lib00.com) · [@DPIT_HQ](https://x.com/DPIT_HQ)
