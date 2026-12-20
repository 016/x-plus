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
  const DEFAULT_ANCHOR_GAP_MS = 60 * 60 * 1000;  // 60 min default lookback anchor gap
  const ZERO_DROP_CONFIRM_MS = 5 * 1000;         // Require consecutive confirmation for >=2 -> 0 drops

  function toOptionalNonNegInt(val) {
    if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
    return Math.max(0, Math.trunc(val));
  }

  /**
   * Build a field-aware observation from a normalized tweet so missing (`undefined`) fields
   * are distinguished from explicit `0` values during write-time reconciliation.
   */
  function buildSampleObservation(tweet, nowMs = Date.now()) {
    if (!tweet || typeof tweet !== 'object' || typeof tweet.views !== 'number' || !Number.isFinite(tweet.views)) {
      return null;
    }
    const views = Math.max(0, Math.trunc(tweet.views));
    const likes = toOptionalNonNegInt(tweet.likes);
    const bookmarks = toOptionalNonNegInt(tweet.bookmarks);
    const rt = toOptionalNonNegInt(tweet.retweets);
    const qt = toOptionalNonNegInt(tweet.quotes);
    const hasRt = rt !== undefined;
    const hasQt = qt !== undefined;
    const reposts = hasRt || hasQt ? (hasRt ? rt : 0) + (hasQt ? qt : 0) : undefined;
    return {
      t: Math.trunc(nowMs),
      views,
      likes,
      bookmarks,
      reposts,
      repostsPartial: hasRt !== hasQt
    };
  }

  /**
   * Merge two observations for the same tweet within a single debounce flush window
   * without letting partial/missing fields wipe already-captured counts.
   */
  function mergePendingObservation(prevObs, nextObs) {
    if (!prevObs) return nextObs;
    if (!nextObs) return prevObs;

    const mergeMetric = (prevVal, nextVal, prevPartial = false, nextPartial = false) => {
      if (nextVal === undefined) return { val: prevVal, partial: prevPartial };
      if (prevVal === undefined) return { val: nextVal, partial: nextPartial };
      if (nextPartial && !prevPartial && nextVal < prevVal) {
        return { val: prevVal, partial: prevPartial };
      }
      if (nextVal === 0 && prevVal >= 2) {
        return { val: prevVal, partial: prevPartial };
      }
      return { val: nextVal, partial: nextPartial };
    };

    const likes = mergeMetric(prevObs.likes, nextObs.likes);
    const bookmarks = mergeMetric(prevObs.bookmarks, nextObs.bookmarks);
    const reposts = mergeMetric(
      prevObs.reposts,
      nextObs.reposts,
      Boolean(prevObs.repostsPartial),
      Boolean(nextObs.repostsPartial)
    );

    return {
      t: Math.max(prevObs.t, nextObs.t),
      views: Math.max(prevObs.views, nextObs.views),
      likes: likes.val,
      bookmarks: bookmarks.val,
      reposts: reposts.val,
      repostsPartial: reposts.partial
    };
  }

  /**
   * Reconcile a new observation against the previous stored 5-tuple before persisting:
   * - Missing (`undefined`) fields inherit the previous sample instead of coercing to `0`.
   * - Views are enforced monotonically non-decreasing.
   * - High-magnitude drops to zero (`prev >= 2 -> 0`) are guarded until consecutively confirmed.
   * - Single-unit drops (`prev === 1 -> 0`) are allowed so genuine unlikes/unbookmarks record cleanly.
   * Pure helper exported for unit testing.
   */
  function reconcileSampleWithPrev(prevTuple, obs, opts = {}) {
    if (!obs) return null;
    if (!Array.isArray(prevTuple) || prevTuple.length < 5) {
      return [
        obs.t,
        obs.views,
        obs.likes !== undefined ? obs.likes : 0,
        obs.bookmarks !== undefined ? obs.bookmarks : 0,
        obs.reposts !== undefined ? obs.reposts : 0
      ];
    }

    const zeroConfirmMap = opts.zeroConfirmMap || null;
    const tweetId = opts.tweetId ? String(opts.tweetId) : '';
    const confirmGapMs = Number.isFinite(opts.confirmGapMs) ? opts.confirmGapMs : ZERO_DROP_CONFIRM_MS;

    const views = Math.max(prevTuple[1], obs.views);

    const reconcileField = (idx, incoming, prevVal, isPartial = false) => {
      if (incoming === undefined || (isPartial && incoming < prevVal)) {
        return prevVal;
      }
      const key = zeroConfirmMap && tweetId ? `${tweetId}:${idx}` : null;
      if (incoming === 0 && prevVal >= 2) {
        if (key) {
          const pending = zeroConfirmMap.get(key);
          if (pending && obs.t - pending.firstTs >= confirmGapMs) {
            zeroConfirmMap.delete(key);
            return 0;
          }
          if (!pending) {
            if (zeroConfirmMap.size > 2000) zeroConfirmMap.clear();
            zeroConfirmMap.set(key, { firstTs: obs.t });
          }
        }
        return prevVal;
      }
      if (key) zeroConfirmMap.delete(key);
      return incoming;
    };

    const likes = reconcileField(2, obs.likes, prevTuple[2]);
    const bookmarks = reconcileField(3, obs.bookmarks, prevTuple[3]);
    const reposts = reconcileField(4, obs.reposts, prevTuple[4], Boolean(obs.repostsPartial));
    return [obs.t, views, likes, bookmarks, reposts];
  }

  /**
   * Build a compact 5-tuple [t, views, likes, bookmarks, reposts] from a normalized tweet.
   * Reposts = pure retweets + quotes (matches X's native repost counter).
   * When `fallbackTuple` is supplied, missing fields inherit prior values and transient glitches are guarded.
   */
  function buildSampleTuple(tweet, nowMs = Date.now(), fallbackTuple = null) {
    const obs = buildSampleObservation(tweet, nowMs);
    if (!obs) return null;
    return reconcileSampleWithPrev(fallbackTuple, obs);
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
   * Non-destructively sanitize historical samples for display and delta calculation:
   * - Smooth historical monotonic dips in views (index 1).
   * - Repair transient sandwich drops to 0 (`prev > 0 -> 0 -> later > 0`) on likes/bookmarks/reposts.
   * - Guard unconfirmed trailing high-magnitude drops to 0 (`prev >= 2 -> 0`), while preserving
   *   genuine single drops (`1 -> 0`) and consecutively confirmed zeros (`prev -> 0 -> 0`).
   * Pure helper exported for unit testing.
   */
  function sanitizeSamples(samples) {
    if (!Array.isArray(samples) || samples.length === 0) return [];
    const cleaned = [];
    for (const s of samples) {
      if (!Array.isArray(s) || s.length < 5) continue;
      cleaned.push([
        Number(s[0]) || 0,
        Math.max(0, Math.trunc(Number(s[1]) || 0)),
        Math.max(0, Math.trunc(Number(s[2]) || 0)),
        Math.max(0, Math.trunc(Number(s[3]) || 0)),
        Math.max(0, Math.trunc(Number(s[4]) || 0))
      ]);
    }
    if (cleaned.length <= 1) return cleaned;

    for (let i = 1; i < cleaned.length; i++) {
      if (cleaned[i][1] < cleaned[i - 1][1]) {
        cleaned[i][1] = cleaned[i - 1][1];
      }
    }

    for (const idx of [2, 3, 4]) {
      for (let i = 1; i < cleaned.length; i++) {
        const prev = cleaned[i - 1][idx];
        const curr = cleaned[i][idx];
        if (curr === 0 && prev > 0) {
          let hasLaterPositive = false;
          for (let j = i + 1; j < cleaned.length; j++) {
            if (cleaned[j][idx] > 0) {
              hasLaterPositive = true;
              break;
            }
          }
          if (hasLaterPositive || (i === cleaned.length - 1 && prev >= 2)) {
            cleaned[i][idx] = prev;
          }
        }
      }
    }

    return cleaned;
  }

  /**
   * Pick the most recent historical snapshot at least `anchorGapMs` older than `current`
   * (no upper time cap, so overnight gaps anchor to the last pre-sleep snapshot instead of
   * falling back to `series[0]`). Falls back to `series[0]` only when all snapshots are newer.
   * Pure helper exported for unit testing.
   */
  function selectAnchorSample(series, current, anchorGapMs = DEFAULT_ANCHOR_GAP_MS) {
    if (!Array.isArray(series) || series.length === 0) return null;
    const refCurrent = current || series[series.length - 1];
    const gapThreshold =
      Number.isFinite(anchorGapMs) && anchorGapMs > 0
        ? anchorGapMs
        : DEFAULT_ANCHOR_GAP_MS;

    const searchStart =
      series.length > 1 && series[series.length - 1][0] >= refCurrent[0]
        ? series.length - 2
        : series.length - 1;

    for (let i = searchStart; i >= 0; i--) {
      const dt = refCurrent[0] - series[i][0];
      if (dt >= gapThreshold) {
        return {
          ref: series[i],
          refIndex: i,
          isFallbackFirst: false,
          isAnchorFirst: i === 0
        };
      }
    }

    return {
      ref: series[0],
      refIndex: 0,
      isFallbackFirst: true,
      isAnchorFirst: true
    };
  }

  /**
   * Compute 4-metric growth delta (Views, Likes, Bookmarks, Reposts) relative to
   * the most recent snapshot at least `anchorGapMs` ago (default 60m), falling back to earliest baseline.
   * Also returns full-cycle totals relative to `series[0]` for tooltip and popover secondary context.
   * Pure helper exported for unit testing.
   */
  function computeTrafficDelta(samples, liveTuple, nowMs = Date.now(), opts = {}) {
    const cleanStored = sanitizeSamples(samples);
    if (cleanStored.length === 0) return null;

    const latestStored = cleanStored[cleanStored.length - 1];
    let cleanLive = null;
    if (Array.isArray(liveTuple) && liveTuple.length >= 5 && liveTuple[0] >= latestStored[0]) {
      const lv = Math.max(latestStored[1], Math.max(0, Math.trunc(Number(liveTuple[1]) || 0)));
      const cleanMetric = (idx) => {
        const raw = Math.max(0, Math.trunc(Number(liveTuple[idx]) || 0));
        return raw === 0 && latestStored[idx] >= 2 ? latestStored[idx] : raw;
      };
      cleanLive = [
        Number(liveTuple[0]) || latestStored[0],
        lv,
        cleanMetric(2),
        cleanMetric(3),
        cleanMetric(4)
      ];
    }

    const current = cleanLive || latestStored;

    // Combine sanitized stored history with current live point for chart display if newer & changed
    const series =
      cleanLive &&
      cleanLive[0] - latestStored[0] >= MIN_SPIKE_INTERVAL_MS &&
      (cleanLive[1] !== latestStored[1] ||
        cleanLive[2] !== latestStored[2] ||
        cleanLive[3] !== latestStored[3] ||
        cleanLive[4] !== latestStored[4])
        ? [...cleanStored, cleanLive]
        : cleanStored.slice();

    const anchorGapMs =
      opts && Number.isFinite(opts.anchorGapMs) && opts.anchorGapMs > 0
        ? opts.anchorGapMs
        : DEFAULT_ANCHOR_GAP_MS;
    const anchorInfo = selectAnchorSample(series, current, anchorGapMs);
    const ref = anchorInfo.ref;
    const refIndex = anchorInfo.refIndex;
    const first = series[0];

    const elapsedMs = Math.max(0, current[0] - ref[0]);
    const dv = Math.max(0, current[1] - ref[1]);
    const dl = current[2] - ref[2];
    const db = current[3] - ref[3];
    const dr = current[4] - ref[4];
    const hasGrowth = elapsedMs >= MIN_SPIKE_INTERVAL_MS && (dv > 0 || dl > 0 || db > 0 || dr > 0);
    const viewsPerHour = elapsedMs >= MIN_SPIKE_INTERVAL_MS
      ? Math.round((dv / elapsedMs) * 3600000)
      : null;

    const totalElapsedMs = Math.max(0, current[0] - first[0]);
    const totalDv = Math.max(0, current[1] - first[1]);
    const totalDl = current[2] - first[2];
    const totalDb = current[3] - first[3];
    const totalDr = current[4] - first[4];
    const totalViewsPerHour = totalElapsedMs >= MIN_SPIKE_INTERVAL_MS
      ? Math.round((totalDv / totalElapsedMs) * 3600000)
      : null;

    return {
      ref,
      refIndex,
      first,
      current,
      isFallbackFirst: anchorInfo.isFallbackFirst,
      isAnchorFirst: anchorInfo.isAnchorFirst,
      anchorGapMs,
      elapsedMs,
      spanLabel: formatElapsedSpan(elapsedMs),
      dv,
      dl,
      db,
      dr,
      viewsPerHour,
      totalElapsedMs,
      totalSpanLabel: formatElapsedSpan(totalElapsedMs),
      totalDv,
      totalDl,
      totalDb,
      totalDr,
      totalViewsPerHour,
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
    /** @type {Map<string, ReturnType<typeof buildSampleObservation>>} */
    const pendingObs = new Map();
    /** @type {Map<string, { firstTs: number }>} */
    const zeroConfirmMap = new Map();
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
      const obs = buildSampleObservation(tweet, nowMs);
      if (!obs) return;
      const id = String(tweet.id);
      const prevObs = pendingObs.get(id);
      pendingObs.set(id, prevObs ? mergePendingObservation(prevObs, obs) : obs);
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
          for (const [id, obs] of batch) {
            const existing = memCache.get(id);
            if (!existing) {
              const tuple = reconcileSampleWithPrev(null, obs, { zeroConfirmMap, tweetId: id });
              setMem(id, { id, day: toDayKey(tuple[0]), updatedAt: tuple[0], samples: [tuple] });
            } else {
              const last = existing.samples[existing.samples.length - 1];
              const tuple = reconcileSampleWithPrev(last, obs, { zeroConfirmMap, tweetId: id });
              existing.updatedAt = tuple[0];
              existing.day = toDayKey(tuple[0]);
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

          for (const [id, obs] of batch) {
            const getReq = store.get(id);
            getReq.onsuccess = () => {
              const prev = getReq.result;
              let next;
              if (!prev || !Array.isArray(prev.samples) || prev.samples.length === 0) {
                const tuple = reconcileSampleWithPrev(null, obs, { zeroConfirmMap, tweetId: id });
                next = {
                  id,
                  day: toDayKey(tuple[0]),
                  updatedAt: tuple[0],
                  samples: [tuple]
                };
              } else {
                const last = prev.samples[prev.samples.length - 1];
                const tuple = reconcileSampleWithPrev(last, obs, { zeroConfirmMap, tweetId: id });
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
      zeroConfirmMap.clear();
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
    DEFAULT_ANCHOR_GAP_MS,
    ZERO_DROP_CONFIRM_MS,
    createTrafficDB,
    buildSampleObservation,
    mergePendingObservation,
    reconcileSampleWithPrev,
    buildSampleTuple,
    sanitizeSamples,
    selectAnchorSample,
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
