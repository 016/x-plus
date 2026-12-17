(() => {
  'use strict';

  const ns = globalThis.__XPlusNS;
  if (!ns || !ns.constants || !ns.i18n) return;

  const { VERSION, STORAGE_KEY, DEFAULT_CONFIG, sanitizeConfig } = ns.constants;
  const { createTranslator } = ns.i18n;

  let config = sanitizeConfig(DEFAULT_CONFIG);
  let lastStats = null;
  let lastTrafficStats = null;
  let lastRpcError = null;
  let activeTabId = null;
  let copyFeedbackTimer = null;
  let copyFeedbackText = '';

  const inputs = document.querySelectorAll('[data-k]');
  const depRows = document.querySelectorAll('[data-dep]');
  const settingsContainer = document.getElementById('settings-container');
  const langBtn = document.getElementById('lang-btn');
  const resetBtn = document.getElementById('reset-btn');
  const copyLogBtn = document.getElementById('copy-log-btn');
  const refreshBtn = document.getElementById('refresh-btn');
  const exportCsvBtn = document.getElementById('export-csv-btn');
  const exportJsonBtn = document.getElementById('export-json-btn');
  const trafficCacheMeta = document.getElementById('traffic-cache-meta');
  const trafficClearBtn = document.getElementById('traffic-clear-btn');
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
    if (copyLogBtn) {
      copyLogBtn.title = tr.t('copyLogTitle');
    }
    if (refreshBtn) {
      refreshBtn.title = tr.t('refreshTitle');
    }

    renderStatusBar();
    renderTrafficCacheRow();
  }

  function renderTrafficCacheRow() {
    if (!trafficCacheMeta || !trafficClearBtn) return;
    const tr = getTranslator();
    if (!lastTrafficStats || !lastTrafficStats.tweetCount) {
      trafficCacheMeta.textContent = tr.t('trafficCacheEmpty');
      trafficClearBtn.disabled = !lastStats || !lastTrafficStats || !lastTrafficStats.tweetCount;
      return;
    }
    trafficCacheMeta.textContent = tr.t('trafficCacheSummary', {
      tweets: lastTrafficStats.tweetCount,
      samples: lastTrafficStats.sampleCount || 0,
      size: lastTrafficStats.estimatedSize || '0 B'
    });
    trafficClearBtn.disabled = false;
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
      if (copyLogBtn) copyLogBtn.hidden = true;
      if (refreshBtn) refreshBtn.hidden = true;
      if (exportCsvBtn) exportCsvBtn.disabled = true;
      if (exportJsonBtn) exportJsonBtn.disabled = true;
      return;
    }

    if (!config.enabled) {
      statusBar.setAttribute('data-state', 'paused');
      statusLabel.textContent = tr.t('statusPaused');
    } else {
      statusBar.setAttribute('data-state', 'active');
      statusLabel.textContent = tr.t('statusActive');
    }

    statusMetrics.textContent = copyFeedbackText || tr.t('statusMetrics', {
      tweets: lastStats.tweetCount || 0,
      users: lastStats.userCount || 0
    });
    if (copyLogBtn) copyLogBtn.hidden = false;
    if (refreshBtn) refreshBtn.hidden = false;
    const canExport = Boolean(lastStats.tweetCount > 0);
    if (exportCsvBtn) exportCsvBtn.disabled = !canExport;
    if (exportJsonBtn) exportJsonBtn.disabled = !canExport;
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
          lastTrafficStats = null;
          lastRpcError = null;
          renderStatusBar();
          renderTrafficCacheRow();
          return;
        }
        if (resp && resp.ok && resp.data) {
          lastStats = resp.data;
          lastRpcError = null;
          queryTrafficStats(tab.id);
        } else {
          lastStats = null;
          lastTrafficStats = null;
          lastRpcError = (resp && resp.error) || 'no_response';
        }
        renderStatusBar();
        renderTrafficCacheRow();
      });
    });
  }

  function queryTrafficStats(tabId) {
    if (!chrome.tabs || typeof chrome.tabs.sendMessage !== 'function') return;
    chrome.tabs.sendMessage(tabId, { type: 'xplus:traffic-stats' }, (resp) => {
      if (chrome.runtime && chrome.runtime.lastError) return;
      if (resp && resp.ok && resp.data) {
        lastTrafficStats = resp.data;
        renderTrafficCacheRow();
      }
    });
  }

  inputs.forEach((el) => {
    el.addEventListener('change', () => {
      const key = el.getAttribute('data-k');
      if (!key) return;
      const value =
        el.type === 'checkbox'
          ? el.checked
          : (key === 'trafficRetentionHours' ? Number(el.value) : el.value);
      persistConfig({ ...config, [key]: value });
    });
  });

  if (trafficClearBtn) {
    trafficClearBtn.addEventListener('click', () => {
      if (typeof activeTabId !== 'number') return;
      const tr = getTranslator();
      chrome.tabs.sendMessage(activeTabId, { type: 'xplus:traffic-clear' }, (resp) => {
        if (chrome.runtime && chrome.runtime.lastError) return;
        if (resp && resp.ok) {
          lastTrafficStats = { tweetCount: 0, sampleCount: 0, estimatedSize: '0 B' };
          renderTrafficCacheRow();
          flashStatusMessage(tr.t('trafficCleared'), true);
        }
      });
    });
  }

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

  function flashStatusMessage(text, isSuccess = true) {
    if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
    copyFeedbackText = text;
    if (copyLogBtn) copyLogBtn.classList.toggle('is-success', isSuccess);
    renderStatusBar();
    copyFeedbackTimer = setTimeout(() => {
      copyFeedbackText = '';
      if (copyLogBtn) copyLogBtn.classList.remove('is-success');
      renderStatusBar();
    }, 1800);
  }

  function flashCopyFeedback(ok) {
    const tr = getTranslator();
    flashStatusMessage(ok ? tr.t('copyLogSuccess') : tr.t('copyLogFailed'), ok);
  }

  function triggerBlobDownload(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      try { URL.revokeObjectURL(url); } catch (_) {}
    }, 10000);
  }

  function handleExportDataset(format) {
    if (typeof activeTabId !== 'number') return;
    const tr = getTranslator();
    chrome.tabs.sendMessage(
      activeTabId,
      { type: 'xplus:export-dataset', payload: { format } },
      (resp) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          flashStatusMessage(tr.t('exportFailed'), false);
          return;
        }
        const data = resp && resp.ok && resp.data;
        if (!data || !data.content) {
          flashStatusMessage(tr.t('exportFailed'), false);
          return;
        }
        if (!data.count) {
          flashStatusMessage(tr.t('exportEmpty'), false);
          return;
        }
        try {
          triggerBlobDownload(data.content, data.filename, data.mimeType);
          flashStatusMessage(tr.t('exportDone', { count: data.count }), true);
        } catch (_) {
          flashStatusMessage(tr.t('exportFailed'), false);
        }
      }
    );
  }

  if (exportCsvBtn) {
    exportCsvBtn.addEventListener('click', () => handleExportDataset('csv'));
  }
  if (exportJsonBtn) {
    exportJsonBtn.addEventListener('click', () => handleExportDataset('json'));
  }

  async function writeClipboard(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    } catch (_) {
      return false;
    }
  }

  if (copyLogBtn) {
    copyLogBtn.addEventListener('click', () => {
      if (typeof activeTabId !== 'number') return;
      chrome.tabs.sendMessage(
        activeTabId,
        { type: 'xplus:export-report', payload: { format: 'markdown' } },
        async (resp) => {
          if (chrome.runtime && chrome.runtime.lastError) {
            flashCopyFeedback(false);
            return;
          }
          const content = resp && resp.ok && resp.data && resp.data.content;
          if (!content) {
            flashCopyFeedback(false);
            return;
          }
          const ok = await writeClipboard(content);
          flashCopyFeedback(ok);
        }
      );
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
