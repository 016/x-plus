# XPlus Product Roadmap

> **English** | [简体中文](ROADMAP.zh-CN.md) · [Back to README](../README.md) · [Architecture](ARCHITECTURE.md)

XPlus follows a **zero-extra-API, modular foundation** philosophy: keep the core tiny, fast, and auditable while shipping optional modules that help users understand posts faster and act with less friction.

---

## v0.1.0 — Foundation & Core Metrics (Shipped)

- **Micro-Kernel Foundation**: MV3 dual-world architecture, passive GraphQL/Redux/Fiber extractor, bounded LRU store, event bus, module registry (`registerModule`), ring-buffer diagnostic logger, and zero-permission bidirectional Popup RPC.
- **Built-in Modules**: Timeline Views restoration, in-place Bookmarks with optimistic `+1 / -1`, optional inline ER%, Client Source, and Edit/Sensitive flags.

---

## v0.2.0 — Signals & Creator Workflow (Shipped)

- [x] **High-Signal Indicators**: Bookmark-to-Like ratio (`≥ 30%`) and Breakout reach multiplier (`Views / Followers ≥ 5x`) with small-sample noise guards.
- [x] **Quote vs Pure Retweet Split**: Compact, language-neutral inline quote tag (`(N)`) and hover total/repost/quote breakdown on native repost buttons.
- [x] **One-Click Clean Markdown Copy (Without Expanding)**: Copies full untruncated `note_tweet` text, metrics snapshot, quoted tweet context, and lossless `?name=orig` / HD MP4 links.
- [x] **Subtitle-Style Exact Timestamp**: Compact `MM-DD HH:mm` / `YYYY-MM-DD HH:mm` display with optional native relative-time replacement.

---

## v0.3.0 — Author Context, Media/Data Export & Feed Declutter (Shipped)

- [x] **Author Profile Micro-Badges**: Optional inline follower-tier badge and `< 180d` new-account highlight (`New '26`) placed directly after `@handle`.
- [x] **Zero-Permission Lossless Media Download**: One-click download button on media posts for original-resolution photos (`?name=orig`) and highest-bitrate `.mp4` videos (CORS blob download with automatic lossless new-tab fallback).
- [x] **Captured Timeline Export (CSV / JSON)**: One-click export of all session-captured posts in Popup to Excel-ready UTF-8 BOM CSV (with formula-injection defense & millisecond filenames) or structured JSON.
- [x] **Feed Declutter**: Optional soft-collapse for Promoted Ad cards (virtual-scroll safe, click to expand) and one-click toggle to hide the action-bar Grok button.

---

## v0.4.0 — Client-Side Local Traffic Delta Monitor (Shipped)

- [x] **Passive IndexedDB Snapshot Store (`xplus_traffic_v1`)**: Subscribes to `tweet:ingested` and persists compact 5-tuple `[t, views, likes, bookmarks, reposts]` snapshots with smart debounce, 96-point thinning, 6 retention tiers (`24h / 48h / 72h / 7d / 14d / 28d`), and 3-tier stale-first eviction protecting active posts under the 20,000-record cap.
- [x] **Action-Bar `+N` Micro-Deltas & SVG Trend Popover**: Displays compact `+N` growth indicators beside Repost, Like, Views & Bookmark counters (isolated against accidental clicks) and opens a 3-theme floating popover with 4-metric KPI cards, pure SVG Views sparkline, and snapshot history table.
- [x] **Popup Cache Controls**: Live local snapshot stats (tracked posts, sample count & estimated size) plus one-click Clear Cache button.

---

## v0.4.1 — Focal Detail Page Full Mounting & Legacy User ID Support (Shipped)

- [x] **Full Focal `/status/:id` Module Support**: Mounts `+ΔViews`, `ER%`, High-Save / Breakout signals, and Edit/Sensitive flags cleanly in the focal metadata strip, enables quote split `(N)` and 4-metric traffic deltas on focal action bars, deduplicates native bookmark counts, moves Markdown Copy & Media Download after Share, adapts 2-line focal `@handle` author badges, and hides focal-header Grok icons.
- [x] **Extractor, Live Redux, Legacy IDs & SPA Route Hardening**: Reverse-stack DFS ensures `TweetDetail` `entries[0]` parses before replies, skips React `$$typeof` / `children` / `pendingProps` nodes, raises network traversal budget to 150k, supports pre-2013 short User IDs (1–9 digits) with `usersByHandle` secondary index, adds ref-diffed `reduxStore.subscribe()` + `history.pushState`/`popstate` route watchers, hardens focal quoted-tweet isolation, and adds virtual-scroll `data-xplus-tid` anti-stale guards.

---

## v0.5.0 — 4-Tab Workbench Popup, Zero-Permission Update Check & Feedback Hub (Shipped)

- [x] **368px 4-Tab Segmented Popup**: Reorganized all 18 settings and tools into `Metrics`, `Display`, `Data`, and `About` tabs with keyboard/ARIA navigation so every panel fits comfortably with minimal scrolling.
- [x] **Zero-Permission Version Check**: Checks GitHub Releases API (with automatic fallback to `main/manifest.json`) using a 24h local cache plus manual "Check Now" refresh — strictly maintaining `permissions: ["storage"]` only — and highlights available updates on both the header badge and `About` tab.
- [x] **Community & Diagnostic-Assisted Issue Hub**: 2×2 link cards in `About` + persistent 4-icon footer for GitHub Issues (`016/x-plus/issues`), X (`@DPIT_HQ`), Website (`dpit.lib00.com`), and GitHub Repo, plus one-click "Copy Diagnostic Report & Open Issue".

---

## v0.5.1 — In-Page Native Post Analytics SPA Modal Fix (Current)

- [x] **In-Page Post Analytics Modal Routing**: Clicking the restored timeline Views button (`[data-xplus-views]`) now navigates via X's internal React Router `history.push` (with `popstate` fallback and graceful native fallback) instead of triggering a full page reload, opening X's native Post Analytics / Views overlay directly over the timeline while preserving scroll position, modifier-click new-tab behavior, virtual-scroll recycling safety, and existing `+N` traffic trend popovers.

---

## v0.9.0 — Rich Formatted Hover Popovers & Visual Polish (Planned)

- [ ] **Formatted Hover Experience**: Replace raw browser `title` tooltips with custom formatted hover popovers — evaluate unified full-post summary card popover (all metrics, ratios, trends & metadata in one view) vs tailored per-item micro-popovers.

---

[GitHub](https://github.com/016/x-plus) · [Website (dpit.lib00.com)](https://dpit.lib00.com) · [X (@DPIT_HQ)](https://x.com/DPIT_HQ)
