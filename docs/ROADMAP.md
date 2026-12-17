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

## v0.3.0 — Author Context, Media/Data Export & Feed Declutter (Current)

- [x] **Author Profile Micro-Badges**: Optional follower-tier badge and `< 180d` new-account highlight (`New '26`) beside post timestamps to spot newly created spam/bot accounts quickly.
- [x] **Zero-Permission Lossless Media Download**: One-click download button on media posts for original-resolution photos (`?name=orig`) and highest-bitrate `.mp4` videos (CORS blob download with automatic lossless new-tab fallback).
- [x] **Captured Timeline Export (CSV / JSON)**: One-click export of all session-captured posts in Popup to Excel-ready UTF-8 BOM CSV (with formula-injection defense) or structured JSON.
- [x] **Feed Declutter**: Optional soft-collapse for Promoted Ad cards (virtual-scroll safe, click to expand) and one-click toggle to hide the action-bar Grok button.

---

## v0.4.0 — Client-Side Local Traffic Delta Monitor (Next Standalone Phase)

- [ ] **Passive IndexedDB Snapshot Store**: Subscribe to `tweet:ingested` and persist compact `{ t, v, l, b }` snapshots (~35 bytes/sample) with per-post debouncing (e.g. 10-minute min interval) and daily/48h TTL cleanup (~0.3–1.5 MB typical footprint).
- [ ] **Growth Delta Badges & Trend Popover**: Display inline growth deltas (e.g. `+1.2K / 2h`) when revisiting posts plus a hover trend popover showing views/likes/bookmarks growth over time.
- [ ] **Popup Cache Controls**: Show local snapshot count / estimated footprint and a one-click clear button in Popup.

---

## v0.9.0 — Rich Formatted Hover Popovers & Visual Polish (Planned)

- [ ] **Formatted Hover Experience**: Replace raw browser `title` tooltips with custom formatted hover popovers — evaluate unified full-post summary card popover (all metrics, ratios, trends & metadata in one view) vs tailored per-item micro-popovers.

---

[GitHub](https://github.com/016/x-plus) · [Website (dpit.lib00.com)](https://dpit.lib00.com) · [X (@DPIT_HQ)](https://x.com/DPIT_HQ)
