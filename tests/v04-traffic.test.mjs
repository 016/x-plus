import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const constants = require('../src/shared/constants.js');
const i18n = require('../src/shared/i18n.js');
const dom = require('../src/content/core/dom.js');
const trafficDB = require('../src/content/core/traffic-db.js');
const {
  createTrafficMonitorModule,
  computeSparklineGeometry,
  formatKpiDelta,
  formatTableDelta
} = require('../src/content/modules/traffic-monitor.js');

test('buildSampleTuple builds 5-tuple [t, views, likes, bookmarks, reposts] and ignores stub tweets', () => {
  assert.equal(trafficDB.buildSampleTuple({ id: '1', likes: 5 }, 1000), null);

  const t = trafficDB.buildSampleTuple(
    { id: '1', views: 15177, likes: 140, bookmarks: 39, retweets: 14, quotes: 5 },
    1700000000000
  );
  assert.deepEqual(t, [1700000000000, 15177, 140, 39, 19]);
});

test('shouldAppendSample enforces debounce, fast spike capture, and flat heartbeat', () => {
  const base = [1000000, 1000, 10, 2, 1];

  // Always record baseline
  assert.equal(trafficDB.shouldAppendSample(null, base), true);

  // < 60s burst ignored even with big jump
  assert.equal(trafficDB.shouldAppendSample(base, [1000000 + 30000, 1500, 20, 5, 3]), false);

  // >= 60s with >= 50 views spike accepted immediately
  assert.equal(trafficDB.shouldAppendSample(base, [1000000 + 65000, 1055, 10, 2, 1]), true);

  // 5 min with small change (<50 views) still debounced
  assert.equal(trafficDB.shouldAppendSample(base, [1000000 + 5 * 60000, 1010, 11, 2, 1]), false);

  // 10 min with small repost/bookmark change accepted
  assert.equal(trafficDB.shouldAppendSample(base, [1000000 + 10 * 60000, 1000, 10, 2, 2]), true);

  // 10 min completely flat skipped, 30 min flat heartbeat accepted
  assert.equal(trafficDB.shouldAppendSample(base, [1000000 + 10 * 60000, 1000, 10, 2, 1]), false);
  assert.equal(trafficDB.shouldAppendSample(base, [1000000 + 30 * 60000, 1000, 10, 2, 1]), true);
});

test('thinSamples caps sample count while preserving baseline [0] and recent tail', () => {
  const samples = [];
  for (let i = 0; i < 160; i++) {
    samples.push([i * 600000, 1000 + i * 10, i, i, i]);
  }
  const thinned = trafficDB.thinSamples(samples, 96);
  assert.ok(thinned.length <= 96);
  assert.deepEqual(thinned[0], samples[0]);
  // Most recent 32 points preserved verbatim
  assert.deepEqual(thinned.slice(-32), samples.slice(-32));
});

test('selectEvictionIds purges TTL-expired first, then single-sample stale posts before active multi-sample posts', () => {
  const now = 1_000_000_000;
  const hour = 3600 * 1000;
  const records = [
    // Expired (> 48h old)
    { id: 'expired-1', updatedAt: now - 50 * hour, sampleCount: 5 },
    // Single-sample stale (12h old, seen once)
    { id: 'stale-single-1', updatedAt: now - 12 * hour, sampleCount: 1 },
    { id: 'stale-single-2', updatedAt: now - 10 * hour, sampleCount: 1 },
    // Multi-sample older (15h old, tracked multiple times)
    { id: 'multi-older', updatedAt: now - 15 * hour, sampleCount: 4 },
    // High-frequency active (updated 5 min ago)
    { id: 'hot-active-1', updatedAt: now - 5 * 60000, sampleCount: 12 },
    { id: 'hot-active-2', updatedAt: now - 2 * 60000, sampleCount: 9 }
  ];

  // Cap at 3 alive records -> must delete expired-1 (TTL) + stale-single-1 & stale-single-2 (single-sample stale)
  // while keeping multi-older, hot-active-1, and hot-active-2!
  const evicted = trafficDB.selectEvictionIds(records, {
    nowMs: now,
    ttlMs: 48 * hour,
    maxRecords: 3
  });

  assert.deepEqual(evicted.sort(), ['expired-1', 'stale-single-1', 'stale-single-2']);

  // Cap at 2 alive records -> next to go is multi-older, hot-active posts remain 100% protected
  const evictedTight = trafficDB.selectEvictionIds(records, {
    nowMs: now,
    ttlMs: 48 * hour,
    maxRecords: 2
  });
  assert.deepEqual(evictedTight.sort(), ['expired-1', 'multi-older', 'stale-single-1', 'stale-single-2']);
});

test('computeTrafficDelta prefers ~1h reference window and calculates 4-metric deltas accurately', () => {
  const now = 10_000_000_000;
  const min = 60 * 1000;
  const samples = [
    [now - 240 * min, 10000, 100, 20, 10], // 4h ago
    [now - 62 * min, 14000, 140, 35, 16],  // ~1h ago (preferred!)
    [now - 15 * min, 14800, 150, 38, 18]   // 15m ago
  ];
  const live = [now, 15200, 158, 42, 21];

  const delta = trafficDB.computeTrafficDelta(samples, live, now);
  assert.equal(delta.hasGrowth, true);
  assert.equal(delta.ref[0], samples[1][0]); // chose the 62m-ago snapshot
  assert.equal(delta.dv, 1200);
  assert.equal(delta.dl, 18);
  assert.equal(delta.db, 7);
  assert.equal(delta.dr, 5);
  assert.equal(delta.spanLabel, '1h');
  assert.ok(delta.viewsPerHour > 1100 && delta.viewsPerHour < 1250);
  assert.equal(delta.sampleCount, 4); // 3 stored + newer live point

  // Short-span (< 60s) must report hasGrowth = false
  const tooFresh = trafficDB.computeTrafficDelta([[now - 20000, 100, 1, 0, 0]], [now, 150, 2, 1, 1], now);
  assert.equal(tooFresh.hasGrowth, false);
});

test('computeSparklineGeometry handles rising, flat, and single-point series without NaN', () => {
  const rising = computeSparklineGeometry(
    [
      [1000, 100, 1, 0, 0],
      [2000, 250, 3, 1, 1],
      [3000, 500, 8, 4, 2]
    ],
    296,
    60,
    6
  );
  assert.equal(rising.points.length, 3);
  assert.equal(rising.minV, 100);
  assert.equal(rising.maxV, 500);
  assert.ok(rising.points[0].y > rising.points[2].y); // higher views = smaller SVG y
  assert.ok(rising.areaPath.startsWith('M '));
  assert.ok(!rising.linePoints.includes('NaN'));

  const flat = computeSparklineGeometry([[1000, 200, 1, 0, 0], [2000, 200, 1, 0, 0]], 296, 60, 6);
  assert.equal(flat.points[0].y, flat.points[1].y);
  assert.ok(!flat.linePoints.includes('NaN'));

  const single = computeSparklineGeometry([[1000, 200, 1, 0, 0]], 296, 60, 6);
  assert.equal(single.points.length, 1);
  assert.equal(single.areaPath, '');
});


test('computeTrafficDelta anchors overnight gaps without 2h fallback-to-first and stays steady during rapid refreshes', () => {
  const min = 60 * 1000;
  const t1156 = Date.parse('2026-12-20T11:56:00+08:00');
  const t1948 = Date.parse('2026-12-20T19:48:00+08:00');
  const t2058 = Date.parse('2026-12-20T20:58:00+08:00');
  const t2152 = Date.parse('2026-12-20T21:52:00+08:00');
  const t0319 = Date.parse('2026-12-21T03:19:00+08:00');
  const t0329 = Date.parse('2026-12-21T03:29:00+08:00');
  const t0338 = Date.parse('2026-12-21T03:38:00+08:00');
  const t0420 = Date.parse('2026-12-21T04:20:00+08:00');

  const baseHistory = [
    [t1156, 43, 0, 0, 0],
    [t1948, 1900, 14, 8, 0],
    [t2058, 1900, 14, 8, 0],
    [t2152, 2013, 15, 9, 0]
  ];

  // 03:19 overnight return (5h27m later) with dirty transient bookmark=0 -> anchors to 21:52, NOT 11:56!
  const at0319 = trafficDB.computeTrafficDelta(
    [...baseHistory, [t0319, 2299, 17, 0, 0]],
    null,
    t0319
  );
  assert.equal(at0319.ref[0], t2152);
  assert.equal(at0319.refIndex, 3);
  assert.equal(at0319.isAnchorFirst, false);
  assert.equal(at0319.dv, 286);
  assert.equal(at0319.dl, 2);
  assert.equal(at0319.db, 0); // trailing 9 -> 0 guarded, not -9
  assert.equal(at0319.totalDv, 2256);

  // 03:29 rapid refresh (10m later, bookmark recovers to 9) -> still anchored to 21:52, no fake +9!
  const at0329 = trafficDB.computeTrafficDelta(
    [...baseHistory, [t0319, 2299, 17, 0, 0], [t0329, 2303, 17, 9, 0]],
    null,
    t0329
  );
  assert.equal(at0329.ref[0], t2152);
  assert.equal(at0329.dv, 290);
  assert.equal(at0329.db, 0);
  assert.equal(at0329.series[4][3], 9); // historical 03:19 dirty 0 repaired non-destructively

  // 03:38 rapid refresh (19m after 03:19) -> still anchored to 21:52, recent rate ~51/h vs full ~144/h
  const at0338 = trafficDB.computeTrafficDelta(
    [...baseHistory, [t0319, 2299, 17, 0, 0], [t0329, 2303, 17, 9, 0], [t0338, 2306, 17, 9, 0]],
    null,
    t0338
  );
  assert.equal(at0338.ref[0], t2152);
  assert.equal(at0338.dv, 293);
  assert.equal(at0338.dl, 2);
  assert.equal(at0338.db, 0);
  assert.ok(at0338.viewsPerHour >= 48 && at0338.viewsPerHour <= 54);
  assert.ok(at0338.totalViewsPerHour >= 140 && at0338.totalViewsPerHour <= 150);

  // 04:20 (61m after 03:19) -> rolls naturally to 03:19 with default 60m window
  const fullSamples = [
    ...baseHistory,
    [t0319, 2299, 17, 0, 0],
    [t0329, 2303, 17, 9, 0],
    [t0338, 2306, 17, 9, 0],
    [t0420, 2330, 18, 9, 0]
  ];
  const at0420Default = trafficDB.computeTrafficDelta(fullSamples, null, t0420);
  assert.equal(at0420Default.ref[0], t0319);
  assert.equal(at0420Default.dv, 31);
  assert.equal(at0420Default.dl, 1);

  // With custom 90m window at 04:20, 03:19 is only 61m (<90m) -> stays anchored to 21:52
  const at0420Wide = trafficDB.computeTrafficDelta(fullSamples, null, t0420, { anchorGapMs: 90 * min });
  assert.equal(at0420Wide.ref[0], t2152);
  assert.equal(at0420Wide.dv, 317);

  // Brand-new post (all snapshots < 60m) -> falls back to samples[0]
  const fresh = trafficDB.computeTrafficDelta(
    [
      [t0338 - 20 * min, 40, 1, 0, 0],
      [t0338 - 10 * min, 110, 3, 1, 0],
      [t0338, 190, 5, 2, 0]
    ],
    null,
    t0338
  );
  assert.equal(fresh.refIndex, 0);
  assert.equal(fresh.isFallbackFirst, true);
  assert.equal(fresh.isAnchorFirst, true);
  assert.equal(fresh.dv, 150);
});

test('write-time reconciliation guards undefined fields, views dips, and >=2 -> 0 drops while preserving 1 -> 0', () => {
  const prev = [1000000, 2000, 15, 9, 1];
  const confirmMap = new Map();

  // Partial payload (missing likes/bookmarks/reposts) inherits prev instead of coercing to 0
  const partialObs = trafficDB.buildSampleObservation({ id: 't1', views: 2100 }, 1100000);
  assert.equal(partialObs.bookmarks, undefined);
  const reconciledPartial = trafficDB.reconcileSampleWithPrev(prev, partialObs, {
    zeroConfirmMap: confirmMap,
    tweetId: 't1'
  });
  assert.deepEqual(reconciledPartial, [1100000, 2100, 15, 9, 1]);

  // Views dip clamps to previous views
  const dipObs = trafficDB.buildSampleObservation({ id: 't1', views: 1950, likes: 15, bookmarks: 9, retweets: 1, quotes: 0 }, 1110000);
  const reconciledDip = trafficDB.reconcileSampleWithPrev(prev, dipObs, {
    zeroConfirmMap: confirmMap,
    tweetId: 't1'
  });
  assert.equal(reconciledDip[1], 2000);

  // Explicit 9 -> 0 drop blocked on first sight, while genuine 1 -> 0 repost drop is allowed immediately
  const dropObs1 = trafficDB.buildSampleObservation(
    { id: 't1', views: 2200, likes: 15, bookmarks: 0, retweets: 0, quotes: 0 },
    1120000
  );
  const r1 = trafficDB.reconcileSampleWithPrev(prev, dropObs1, {
    zeroConfirmMap: confirmMap,
    tweetId: 't1',
    confirmGapMs: 5000
  });
  assert.equal(r1[3], 9); // bookmarks 9 -> 0 blocked
  assert.equal(r1[4], 0); // reposts 1 -> 0 allowed

  // Within confirmGapMs (<5s) still blocked
  const dropObsFast = trafficDB.buildSampleObservation(
    { id: 't1', views: 2200, likes: 15, bookmarks: 0, retweets: 0, quotes: 0 },
    1122000
  );
  const rFast = trafficDB.reconcileSampleWithPrev(prev, dropObsFast, {
    zeroConfirmMap: confirmMap,
    tweetId: 't1',
    confirmGapMs: 5000
  });
  assert.equal(rFast[3], 9);

  // Consecutive explicit 0 after confirmGapMs accepted
  const dropObs2 = trafficDB.buildSampleObservation(
    { id: 't1', views: 2200, likes: 15, bookmarks: 0, retweets: 0, quotes: 0 },
    1130000
  );
  const r2 = trafficDB.reconcileSampleWithPrev(prev, dropObs2, {
    zeroConfirmMap: confirmMap,
    tweetId: 't1',
    confirmGapMs: 5000
  });
  assert.equal(r2[3], 0);

  // Pending burst merge preserves valid counts over partial/zero fragments
  const obsA = trafficDB.buildSampleObservation({ id: 't2', views: 500, likes: 8, bookmarks: 5, retweets: 2, quotes: 1 }, 2000);
  const obsB = trafficDB.buildSampleObservation({ id: 't2', views: 520, bookmarks: 0 }, 2500);
  const merged = trafficDB.mergePendingObservation(obsA, obsB);
  assert.equal(merged.views, 520);
  assert.equal(merged.likes, 8);
  assert.equal(merged.bookmarks, 5);
  assert.equal(merged.reposts, 3);
});

test('sanitizeSamples repairs sandwich zeros, trailing >=2 -> 0 drops, and views dips without mutating input', () => {
  const raw = [
    [1000, 2000, 14, 9, 1],
    [2000, 1900, 15, 0, 0], // views dip + sandwich bookmark 0 + genuine 1->0 repost
    [3000, 2100, 16, 9, 0],
    [4000, 2200, 0, 9, 0]   // trailing unconfirmed 16 -> 0 like glitch
  ];
  const snapshotCopy = raw.map((r) => r.slice());
  const cleaned = trafficDB.sanitizeSamples(raw);

  // Original input untouched
  assert.deepEqual(raw, snapshotCopy);
  // Views monotonic
  assert.equal(cleaned[1][1], 2000);
  // Sandwich bookmark 0 repaired to 9
  assert.equal(cleaned[1][3], 9);
  // Genuine 1 -> 0 repost preserved
  assert.equal(cleaned[1][4], 0);
  assert.equal(cleaned[2][4], 0);
  // Trailing unconfirmed 16 -> 0 repaired to 16
  assert.equal(cleaned[3][2], 16);

  // Confirmed consecutive zeros [9, 0, 0] at tail remain 0
  const confirmedZeros = trafficDB.sanitizeSamples([
    [1000, 100, 9, 0, 0],
    [2000, 120, 0, 0, 0],
    [3000, 140, 0, 0, 0]
  ]);
  assert.equal(confirmedZeros[1][2], 0);
  assert.equal(confirmedZeros[2][2], 0);
});

test('formatKpiDelta, formatTableDelta, and multi-metric computeSparklineGeometry behave accurately', () => {
  assert.equal(formatKpiDelta(0, dom), '+0');
  assert.equal(formatKpiDelta(293, dom), '+293');
  assert.equal(formatKpiDelta(2257, dom), '+2,257');
  assert.equal(formatKpiDelta(12340, dom), '+12.3K');
  assert.equal(formatKpiDelta(-2, dom), '-2');

  assert.equal(formatTableDelta(null, dom), '');
  assert.equal(formatTableDelta(0, dom), '');
  assert.equal(formatTableDelta(286, dom), '+286');
  assert.equal(formatTableDelta(2300, dom), '+2.3K');
  assert.equal(formatTableDelta(-1, dom), '-1');

  const series = [
    [1000, 100, 2, 1, 0],
    [2000, 500, 10, 4, 2],
    [3000, 900, 17, 9, 5]
  ];
  const likesGeo = computeSparklineGeometry(series, 330, 64, 7, 2);
  assert.equal(likesGeo.minV, 2);
  assert.equal(likesGeo.maxV, 17);
  const bmGeo = computeSparklineGeometry(series, 330, 64, 7, 3);
  assert.equal(bmGeo.minV, 1);
  assert.equal(bmGeo.maxV, 9);
});

test('traffic-monitor renders compact outer badges, 2-line popover header, clickable 4-metric sparkline, and 4-column table deltas', () => {
  const matchesSelector = (el, sel) => {
    const attrM = sel.match(/^\[([^\]=]+)(?:="([^"]*)")?\]$/);
    if (attrM) {
      const val = el.getAttribute(attrM[1]);
      return attrM[2] !== undefined ? val === attrM[2] : val !== null;
    }
    return el.tagName === sel.toUpperCase();
  };

  const makeNode = (tag, attrs = {}) => {
    const listeners = {};
    const node = {
      tagName: tag.toUpperCase(),
      attrs: { ...attrs },
      style: {},
      children: [],
      parentElement: null,
      _text: '',
      get textContent() {
        return this.children.length === 0 ? this._text : this._text + this.children.map((c) => c.textContent).join('');
      },
      set textContent(v) {
        this._text = String(v ?? '');
        this.children = [];
      },
      get firstChild() { return this.children[0] || null; },
      get nextElementSibling() {
        if (!this.parentElement) return null;
        const idx = this.parentElement.children.indexOf(this);
        return idx >= 0 ? this.parentElement.children[idx + 1] || null : null;
      },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      removeAttribute(k) { delete this.attrs[k]; },
      hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
      addEventListener(type, fn) {
        (listeners[type] = listeners[type] || []).push(fn);
      },
      dispatch(type, evt = {}) {
        const e = { preventDefault() {}, stopPropagation() {}, ...evt };
        for (const fn of listeners[type] || []) fn(e);
      },
      getBoundingClientRect() { return { left: 100, top: 200, bottom: 220, width: 356, height: 320 }; },
      contains(other) {
        let c = other;
        while (c) { if (c === this) return true; c = c.parentElement; }
        return false;
      },
      appendChild(child) {
        if (child.parentElement) child.remove();
        child.parentElement = this;
        this.children.push(child);
        return child;
      },
      removeChild(child) {
        const idx = this.children.indexOf(child);
        if (idx >= 0) { this.children.splice(idx, 1); child.parentElement = null; }
        return child;
      },
      remove() { if (this.parentElement) this.parentElement.removeChild(this); },
      after(other) {
        if (!this.parentElement) return;
        if (other.parentElement) other.remove();
        const idx = this.parentElement.children.indexOf(this);
        other.parentElement = this.parentElement;
        this.parentElement.children.splice(idx + 1, 0, other);
      },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
        const walk = (el) => {
          for (const child of el.children) {
            if (parts.some((p) => matchesSelector(child, p))) out.push(child);
            walk(child);
          }
        };
        walk(this);
        return out;
      }
    };
    return node;
  };

  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;

  const body = makeNode('body');
  globalThis.document = {
    body,
    createElement: (tag) => makeNode(tag),
    createElementNS: (_ns, tag) => makeNode(tag),
    addEventListener() {}
  };
  globalThis.window = {
    innerWidth: 1280,
    innerHeight: 800,
    addEventListener() {}
  };

  try {
    const t1156 = Date.parse('2026-12-20T11:56:00+08:00');
    const t2058 = Date.parse('2026-12-20T20:58:00+08:00');
    const t2152 = Date.parse('2026-12-20T21:52:00+08:00');
    const t0319 = Date.parse('2026-12-21T03:19:00+08:00');
    const t0329 = Date.parse('2026-12-21T03:29:00+08:00');
    const t0338 = Date.parse('2026-12-21T03:38:00+08:00');

    const samples = [
      [t1156, 43, 0, 0, 0],
      [t2058, 1900, 14, 8, 1],
      [t2152, 2013, 15, 9, 1],
      [t0319, 2299, 17, 0, 1], // dirty bookmark 0!
      [t0329, 2303, 17, 9, 0], // genuine 1 -> 0 repost drop!
      [t0338, 2306, 17, 9, 0]
    ];

    const article = makeNode('article');
    const bar = makeNode('div');
    const rtBtn = makeNode('button');
    const likeBtn = makeNode('button');
    const viewsAnchor = makeNode('a', { 'data-xplus-views': '1' });
    const bmBtn = makeNode('button');
    bar.appendChild(rtBtn);
    bar.appendChild(likeBtn);
    bar.appendChild(viewsAnchor);
    bar.appendChild(bmBtn);
    article.appendChild(bar);
    body.appendChild(article);

    const fakeTrafficDB = {
      isLoadedSync: () => true,
      getRecordSync: () => ({ id: '999', samples }),
      preloadIds() {}
    };

    const mod = createTrafficMonitorModule({ trafficDB: trafficDB });
    mod.render({
      article,
      adapter: null,
      frontendMode: 'classic',
      meta: { tweetId: '999', handle: 'DPIT_HQ' },
      rec: { id: '999', views: 2306, likes: 17, bookmarks: 9, retweets: 0, quotes: 0 },
      slots: { retweetBtn: rtBtn, likeBtn, bookmarkBtn: bmBtn },
      theme: 'lights-out',
      isFocalDetail: false,
      focalMeta: null,
      config: { ...constants.DEFAULT_CONFIG, enableTrafficMonitor: true, trafficAnchorMinutes: 60 },
      dom,
      i18n: i18n.createTranslator('zh'),
      trafficDB: fakeTrafficDB
    });

    // 1. Timeline badges: compact, no time suffix, enriched title tooltip
    const vBadge = article.querySelector('[data-xplus="delta-views"]');
    const lBadge = article.querySelector('[data-xplus="delta-like"]');
    const bBadge = article.querySelector('[data-xplus="delta-bookmark"]');
    const rBadge = article.querySelector('[data-xplus="delta-repost"]');
    assert.equal(vBadge.textContent, '+293');
    assert.equal(lBadge.textContent, '+2');
    assert.equal(bBadge, null); // 0 delta hidden (no fake +9!)
    assert.equal(rBadge, null); // -1 negative delta hidden on timeline
    assert.ok(vBadge.getAttribute('title').includes('+293'));
    assert.ok(vBadge.getAttribute('title').includes('2,263')); // full cumulative total

    // 2. Click badge to open popover
    vBadge.dispatch('click');
    const pop = body.querySelector('[data-xplus="traffic-popover"]');
    assert.ok(pop);
    assert.equal(pop.style.width, '356px');
    assert.equal(pop.style.display, 'block');

    // Two-line subtitle (anchor + full history)
    const subAnchor = pop.querySelector('[data-xplus="traffic-sub-anchor"]');
    const subFull = pop.querySelector('[data-xplus="traffic-sub-full"]');
    assert.ok(subAnchor.textContent.includes('相对'));
    assert.ok(subFull.textContent.includes('累计 +2,263'));

    // KPI deltas (repost shows -1 cleanly, never +-1)
    assert.equal(pop.querySelector('[data-xplus-kpi-delta="views"]').textContent, '+293');
    assert.equal(pop.querySelector('[data-xplus-kpi-delta="likes"]').textContent, '+2');
    assert.equal(pop.querySelector('[data-xplus-kpi-delta="bookmarks"]').textContent, '+0');
    assert.equal(pop.querySelector('[data-xplus-kpi-delta="reposts"]').textContent, '-1');

    // 3. Sparkline defaults to Views (idx 1) with anchor marker, switches on KPI card click
    assert.equal(pop.querySelector('[data-xplus="sparkline-wrap"]').getAttribute('data-xplus-metric-idx'), '1');
    assert.ok(pop.querySelector('[data-xplus="sparkline-anchor-dot"]'));
    assert.equal(pop.querySelector('[data-xplus-kpi="views"]').getAttribute('data-active'), '1');

    pop.querySelector('[data-xplus-kpi="likes"]').dispatch('click');
    assert.equal(pop.querySelector('[data-xplus="sparkline-wrap"]').getAttribute('data-xplus-metric-idx'), '2');
    assert.equal(pop.querySelector('[data-xplus="sparkline-max"]').textContent, '17');
    assert.equal(pop.querySelector('[data-xplus-kpi="likes"]').getAttribute('data-active'), '1');
    assert.equal(pop.querySelector('[data-xplus-kpi="views"]').getAttribute('data-active'), '0');

    pop.querySelector('[data-xplus-kpi="bookmarks"]').dispatch('click');
    assert.equal(pop.querySelector('[data-xplus="sparkline-wrap"]').getAttribute('data-xplus-metric-idx'), '3');
    assert.equal(pop.querySelector('[data-xplus="sparkline-max"]').textContent, '9');

    // 4. History table renders step deltas across all 4 metrics, hides 0s, shows -1, no fake +9
    const row2152 = pop.querySelector('[data-xplus-row="2"]');
    assert.equal(row2152.getAttribute('data-xplus-anchor-row'), '1');
    assert.equal(row2152.querySelector('[data-xplus-step-delta="views"]').textContent, '+113');
    assert.equal(row2152.querySelector('[data-xplus-step-delta="likes"]').textContent, '+1');
    assert.equal(row2152.querySelector('[data-xplus-step-delta="bookmarks"]').textContent, '+1');
    assert.equal(row2152.querySelector('[data-xplus-step-delta="reposts"]'), null); // 0 hidden

    const row0319 = pop.querySelector('[data-xplus-row="3"]');
    assert.equal(row0319.querySelector('[data-xplus-step-delta="views"]').textContent, '+286');
    assert.equal(row0319.querySelector('[data-xplus-step-delta="likes"]').textContent, '+2');
    assert.equal(row0319.querySelector('[data-xplus-step-delta="bookmarks"]'), null); // sanitized 0->9

    const row0329 = pop.querySelector('[data-xplus-row="4"]');
    assert.equal(row0329.querySelector('[data-xplus-step-delta="bookmarks"]'), null); // NO fake +9!
    assert.equal(row0329.querySelector('[data-xplus-step-delta="reposts"]').textContent, '-1'); // real 1->0
  } finally {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  }
});
