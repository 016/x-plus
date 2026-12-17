# XPlus Product Roadmap

> **English** | [简体中文](ROADMAP.zh-CN.md) · [Back to README](../README.md) · [Architecture](ARCHITECTURE.md)

XPlus follows a **zero-extra-API, modular foundation** philosophy: keep the core tiny, fast, and auditable while shipping optional modules that help users understand posts faster and act with less friction.

---

## v0.1.0 — Foundation & Core Metrics (Shipped)

- **Micro-Kernel Foundation**: MV3 dual-world architecture, passive GraphQL/Redux/Fiber extractor, bounded LRU store, event bus, module registry (`registerModule`), ring-buffer diagnostic logger, and zero-permission bidirectional Popup RPC.
- **Built-in Modules**: Timeline Views restoration, in-place Bookmarks with optimistic `+1 / -1`, optional inline ER%, Client Source, and Edit/Sensitive flags.

---

## v0.2.0 — Signals & Creator Workflow (Current — v0.2a Shipped)

- [x] **High-Signal Indicators**: Bookmark-to-Like ratio (`≥ 30%`) and Breakout reach multiplier (`Views / Followers ≥ 5x`) with small-sample noise guards.
- [x] **Quote vs Pure Retweet Split**: Compact, language-neutral inline quote tag (`(N)`) and hover total/repost/quote breakdown on native repost buttons.
- [x] **One-Click Clean Markdown Copy (Without Expanding)**: Copies full untruncated `note_tweet` text, metrics snapshot, quoted tweet context, and lossless `?name=orig` / HD MP4 links.
- [x] **Optional Exact Timestamp**: Compact `MM-DD HH:mm` / `YYYY-MM-DD HH:mm` display beside relative time.

### Next Up — v0.2b: Client-Side Local Traffic Delta Monitor (Passive, IndexedDB)

- [ ] Subscribe to `tweet:ingested` and persist compact `{ t, v, l, b }` snapshots (~35 bytes/sample) with per-post debouncing (e.g. 10-minute min interval) and daily/48h TTL cleanup (~0.3–1.5 MB typical footprint).
- [ ] Display inline growth delta badges (e.g. `+1.2K / 2h`) when revisiting posts plus a hover popover showing views/likes/bookmarks trends over time.
- [ ] Show local snapshot cache stats and a one-click clear button in Popup.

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

## v0.9.0 — Rich Formatted Hover Popovers & Visual Polish (Planned)

- **Formatted Hover Experience**: Replace raw browser `title` tooltips with custom formatted hover popovers — evaluate unified full-post summary card popover (all metrics, ratios, trends & metadata in one view) vs tailored per-item micro-popovers.

---

[GitHub](https://github.com/016/x-plus) · [Website (dpit.lib00.com)](https://dpit.lib00.com) · [X (@DPIT_HQ)](https://x.com/DPIT_HQ)
