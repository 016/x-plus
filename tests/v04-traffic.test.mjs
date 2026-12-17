import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const trafficDB = require('../src/content/core/traffic-db.js');
const { computeSparklineGeometry } = require('../src/content/modules/traffic-monitor.js');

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
