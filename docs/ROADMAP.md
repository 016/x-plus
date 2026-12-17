# XPlus Product Roadmap

> **English** | [简体中文](ROADMAP.zh-CN.md) · [Back to README](../README.md) · [Architecture](ARCHITECTURE.md)

XPlus follows a **zero-extra-API, modular foundation** philosophy: keep the core tiny, fast, and auditable while shipping optional modules that help users understand posts faster and act with less friction.

---

## v0.1.0 — Foundation & Core Metrics (Current)

- **Micro-Kernel Foundation**
  - Zero-build multi-file MV3 dual-world architecture (`ISOLATED` bridge + `MAIN` micro-kernel)
  - Full zero-API entity extractor (GraphQL + Redux + React Fiber) with bounded LRU store
  - Event bus (`tweet:ingested`, `user:ingested`, `config:changed`) & module registry (`registerModule`)
  - Zero-extra-permission bidirectional Popup ↔ Page status RPC
- **Built-in Modules**
  - Timeline Views restoration (`equal` / `left` / `right` alignment + hover exact count & ER%)
  - In-place Bookmark count with optimistic `+1 / -1` and hide-zero toggle
  - Optional inline ER% badge
  - Client Source (`Web`, `iPhone`, `Studio`, etc.) + Edit count (`✎N`) + Sensitive flag (`⚠`)
- **Popup & Localization**
  - Lights-Out UI with master switch, live tab capture status, and EN / 中文 switching

---

## v0.2.0 — Insights & Creator Workflow

1. **Client-Side Local Traffic Delta Monitor (Passive, IndexedDB)**
   - Subscribes to `tweet:ingested` and writes compact `{ t, v, l, b }` snapshots (~35 bytes/sample) with per-post debouncing (e.g. min 10-minute interval) and daily/48h TTL cleanup (~0.3–1.5 MB typical footprint).
   - When revisiting or refreshing a post, displays an inline delta badge (e.g., `+1.2K / 2h`) and a hover popover showing views/likes/bookmarks growth over time.
2. **High-Signal Indicators**
   - **Bookmark-to-Like Ratio**: Highlights high-utility posts readers quietly bookmark.
   - **Breakout Multiplier (`Views / Followers`)**: Surfaces small-account posts breaking out algorithmically.
   - **Quote vs Pure Retweet Breakdown**: Distinguishes debate/commentary-heavy posts from plain reposts.
3. **One-Click Clean Markdown Copy (Without Expanding)**
   - Copies full untruncated `note_tweet` text (even while collapsed), author metadata, exact timestamp, live metrics snapshot, and lossless `?name=orig` image URLs directly to clipboard for AI workflows or note-taking.
   - Optional setting to auto-expand long posts on scroll (distinct from X's native manual `Show more`).

---

## v0.3.0 — Author Context, Media & Feed Declutter

1. **Author Profile Micro-Badges & Exact Timestamps**
   - Optional follower tier badge and account creation year beside author names to quickly spot newly created spam/bot accounts.
   - Optional exact timestamp display (`YYYY-MM-DD HH:mm`).
2. **Lossless Media & Timeline Export**
   - One-click original-resolution image & highest-bitrate `.mp4` download directly from cached `media` payloads.
   - Export currently captured timeline or search results to CSV / JSON for topic research.
3. **Feed Declutter**
   - Optional dimming/collapsing of `Ad` promoted cards (`isPromoted`).
   - Optional toggle to hide rarely used action-bar items (such as the Grok icon) to reclaim horizontal space.

---

[GitHub](https://github.com/016/x-plus) · [Website (dpit.lib00.com)](https://dpit.lib00.com) · [X (@DPIT_HQ)](https://x.com/DPIT_HQ)
