(() => {
  'use strict';

  const DB_NAME = 'xplus_traffic_v1';
  const DB_VERSION = 1;
  const STORE_NAME = 'tweets';
  const INDEX_UPDATED = 'by_updated';

  const MAX_RECORDS = 20000;
  const MAX_SAMPLES_PER_TWEET = 96;
  const KEEP_RECENT_SAMPLES = 32;
  const MIN_SPIKE_INTERVAL_MS = 60 * 1000;       // 1 min for fast spikes
  const SPIKE_VIEWS_DELTA = 50;                  // >= 50 views jump after 1 min
  const MIN_CHANGE_INTERVAL_MS = 10 * 60 * 1000; // 10 min if any tracked metric changed
  const MAX_FLAT_INTERVAL_MS = 30 * 60 * 1000;   // 30 min heartbeat even when flat
  const TARGET_WINDOW_MS = 60 * 60 * 1000;       // 1 hour preferred comparison window
  const MIN_WINDOW_MATCH_MS = 30 * 60 * 1000;    // 30 min lower bound for 1h match
  const MAX_WINDOW_MATCH_MS = 120 * 60 * 1000;   // 2 hour upper bound for 1h match

  /**
   * Build a compact 5-tuple [t, views, likes, bookmarks, reposts] from a normalized tweet.
   * Reposts = pure retweets + quotes (matches X's native repost counter).
   */
  function buildSampleTuple(tweet, nowMs = Date.now()) {
    if (!tweet || typeof tweet !== 'object' || typeof tweet.views !== 'number' || !Number.isFinite(tweet.views)) {
      return null;
    }
    const v = Math.max(0, Math.trunc(tweet.views));
    const l = typeof tweet.likes === 'number' && Number.isFinite(tweet.likes) ? Math.max(0, Math.trunc(tweet.likes)) : 0;
    const b = typeof tweet.bookmarks === 'number' && Number.isFinite(tweet.bookmarks) ? Math.max(0, Math.trunc(tweet.bookmarks)) : 0;
    const rt = typeof tweet.retweets === 'number' && Number.isFinite(tweet.retweets) ? Math.max(0, Math.trunc(tweet.retweets)) : 0;
    const qt = typeof tweet.quotes === 'number' && Number.isFinite(tweet.quotes) ? Math.max(0, Math.trunc(tweet.quotes)) : 0;
    return [Math.trunc(nowMs), v, l, b, rt + qt];
  }

  /**
   * Decide whether a newly observed 5-tuple should be appended to a tweet's history.
   * Pure helper exported for unit testing.
   */
  function shouldAppendSample(lastSample, nextSample) {
    if (!nextSample) return false;
    if (!lastSample) return true;

    const dt = nextSample[0] - lastSample[0];
    if (dt < MIN_SPIKE_INTERVAL_MS) return false;

    const dv = nextSample[1] - lastSample[1];
    const changed =
      nextSample[1] !== lastSample[1] ||
      nextSample[2] !== lastSample[2] ||
      nextSample[3] !== lastSample[3] ||
      nextSample[4] !== lastSample[4];

    if (dv >= SPIKE_VIEWS_DELTA) return true;
    if (dt >= MIN_CHANGE_INTERVAL_MS && changed) return true;
    if (dt >= MAX_FLAT_INTERVAL_MS) return true;
    return false;
  }

  /**
   * Keep sample arrays bounded (max 96 points) while preserving baseline [0] and recent tail.
   * Pure helper exported for unit testing.
   */
  function thinSamples(samples, maxPoints = MAX_SAMPLES_PER_TWEET) {
    if (!Array.isArray(samples) || samples.length <= maxPoints) return samples;
    const keepTail = Math.min(KEEP_RECENT_SAMPLES, Math.max(2, maxPoints - 2));
    const head = samples[0];
    const tail = samples.slice(samples.length - keepTail);
    let middle = samples.slice(1, samples.length - keepTail);
    const middleBudget = Math.max(0, maxPoints - 1 - tail.length);

    while (middle.length > middleBudget) {
      const next = [];
      for (let i = 0; i < middle.length; i += 2) {
        next.push(middle[i]);
      }
      middle = next;
    }

    return [head, ...middle, ...tail];
  }

  /**
   * Three-tier eviction selector protecting high-frequency active tweets:
   * 1. Expired records (updatedAt < nowMs - ttlMs)
   * 2. If still > maxRecords: single-sample stale records (sampleCount <= 1), oldest updatedAt first
   * 3. If still > maxRecords: multi-sample stale records, oldest updatedAt first
   * Pure helper exported for unit testing.
   * @param {Array<{ id: string, updatedAt: number, sampleCount: number }>} records
   */
  function selectEvictionIds(records, opts = {}) {
    const nowMs = opts.nowMs || Date.now();
    const ttlMs = Number(opts.ttlMs) || 48 * 3600 * 1000;
    const maxRecords = Math.max(1, Number(opts.maxRecords) || MAX_RECORDS);
    const cutoff = nowMs - ttlMs;

    const toDelete = [];
    const alive = [];

    for (const r of records) {
      if (!r || !r.id) continue;
      if ((r.updatedAt || 0) < cutoff) {
        toDelete.push(r.id);
      } else {
        alive.push(r);
      }
    }

    if (alive.length <= maxRecords) {
      return toDelete;
    }

    let excess = alive.length - maxRecords;
    const singleSample = [];
    const multiSample = [];
    for (const r of alive) {
      if ((r.sampleCount || 0) <= 1) singleSample.push(r);
      else multiSample.push(r);
    }

    singleSample.sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
    for (let i = 0; i < singleSample.length && excess > 0; i++, excess--) {
      toDelete.push(singleSample[i].id);
    }

    if (excess > 0) {
      multiSample.sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
      for (let i = 0; i < multiSample.length && excess > 0; i++, excess--) {
        toDelete.push(multiSample[i].id);
      }
    }

    return toDelete;
  }

  function formatElapsedSpan(ms) {
    if (!Number.isFinite(ms) || ms < 60000) return '<1m';
    const mins = Math.round(ms / 60000);
    if (mins < 60) return `${mins}m`;
    const hours = ms / 3600000;
    if (hours < 24) {
      const fixed = hours < 10 ? hours.toFixed(1).replace(/\.0$/, '') : String(Math.round(hours));
      return `${fixed}h`;
    }
    const days = hours / 24;
    const fixedD = days < 10 ? days.toFixed(1).replace(/\.0$/, '') : String(Math.round(days));
    return `${fixedD}d`;
  }

  function formatByteEstimate(tweetCount, sampleCount) {
    // Approximate structured IDB overhead (~68B per tweet header + ~36B per 5-tuple sample)
    const bytes = Math.max(0, tweetCount * 68 + sampleCount * 36);
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  /**
   * Compute 4-metric growth delta (Views, Likes, Bookmarks, Reposts) relative to
   * the snapshot closest to 1 hour ago (30m–2h window), falling back to earliest baseline.
   * Pure helper exported for unit testing.
   */
  function computeTrafficDelta(samples, liveTuple, nowMs = Date.now()) {
    if (!Array.isArray(samples) || samples.length === 0) return null;

    const latestStored = samples[samples.length - 1];
    const current =
      liveTuple && liveTuple[0] >= latestStored[0]
        ? liveTuple
        : latestStored;

    // Prefer reference sample closest to 1h ago (within 30m..2h), else earliest baseline
    let ref = samples[0];
    let bestWindowDist = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const dt = current[0] - s[0];
      if (dt >= MIN_WINDOW_MATCH_MS && dt <= MAX_WINDOW_MATCH_MS) {
        const dist = Math.abs(dt - TARGET_WINDOW_MS);
        if (dist < bestWindowDist) {
          bestWindowDist = dist;
          ref = s;
        }
      }
    }

    const elapsedMs = Math.max(0, current[0] - ref[0]);
    const dv = Math.max(0, current[1] - ref[1]);
    const dl = Math.max(0, current[2] - ref[2]);
    const db = Math.max(0, current[3] - ref[3]);
    const dr = Math.max(0, current[4] - ref[4]);
    const hasGrowth = elapsedMs >= MIN_SPIKE_INTERVAL_MS && (dv > 0 || dl > 0 || db > 0 || dr > 0);
    const viewsPerHour = elapsedMs >= MIN_SPIKE_INTERVAL_MS
      ? Math.round((dv / elapsedMs) * 3600000)
      : null;

    // Combine stored history with current live point for chart display if newer
    const series =
      liveTuple && liveTuple[0] - latestStored[0] >= MIN_SPIKE_INTERVAL_MS &&
      (liveTuple[1] !== latestStored[1] || liveTuple[2] !== latestStored[2] ||
       liveTuple[3] !== latestStored[3] || liveTuple[4] !== latestStored[4])
        ? [...samples, liveTuple]
        : samples.slice();

    return {
      ref,
      current,
      elapsedMs,
      spanLabel: formatElapsedSpan(elapsedMs),
      dv,
      dl,
      db,
      dr,
      viewsPerHour,
      hasGrowth,
      sampleCount: series.length,
      series
    };
  }

  function toDayKey(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  /**
   * Create the MAIN-world IndexedDB traffic history store with batched writes,
   * O(1) hot memory mirror, and 3-tier TTL/cap pruning.
   */
  function createTrafficDB(opts = {}) {
    const logger = opts.logger || null;
    const onHydrated = typeof opts.onHydrated === 'function' ? opts.onHydrated : () => {};
    const maxMemEntries = 3000;

    let dbPromise = null;
    let flushTimer = null;
    let pruneTimer = null;
    let flushing = false;

    /** @type {Map<string, { id: string, day: string, updatedAt: number, samples: number[][] }>} */
    const memCache = new Map();
    const loadedIds = new Set();
    /** @type {Map<string, number[]>} */
    const pendingObs = new Map();
    const preloadingIds = new Set();

    function setMem(id, record) {
      if (memCache.has(id)) memCache.delete(id);
      if (record) {
        memCache.set(id, record);
        while (memCache.size > maxMemEntries) {
          const oldest = memCache.keys().next().value;
          memCache.delete(oldest);
          loadedIds.delete(oldest);
        }
      }
      loadedIds.add(id);
    }

    function openDB() {
      if (dbPromise) return dbPromise;
      if (typeof indexedDB === 'undefined') {
        return Promise.resolve(null);
      }
      dbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
              store.createIndex(INDEX_UPDATED, 'updatedAt', { unique: false });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => {
            if (logger) logger.warn('traffic-db', 'IndexedDB open failed');
            resolve(null);
          };
        } catch (_) {
          resolve(null);
        }
      });
      return dbPromise;
    }

    function getRecordSync(tweetId) {
      return memCache.get(String(tweetId)) || null;
    }

    function isLoadedSync(tweetId) {
      return loadedIds.has(String(tweetId));
    }

    function observeTweet(tweet, nowMs = Date.now()) {
      if (!tweet || !tweet.id) return;
      const tuple = buildSampleTuple(tweet, nowMs);
      if (!tuple) return;
      pendingObs.set(String(tweet.id), tuple);
      scheduleFlush();
    }

    function scheduleFlush() {
      if (flushTimer || typeof setTimeout !== 'function') return;
      flushTimer = setTimeout(() => {
        flushTimer = null;
        flushPending();
      }, 2000);
    }

    async function flushPending() {
      if (flushing || pendingObs.size === 0) return;
      flushing = true;

      const batch = Array.from(pendingObs.entries());
      pendingObs.clear();

      try {
        const db = await openDB();
        if (!db) {
          // Fallback to in-memory-only tracking if IndexedDB is unavailable (e.g. restricted mode)
          for (const [id, tuple] of batch) {
            const existing = memCache.get(id);
            if (!existing) {
              setMem(id, { id, day: toDayKey(tuple[0]), updatedAt: tuple[0], samples: [tuple] });
            } else {
              existing.updatedAt = tuple[0];
              existing.day = toDayKey(tuple[0]);
              const last = existing.samples[existing.samples.length - 1];
              if (shouldAppendSample(last, tuple)) {
                existing.samples = thinSamples([...existing.samples, tuple]);
              }
              setMem(id, existing);
            }
          }
          onHydrated();
          return;
        }

        let anyMultiSample = false;

        await new Promise((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);

          for (const [id, tuple] of batch) {
            const getReq = store.get(id);
            getReq.onsuccess = () => {
              const prev = getReq.result;
              let next;
              if (!prev || !Array.isArray(prev.samples) || prev.samples.length === 0) {
                next = {
                  id,
                  day: toDayKey(tuple[0]),
                  updatedAt: tuple[0],
                  samples: [tuple]
                };
              } else {
                const last = prev.samples[prev.samples.length - 1];
                const samples = shouldAppendSample(last, tuple)
                  ? thinSamples([...prev.samples, tuple])
                  : prev.samples;
                next = {
                  id,
                  day: toDayKey(tuple[0]),
                  updatedAt: tuple[0],
                  samples
                };
                if (samples.length >= 2 || tuple[1] > samples[0][1]) {
                  anyMultiSample = true;
                }
              }
              setMem(id, next);
              store.put(next);
            };
          }

          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        });

        if (anyMultiSample) {
          onHydrated();
        }
      } catch (err) {
        if (logger) logger.error('traffic-db', 'Flush error', err && err.message ? err.message : String(err));
      } finally {
        flushing = false;
        if (pendingObs.size > 0) scheduleFlush();
      }
    }

    async function preloadIds(ids) {
      const toLoad = [];
      for (const rawId of ids) {
        const id = String(rawId);
        if (!loadedIds.has(id) && !preloadingIds.has(id)) {
          preloadingIds.add(id);
          toLoad.push(id);
        }
      }
      if (toLoad.length === 0) return;

      try {
        const db = await openDB();
        if (!db) {
          for (const id of toLoad) loadedIds.add(id);
          return;
        }

        let foundAny = false;
        await new Promise((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const store = tx.objectStore(STORE_NAME);
          for (const id of toLoad) {
            const req = store.get(id);
            req.onsuccess = () => {
              const rec = req.result || null;
              setMem(id, rec);
              if (rec) foundAny = true;
            };
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        });

        if (foundAny) onHydrated();
      } catch (_) {
        // Ignore transient read errors
      } finally {
        for (const id of toLoad) preloadingIds.delete(id);
      }
    }

    async function prune(retentionHours = 48) {
      const db = await openDB();
      if (!db) return { deleted: 0 };

      const ttlMs = Math.max(24, Number(retentionHours) || 48) * 3600 * 1000;
      try {
        const metaRows = await new Promise((resolve) => {
          const rows = [];
          const tx = db.transaction(STORE_NAME, 'readonly');
          const store = tx.objectStore(STORE_NAME);
          const cursorReq = store.openCursor();
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (!cursor) return;
            const v = cursor.value;
            rows.push({
              id: v.id,
              updatedAt: v.updatedAt || 0,
              sampleCount: Array.isArray(v.samples) ? v.samples.length : 0
            });
            cursor.continue();
          };
          tx.oncomplete = () => resolve(rows);
          tx.onerror = () => resolve([]);
        });

        const evictIds = selectEvictionIds(metaRows, {
          nowMs: Date.now(),
          ttlMs,
          maxRecords: MAX_RECORDS
        });

        if (evictIds.length === 0) return { deleted: 0 };

        await new Promise((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          for (const id of evictIds) {
            store.delete(id);
            memCache.delete(id);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });

        if (logger) {
          logger.info('traffic-db', 'Pruned stale snapshots', {
            deleted: evictIds.length,
            remaining: metaRows.length - evictIds.length
          });
        }
        return { deleted: evictIds.length };
      } catch (err) {
        if (logger) logger.warn('traffic-db', 'Prune error', err && err.message ? err.message : String(err));
        return { deleted: 0 };
      }
    }

    async function getStats() {
      // Flush pending observations first so stats reflect the latest session state
      if (pendingObs.size > 0) await flushPending();

      const db = await openDB();
      if (!db) {
        let samples = 0;
        for (const r of memCache.values()) samples += r.samples ? r.samples.length : 0;
        return {
          tweetCount: memCache.size,
          sampleCount: samples,
          estimatedSize: formatByteEstimate(memCache.size, samples)
        };
      }

      return new Promise((resolve) => {
        let tweetCount = 0;
        let sampleCount = 0;
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          tweetCount++;
          const v = cursor.value;
          sampleCount += Array.isArray(v.samples) ? v.samples.length : 0;
          cursor.continue();
        };
        tx.oncomplete = () => {
          resolve({
            tweetCount,
            sampleCount,
            estimatedSize: formatByteEstimate(tweetCount, sampleCount)
          });
        };
        tx.onerror = () => resolve({ tweetCount: 0, sampleCount: 0, estimatedSize: '0 B' });
      });
    }

    async function clear() {
      pendingObs.clear();
      memCache.clear();
      loadedIds.clear();
      const db = await openDB();
      if (db) {
        await new Promise((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      }
      if (logger) logger.info('traffic-db', 'Traffic history cleared');
      onHydrated();
      return { cleared: true };
    }

    /**
     * Developer helper: seed a realistic 5-point 3.5-hour growth curve for a tweet
     * so the 4 action-bar +N badges and SVG Trend Popover can be previewed in 1 second.
     */
    async function seedDemo(tweet, nowMs = Date.now()) {
      if (!tweet || !tweet.id) return null;
      const cur = buildSampleTuple(tweet, nowMs) || [nowMs, 15000, 180, 48, 32];
      const baseV = Math.max(0, cur[1] - Math.max(480, Math.round(cur[1] * 0.28)));
      const baseL = Math.max(0, cur[2] - Math.max(12, Math.round(cur[2] * 0.25)));
      const baseB = Math.max(0, cur[3] - Math.max(5, Math.round(cur[3] * 0.30)));
      const baseR = Math.max(0, cur[4] - Math.max(3, Math.round(cur[4] * 0.22)));

      const steps = [
        [nowMs - 210 * 60000, baseV, baseL, baseB, baseR],
        [nowMs - 140 * 60000, Math.round(baseV + (cur[1] - baseV) * 0.28), Math.round(baseL + (cur[2] - baseL) * 0.30), Math.round(baseB + (cur[3] - baseB) * 0.25), Math.round(baseR + (cur[4] - baseR) * 0.25)],
        [nowMs - 65 * 60000, Math.round(baseV + (cur[1] - baseV) * 0.62), Math.round(baseL + (cur[2] - baseL) * 0.65), Math.round(baseB + (cur[3] - baseB) * 0.60), Math.round(baseR + (cur[4] - baseR) * 0.60)],
        [nowMs - 22 * 60000, Math.round(baseV + (cur[1] - baseV) * 0.86), Math.round(baseL + (cur[2] - baseL) * 0.88), Math.round(baseB + (cur[3] - baseB) * 0.84), Math.round(baseR + (cur[4] - baseR) * 0.85)],
        cur
      ];

      const rec = {
        id: String(tweet.id),
        day: toDayKey(nowMs),
        updatedAt: nowMs,
        samples: steps
      };
      setMem(rec.id, rec);

      const db = await openDB();
      if (db) {
        await new Promise((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(rec);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      }
      onHydrated();
      return rec;
    }

    function scheduleMaintenance(getRetentionHours) {
      if (typeof setTimeout !== 'function') return;
      // Idle prune 3.5s after page boot, then hourly
      setTimeout(() => {
        prune(getRetentionHours());
      }, 3500);
      if (!pruneTimer && typeof setInterval === 'function') {
        pruneTimer = setInterval(() => {
          prune(getRetentionHours());
        }, 60 * 60 * 1000);
      }
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') flushPending();
        });
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('pagehide', () => flushPending());
      }
    }

    return {
      observeTweet,
      preloadIds,
      getRecordSync,
      isLoadedSync,
      flushPending,
      prune,
      getStats,
      clear,
      seedDemo,
      scheduleMaintenance
    };
  }

  const exported = Object.freeze({
    DB_NAME,
    MAX_RECORDS,
    MAX_SAMPLES_PER_TWEET,
    createTrafficDB,
    buildSampleTuple,
    shouldAppendSample,
    thinSamples,
    selectEvictionIds,
    computeTrafficDelta,
    formatElapsedSpan,
    formatByteEstimate
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.trafficDB = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
