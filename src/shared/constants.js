(() => {
  'use strict';

  const VERSION = '0.6.0';
  const STORAGE_KEY = 'xplus_config_v1';
  const VERSION_CACHE_KEY = 'xplus_version_cache_v1';
  const CONFIG_ATTR = 'data-xplus-cfg';
  const CONFIG_EVENT = 'xplus:config-sync';
  const RPC_MAGIC = 'xplus-rpc-v1';

  const LINKS = Object.freeze({
    repo: 'https://github.com/016/x-plus',
    issues: 'https://github.com/016/x-plus/issues',
    releases: 'https://github.com/016/x-plus/releases',
    releaseApi: 'https://api.github.com/repos/016/x-plus/releases/latest',
    rawManifest: 'https://raw.githubusercontent.com/016/x-plus/main/manifest.json',
    website: 'https://dpit.lib00.com',
    x: 'https://x.com/DPIT_HQ'
  });

  const VIEWS_LAYOUTS = Object.freeze(['equal', 'left', 'right']);
  const TRAFFIC_RETENTION_OPTIONS = Object.freeze([24, 48, 72, 168, 336, 672]);
  const TRAFFIC_ANCHOR_OPTIONS = Object.freeze([30, 60, 90, 120]);
  const LANGUAGES = Object.freeze(['auto', 'en', 'zh']);

  /** @type {Readonly<XPlusConfig>} */
  const DEFAULT_CONFIG = Object.freeze({
    enabled: true,
    language: 'auto',
    showViews: true,
    viewsLayout: 'equal',
    showBookmarks: true,
    hideZeroBookmarks: true,
    showEngagementRate: false,
    showSignals: true,
    showQuoteSplit: true,
    showCopyMarkdown: true,
    showMediaDownload: true,
    showExactTime: false,
    replaceRelativeTime: true,
    showAuthorBadge: false,
    showSource: true,
    showFlags: true,
    collapseAds: false,
    hideGrokButton: false,
    enableTrafficMonitor: true,
    trafficAnchorMinutes: 60,
    trafficRetentionHours: 48
  });

  /**
   * Merge and validate a partial user config against DEFAULT_CONFIG.
   * @param {Record<string, unknown> | null | undefined} raw
   * @returns {XPlusConfig}
   */
  function sanitizeConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_CONFIG.enabled,
      language: LANGUAGES.includes(src.language) ? src.language : DEFAULT_CONFIG.language,
      showViews: typeof src.showViews === 'boolean' ? src.showViews : DEFAULT_CONFIG.showViews,
      viewsLayout: VIEWS_LAYOUTS.includes(src.viewsLayout) ? src.viewsLayout : DEFAULT_CONFIG.viewsLayout,
      showBookmarks: typeof src.showBookmarks === 'boolean' ? src.showBookmarks : DEFAULT_CONFIG.showBookmarks,
      hideZeroBookmarks: typeof src.hideZeroBookmarks === 'boolean'
        ? src.hideZeroBookmarks
        : DEFAULT_CONFIG.hideZeroBookmarks,
      showEngagementRate: typeof src.showEngagementRate === 'boolean'
        ? src.showEngagementRate
        : DEFAULT_CONFIG.showEngagementRate,
      showSignals: typeof src.showSignals === 'boolean'
        ? src.showSignals
        : DEFAULT_CONFIG.showSignals,
      showQuoteSplit: typeof src.showQuoteSplit === 'boolean'
        ? src.showQuoteSplit
        : DEFAULT_CONFIG.showQuoteSplit,
      showCopyMarkdown: typeof src.showCopyMarkdown === 'boolean'
        ? src.showCopyMarkdown
        : DEFAULT_CONFIG.showCopyMarkdown,
      showMediaDownload: typeof src.showMediaDownload === 'boolean'
        ? src.showMediaDownload
        : DEFAULT_CONFIG.showMediaDownload,
      showExactTime: typeof src.showExactTime === 'boolean'
        ? src.showExactTime
        : DEFAULT_CONFIG.showExactTime,
      replaceRelativeTime: typeof src.replaceRelativeTime === 'boolean'
        ? src.replaceRelativeTime
        : DEFAULT_CONFIG.replaceRelativeTime,
      showAuthorBadge: typeof src.showAuthorBadge === 'boolean'
        ? src.showAuthorBadge
        : DEFAULT_CONFIG.showAuthorBadge,
      showSource: typeof src.showSource === 'boolean' ? src.showSource : DEFAULT_CONFIG.showSource,
      showFlags: typeof src.showFlags === 'boolean' ? src.showFlags : DEFAULT_CONFIG.showFlags,
      collapseAds: typeof src.collapseAds === 'boolean' ? src.collapseAds : DEFAULT_CONFIG.collapseAds,
      hideGrokButton: typeof src.hideGrokButton === 'boolean'
        ? src.hideGrokButton
        : DEFAULT_CONFIG.hideGrokButton,
      enableTrafficMonitor: typeof src.enableTrafficMonitor === 'boolean'
        ? src.enableTrafficMonitor
        : DEFAULT_CONFIG.enableTrafficMonitor,
      trafficAnchorMinutes: TRAFFIC_ANCHOR_OPTIONS.includes(Number(src.trafficAnchorMinutes))
        ? Number(src.trafficAnchorMinutes)
        : DEFAULT_CONFIG.trafficAnchorMinutes,
      trafficRetentionHours: TRAFFIC_RETENTION_OPTIONS.includes(Number(src.trafficRetentionHours))
        ? Number(src.trafficRetentionHours)
        : DEFAULT_CONFIG.trafficRetentionHours
    };
  }

  const exported = Object.freeze({
    VERSION,
    STORAGE_KEY,
    VERSION_CACHE_KEY,
    CONFIG_ATTR,
    CONFIG_EVENT,
    RPC_MAGIC,
    LINKS,
    VIEWS_LAYOUTS,
    TRAFFIC_RETENTION_OPTIONS,
    TRAFFIC_ANCHOR_OPTIONS,
    LANGUAGES,
    DEFAULT_CONFIG,
    sanitizeConfig
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.constants = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
