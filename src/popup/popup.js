(() => {
  'use strict';

  const ns = globalThis.__XPlusNS;
  if (!ns || !ns.constants || !ns.i18n) return;

  const { VERSION, STORAGE_KEY, DEFAULT_CONFIG, sanitizeConfig } = ns.constants;
  const { createTranslator } = ns.i18n;

  let config = sanitizeConfig(DEFAULT_CONFIG);
  let lastStats = null;
  let lastRpcError = null;
  let activeTabId = null;

  const inputs = document.querySelectorAll('[data-k]');
  const depRows = document.querySelectorAll('[data-dep]');
  const settingsContainer = document.getElementById('settings-container');
  const langBtn = document.getElementById('lang-btn');
  const resetBtn = document.getElementById('reset-btn');
  const refreshBtn = document.getElementById('refresh-btn');
  const statusBar = document.getElementById('status-bar');
  const statusLabel = document.getElementById('status-label');
  const statusMetrics = document.getElementById('status-metrics');
  const versionBadge = document.getElementById('version-badge');

  if (versionBadge) {
    versionBadge.textContent = `v${VERSION}`;
  }

  function getTranslator() {
    return createTranslator(config.language);
  }

  function applyI18n() {
    const tr = getTranslator();
    document.documentElement.lang = tr.lang === 'zh' ? 'zh-CN' : 'en';

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = tr.t(key);
    });

    if (langBtn) {
      langBtn.textContent = tr.lang === 'zh' ? 'EN' : '中';
      langBtn.title = tr.lang === 'zh' ? 'Switch to English' : '切换为中文';
    }

    renderStatusBar();
  }

  function syncControls() {
    inputs.forEach((el) => {
      const key = el.getAttribute('data-k');
      if (!key) return;
      if (el.type === 'checkbox') {
        el.checked = Boolean(config[key]);
      } else {
        el.value = String(config[key]);
      }
    });

    if (settingsContainer) {
      settingsContainer.classList.toggle('is-paused', !config.enabled);
    }

    depRows.forEach((row) => {
      const depKey = row.getAttribute('data-dep');
      if (!depKey) return;
      row.classList.toggle('is-disabled', !config[depKey]);
    });

    applyI18n();
  }

  function renderStatusBar() {
    const tr = getTranslator();
    if (!statusBar || !statusLabel || !statusMetrics) return;

    if (!lastStats) {
      statusBar.setAttribute('data-state', 'inactive');
      statusLabel.textContent = tr.t('statusInactive');
      statusMetrics.textContent = lastRpcError
        ? tr.t('statusBridgeError', { error: lastRpcError })
        : '';
      if (refreshBtn) refreshBtn.hidden = true;
      return;
    }

    if (!config.enabled) {
      statusBar.setAttribute('data-state', 'paused');
      statusLabel.textContent = tr.t('statusPaused');
    } else {
      statusBar.setAttribute('data-state', 'active');
      statusLabel.textContent = tr.t('statusActive');
    }

    statusMetrics.textContent = tr.t('statusMetrics', {
      tweets: lastStats.tweetCount || 0,
      users: lastStats.userCount || 0
    });
    if (refreshBtn) refreshBtn.hidden = false;
  }

  function persistConfig(next) {
    config = sanitizeConfig(next);
    syncControls();
    chrome.storage.sync.set({ [STORAGE_KEY]: config });
  }

  function queryActiveTab(messageType) {
    if (!chrome.tabs || typeof chrome.tabs.query !== 'function') return;
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (chrome.runtime && chrome.runtime.lastError) return;
      const tab = tabs && tabs[0];
      if (!tab || typeof tab.id !== 'number') {
        lastStats = null;
        renderStatusBar();
        return;
      }
      activeTabId = tab.id;
      chrome.tabs.sendMessage(tab.id, { type: messageType }, (resp) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          lastStats = null;
          lastRpcError = null;
          renderStatusBar();
          return;
        }
        if (resp && resp.ok && resp.data) {
          lastStats = resp.data;
          lastRpcError = null;
        } else {
          lastStats = null;
          lastRpcError = (resp && resp.error) || 'no_response';
        }
        renderStatusBar();
      });
    });
  }

  inputs.forEach((el) => {
    el.addEventListener('change', () => {
      const key = el.getAttribute('data-k');
      if (!key) return;
      const value = el.type === 'checkbox' ? el.checked : el.value;
      persistConfig({ ...config, [key]: value });
    });
  });

  if (langBtn) {
    langBtn.addEventListener('click', () => {
      const currentEffective = getTranslator().lang;
      const nextLang = currentEffective === 'zh' ? 'en' : 'zh';
      persistConfig({ ...config, language: nextLang });
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      persistConfig({ ...DEFAULT_CONFIG, language: config.language });
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      if (typeof activeTabId === 'number') {
        queryActiveTab('xplus:refresh');
      }
    });
  }

  chrome.storage.sync.get({ [STORAGE_KEY]: DEFAULT_CONFIG }, (res) => {
    config = sanitizeConfig(res ? res[STORAGE_KEY] : DEFAULT_CONFIG);
    syncControls();
    queryActiveTab('xplus:get-stats');
  });
})();
