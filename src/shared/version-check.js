(() => {
  'use strict';

  const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
  const DEFAULT_TIMEOUT_MS = 6000;
  const SEMVER_RE = /^v?\s*(\d+(?:\.\d+){1,3})(?:[-+].*)?$/i;

  const DEFAULT_URLS = Object.freeze({
    releaseApi: 'https://api.github.com/repos/016/x-plus/releases/latest',
    rawManifest: 'https://raw.githubusercontent.com/016/x-plus/main/manifest.json',
    releasesPage: 'https://github.com/016/x-plus/releases'
  });

  /**
   * Normalize a version tag like "v0.5.0" or "0.5.1-beta" to numeric dotted form "0.5.0".
   * Returns null if invalid.
   * @param {unknown} raw
   * @returns {string | null}
   */
  function normalizeVersion(raw) {
    if (typeof raw !== 'string') return null;
    const m = raw.trim().match(SEMVER_RE);
    return m ? m[1] : null;
  }

  /**
   * Compare two SemVer strings numerically.
   * Returns 1 if a > b, -1 if a < b, 0 if equal or invalid.
   * @param {string} a
   * @param {string} b
   * @returns {-1 | 0 | 1}
   */
  function compareSemver(a, b) {
    const na = normalizeVersion(a);
    const nb = normalizeVersion(b);
    if (!na || !nb) return 0;

    const pa = na.split('.').map(Number);
    const pb = nb.split('.').map(Number);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const va = pa[i] || 0;
      const vb = pb[i] || 0;
      if (va > vb) return 1;
      if (va < vb) return -1;
    }
    return 0;
  }

  /**
   * Fetch JSON with an AbortController timeout guard.
   */
  async function fetchJsonWithTimeout(url, fetchImpl, timeoutMs, headers) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        cache: 'no-store',
        headers: headers || {},
        signal: ctrl ? ctrl.signal : undefined
      });
      if (!res || !res.ok) {
        const err = new Error(`HTTP ${res ? res.status : 0}`);
        err.status = res ? res.status : 0;
        throw err;
      }
      return await res.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Query latest XPlus version with zero extra permissions:
   * 1. GitHub Releases API (supports CORS natively)
   * 2. Automatic fallback to raw main/manifest.json when no Release exists yet (404) or API is throttled.
   */
  async function fetchLatestVersion(opts = {}) {
    const fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!fetchImpl) throw new Error('fetch_unavailable');

    const timeoutMs = Number(opts.timeoutMs) || DEFAULT_TIMEOUT_MS;
    const urls = { ...DEFAULT_URLS, ...(opts.urls || {}) };

    // Primary: GitHub Releases latest
    try {
      const release = await fetchJsonWithTimeout(
        urls.releaseApi,
        fetchImpl,
        timeoutMs,
        { Accept: 'application/vnd.github+json' }
      );
      const ver = normalizeVersion(release && (release.tag_name || release.name));
      if (ver) {
        return {
          latestVersion: ver,
          source: 'release',
          releaseUrl: (release && typeof release.html_url === 'string' && release.html_url) || urls.releasesPage,
          publishedAt: (release && release.published_at) || null
        };
      }
    } catch (_) {
      // Fall through to raw manifest check
    }

    // Fallback: main branch manifest.json
    const manifest = await fetchJsonWithTimeout(urls.rawManifest, fetchImpl, timeoutMs);
    const manifestVer = normalizeVersion(manifest && manifest.version);
    if (!manifestVer) {
      throw new Error('invalid_manifest_version');
    }
    return {
      latestVersion: manifestVer,
      source: 'manifest',
      releaseUrl: urls.releasesPage,
      publishedAt: null
    };
  }

  /**
   * Format short relative elapsed time for "Checked X ago" display.
   * @param {number} elapsedMs
   * @param {'en' | 'zh'} lang
   */
  function formatRelativeAge(elapsedMs, lang) {
    const mins = Math.max(0, Math.floor(elapsedMs / 60000));
    if (mins < 1) return null;
    if (mins < 60) return lang === 'zh' ? `${mins} 分钟` : `${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return lang === 'zh' ? `${hours} 小时` : `${hours}h`;
    const days = Math.floor(hours / 24);
    return lang === 'zh' ? `${days} 天` : `${days}d`;
  }

  /**
   * Check for XPlus updates using a 24h local cache unless force=true.
   * Pure dependency-injected orchestrator for both Popup UI and unit tests.
   */
  async function checkForUpdates(opts = {}) {
    const currentVersion = normalizeVersion(opts.currentVersion) || '0.0.0';
    const force = Boolean(opts.force);
    const nowMs = typeof opts.nowMs === 'number' ? opts.nowMs : Date.now();
    const ttlMs = typeof opts.ttlMs === 'number' ? opts.ttlMs : DEFAULT_TTL_MS;
    const storageGet = typeof opts.storageGet === 'function' ? opts.storageGet : async () => null;
    const storageSet = typeof opts.storageSet === 'function' ? opts.storageSet : async () => {};

    let cached = null;
    try {
      cached = await storageGet();
    } catch (_) {
      cached = null;
    }

    const validCachedVer = cached && normalizeVersion(cached.latestVersion);
    const cacheFresh =
      !force &&
      Boolean(validCachedVer) &&
      typeof cached.checkedAt === 'number' &&
      nowMs - cached.checkedAt >= 0 &&
      nowMs - cached.checkedAt < ttlMs;

    if (cacheFresh) {
      return {
        ok: true,
        fromCache: true,
        currentVersion,
        latestVersion: validCachedVer,
        hasUpdate: compareSemver(validCachedVer, currentVersion) > 0,
        source: cached.source || 'cache',
        releaseUrl: cached.releaseUrl || DEFAULT_URLS.releasesPage,
        publishedAt: cached.publishedAt || null,
        checkedAt: cached.checkedAt
      };
    }

    try {
      const live = await fetchLatestVersion({
        fetchImpl: opts.fetchImpl,
        timeoutMs: opts.timeoutMs,
        urls: opts.urls
      });
      const record = {
        latestVersion: live.latestVersion,
        source: live.source,
        releaseUrl: live.releaseUrl,
        publishedAt: live.publishedAt,
        checkedAt: nowMs
      };
      try {
        await storageSet(record);
      } catch (_) {}

      return {
        ok: true,
        fromCache: false,
        currentVersion,
        latestVersion: live.latestVersion,
        hasUpdate: compareSemver(live.latestVersion, currentVersion) > 0,
        source: live.source,
        releaseUrl: live.releaseUrl,
        publishedAt: live.publishedAt,
        checkedAt: nowMs
      };
    } catch (err) {
      return {
        ok: false,
        fromCache: false,
        currentVersion,
        latestVersion: validCachedVer || null,
        hasUpdate: validCachedVer ? compareSemver(validCachedVer, currentVersion) > 0 : false,
        source: (cached && cached.source) || null,
        releaseUrl: (cached && cached.releaseUrl) || DEFAULT_URLS.releasesPage,
        publishedAt: (cached && cached.publishedAt) || null,
        checkedAt: (cached && cached.checkedAt) || null,
        error: err && err.message ? err.message : 'network_error'
      };
    }
  }

  const exported = Object.freeze({
    DEFAULT_TTL_MS,
    DEFAULT_URLS,
    normalizeVersion,
    compareSemver,
    fetchLatestVersion,
    checkForUpdates,
    formatRelativeAge
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.versionCheck = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
