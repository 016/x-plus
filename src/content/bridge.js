(() => {
  'use strict';

  // Self-contained constants in ISOLATED world to avoid Chromium Issue 324096753
  // (sharing the same JS file across ISOLATED and MAIN content_scripts breaks MAIN loading).
  const STORAGE_KEY = 'xplus_config_v1';
  const CONFIG_ATTR = 'data-xplus-cfg';
  const CONFIG_EVENT = 'xplus:config-sync';
  const RPC_MAGIC = 'xplus-rpc-v1';
  const VIEWS_LAYOUTS = ['equal', 'left', 'right'];
  const TRAFFIC_RETENTION_OPTIONS = [24, 48, 72, 168, 336, 672];
  const TRAFFIC_ANCHOR_OPTIONS = [30, 60, 90, 120];
  const LANGUAGES = ['auto', 'en', 'zh'];

  const DEFAULT_CONFIG = {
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
  };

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

  let latestConfig = sanitizeConfig(DEFAULT_CONFIG);

  function writeConfigToDOM(cfg) {
    latestConfig = sanitizeConfig(cfg);
    const root = document.documentElement;
    if (!root) return false;
    root.setAttribute(CONFIG_ATTR, JSON.stringify(latestConfig));
    window.dispatchEvent(new Event(CONFIG_EVENT));
    return true;
  }

  function publishConfig(cfg) {
    if (writeConfigToDOM(cfg)) return;
    const onReady = () => {
      writeConfigToDOM(latestConfig);
    };
    document.addEventListener('DOMContentLoaded', onReady, { once: true });
  }

  // 1. Initial sync from chrome.storage.sync
  chrome.storage.sync.get({ [STORAGE_KEY]: DEFAULT_CONFIG }, (res) => {
    if (chrome.runtime && chrome.runtime.lastError) {
      publishConfig(DEFAULT_CONFIG);
      return;
    }
    publishConfig(res ? res[STORAGE_KEY] : DEFAULT_CONFIG);
  });

  // 2. Live config updates from Popup / other synced devices
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes[STORAGE_KEY]) {
      publishConfig(changes[STORAGE_KEY].newValue);
    }
  });

  // 3. Bidirectional RPC bridge: Popup <-> ISOLATED <-> MAIN (zero extra permissions)
  let rpcSeq = 0;
  const pendingRpc = new Map();

  function callMainWorld(type, payload, timeoutMs = 1500) {
    return new Promise((resolve) => {
      const id = `xprpc_${Date.now()}_${++rpcSeq}`;
      const timer = setTimeout(() => {
        pendingRpc.delete(id);
        resolve({ ok: false, error: 'timeout' });
      }, timeoutMs);

      pendingRpc.set(id, (resp) => {
        clearTimeout(timer);
        pendingRpc.delete(id);
        resolve(resp);
      });

      window.postMessage(
        {
          __xplus: RPC_MAGIC,
          dir: 'iso->main',
          id,
          type,
          payload: payload || null
        },
        '*'
      );
    });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.__xplus !== RPC_MAGIC || msg.dir !== 'main->iso') return;

    if (msg.id && pendingRpc.has(msg.id)) {
      const resolver = pendingRpc.get(msg.id);
      resolver({
        ok: Boolean(msg.ok),
        data: msg.data,
        error: msg.error
      });
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;

    if (message.type === 'xplus:get-stats') {
      callMainWorld('get-stats').then(sendResponse);
      return true;
    }
    if (message.type === 'xplus:refresh') {
      callMainWorld('refresh').then(sendResponse);
      return true;
    }
    if (message.type === 'xplus:export-report') {
      callMainWorld('export-report', message.payload).then(sendResponse);
      return true;
    }
    if (message.type === 'xplus:export-dataset') {
      callMainWorld('export-dataset', message.payload).then(sendResponse);
      return true;
    }
    if (message.type === 'xplus:traffic-stats') {
      callMainWorld('traffic-stats').then(sendResponse);
      return true;
    }
    if (message.type === 'xplus:traffic-clear') {
      callMainWorld('traffic-clear').then(sendResponse);
      return true;
    }
    return false;
  });
})();
