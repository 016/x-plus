# XPlus Architecture & Module Guide

> **English** | [简体中文](ARCHITECTURE.zh-CN.md) · [Back to README](../README.md) · [Roadmap](ROADMAP.md)

`x-plus` is designed as a lightweight, zero-dependency Chrome Manifest V3 foundation ("micro-kernel + pluggable modules") for passively surfacing and augmenting data already delivered to X web pages.

---

## 1. Dual-World MV3 Pipeline

Chrome MV3 runs content scripts in isolated V8 worlds by default. XPlus cleanly separates storage/extension APIs from page memory and network interception across two thin layers loaded at `document_start`:

```text
Popup (chrome.storage.sync + chrome.tabs.sendMessage)
  │
  ▼
ISOLATED World: src/content/bridge.js
  ├─ Config Sync (one-way): writes JSON to <html data-xplus-cfg="..."> + dispatches Event('xplus:config-sync')
  └─ Bidirectional RPC: structured window.postMessage envelope (xplus-rpc-v1) <-> MAIN world
  │
  ▼
MAIN World: src/content/core/* + src/content/modules/*
  ├─ sniffer.js   : Passive XHR / fetch hook (x.com + api.x.com) + Redux live subscription + Relay store.notify hook
  ├─ extractor.js : Dual-schema normalizer (Classic GraphQL/Redux + Next x-web Relay __ref/__refs & api.x.com JSON)
  ├─ store.js     : Bounded LRU Maps (3000 tweets, 1500 users) to prevent memory leaks
  ├─ events.js    : Error-isolated pub/sub bus ('tweet:ingested', 'user:ingested', 'config:changed', 'render:after')
  ├─ dom.js       : Shared utilities, embedded-card isolation, 3-theme color sampler, Trusted-Types-safe SVG helpers
  ├─ adapters.js  : Per-card Dual Frontend Adapter (ClassicAdapter for RNW + NextXDSAdapter for x-web Tailwind XDS)
  └─ kernel.js    : Module registry, dynamic dual-engine renderer, SPA route watcher, window.XPlus diagnostic API
```

### Dual-Frontend Adaptive Architecture (v0.6.0+)
X rolls out its next-generation `x-web` frontend (React + Relay + Tailwind XDS) route-by-route, so a single browser session can simultaneously host Classic RNW (`/home`) and Next-Web (`/<handle>`, `/<handle>/status/:id`). XPlus solves this with two decoupled layers:
1. **Dual Data Ingestion**: `sniffer.js` intercepts both `x.com/i/api/` and `api.x.com/graphql/`, subscribes to Classic Redux, and discovers `x-web`'s Relay Environment via a bounded React Fiber walk to hook `relayStore.notify` (150ms throttle) for instant SSR & infinite-scroll sync. `extractor.js` unpacks Relay `__ref`/`__refs` pointers in O(N) (`ingestRelaySource`) while also supporting raw `api.x.com` JSON in `ingestPayload`.
2. **Per-Card Dual Adapters (`adapters.js`)**: On every render pass, `queryAllArticles()` dispatches each card individually to `ClassicAdapter` (`article[data-testid="tweet"]`) or `NextXDSAdapter` (non-nested `article` with `.x-engagement-button` or promoted Ad marker), enabling zero-refresh SPA hot switching across mixed frontends.

### Why Zero `innerHTML`?
All injected DOM elements and SVGs are constructed strictly via `document.createElement`, `document.createElementNS`, and `textContent`, ensuring full immunity to XSS and Trusted Types enforcement.

---

## 2. Normalized Entity Schema (Pre-collected for v0.1–v0.3)

Even in v0.1, `extractor.js` normalizes all high-value zero-API fields so upcoming modules can be plugged in without modifying core extraction logic:

### Tweet Record (`store.tweets`)
| Field | Type | Used By |
| :--- | :--- | :--- |
| `id` | `string` | Primary key (Snowflake ID) |
| `views`, `bookmarks`, `bookmarked` | `number / boolean` | v0.1 Views & Bookmarks |
| `likes`, `replies`, `retweets`, `quotes` | `number` | v0.1 ER%, v0.2 Signal Indicators & Quote Split |
| `source`, `sourceRaw` | `string` | v0.1 Client Source |
| `editCount`, `editTweetIds`, `possiblySensitive` | `number / string[] / boolean` | v0.1 Post Flags |
| `createdAt`, `createdAtMs`, `lang` | `string / number` | v0.2 Velocity / v0.3 Exact Timestamp |
| `fullText`, `noteFullText` | `string` | v0.2 One-Click Markdown Copy / Auto-Expand |
| `media` | `Array<{ type, origUrl, width, height, durationMs, bestMp4 }>` | v0.2 Markdown / v0.3 Lossless Media Download |
| `authorId` | `string` | Links to `store.users` (v0.2 Breakout Ratio / v0.3 Author Badges) |
| `conversationId`, `inReplyToStatusId` | `string` | v0.2 Self-reply thread grouping |
| `isRetweet`, `retweetedTweetId`, `quotedTweetId` | `boolean / string` | Relation tracking without metric cross-contamination |
| `isPromoted` | `boolean` | v0.3 Ad Dim/Collapse |
| `firstSeenAt`, `lastUpdatedAt` | `number` | v0.2 Client-Side Traffic Monitor |

### User Record (`store.users`)
`id`, `screenName`, `name`, `followers`, `following`, `statusesCount`, `createdAt`, `createdAtMs`, `isBlueVerified`, `verifiedType`, `lastUpdatedAt`.

---

## 3. Writing a New Module

Every display or interaction module registers via `window.XPlus.registerModule(mod)`:

```js
window.XPlus.registerModule({
  id: 'viral-ratio',
  order: 40, // Render priority (built-ins use 10, 20, 30)

  render(ctx) {
    const { article, rec, author, slots, baseColor } = ctx;
    if (!rec?.views || !author?.followers || author.followers <= 0) return;

    const ratio = rec.views / author.followers;
    // Tag injected elements with data-xplus="<key>" for clean lifecycle management
    let badge = article.querySelector('[data-xplus="viral-ratio"]');
    if (ratio < 5) {
      if (badge) badge.remove();
      return;
    }
    if (!badge && slots.userNameRow) {
      badge = document.createElement('span');
      badge.setAttribute('data-xplus', 'viral-ratio');
      badge.style.marginLeft = '6px';
      badge.style.fontSize = '12px';
      badge.style.color = baseColor;
      slots.userNameRow.appendChild(badge);
    }
    if (badge) badge.textContent = `${ratio.toFixed(1)}x`;
  },

  cleanup(root) {
    root.querySelectorAll('[data-xplus="viral-ratio"]').forEach((el) => el.remove());
  }
});
```

### Subscribing to Passive Data Ingestion (for v0.2 Traffic Monitor)

```js
window.XPlus.on('tweet:ingested', ({ tweet, prev, isNew, source }) => {
  // Persist debounced { t, v, l, b } snapshots into IndexedDB
});
```

---

[GitHub](https://github.com/016/x-plus) · [Website (dpit.lib00.com)](https://dpit.lib00.com) · [X (@DPIT_HQ)](https://x.com/DPIT_HQ)
