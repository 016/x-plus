(() => {
  'use strict';

  const ns = globalThis.__XPlusNS;
  if (!ns || !ns.constants || !ns.i18n) return;

  const {
    VERSION,
    STORAGE_KEY,
    VERSION_CACHE_KEY,
    LINKS,
    DEFAULT_CONFIG,
    sanitizeConfig
  } = ns.constants;
  const { createTranslator } = ns.i18n;
  const versionCheck = ns.versionCheck || null;

  let config = sanitizeConfig(DEFAULT_CONFIG);
  let lastStats = null;
  let lastTrafficStats = null;
  let lastRpcError = null;
  let lastUpdateResult = null;
  let checkingUpdate = false;
  let activeTabId = null;
  let currentUiTab = 'metrics';
  let statusFlashTimer = null;
  let statusFlashText = '';

  const inputs = document.querySelectorAll('[data-k]');
  const depRows = document.querySelectorAll('[data-dep]');
  const pauseableEls = document.querySelectorAll('[data-pauseable="1"]');
  const tabBtns = Array.from(document.querySelectorAll('[data-tab]'));
  const tabPanels = Array.from(document.querySelectorAll('[data-panel]'));

  const langBtn = document.getElementById('lang-btn');
  const resetBtn = document.getElementById('reset-btn');
  const copyLogBtn = document.getElementById('copy-log-btn');
  const refreshBtn = document.getElementById('refresh-btn');
  const diagCopyBtn = document.getElementById('diag-copy-btn');
  const diagRefreshBtn = document.getElementById('diag-refresh-btn');
  const exportCsvBtn = document.getElementById('export-csv-btn');
  const exportJsonBtn = document.getElementById('export-json-btn');
  const exportSummary = document.getElementById('export-summary');
  const trafficCacheMeta = document.getElementById('traffic-cache-meta');
  const trafficClearBtn = document.getElementById('traffic-clear-btn');
  const statusBar = document.getElementById('status-bar');
  const statusLabel = document.getElementById('status-label');
  const statusMetrics = document.getElementById('status-metrics');
  const versionBadge = document.getElementById('version-badge');
  const headerUpdatePill = document.getElementById('header-update-pill');
  const tabAboutDot = document.getElementById('tab-about-dot');
  const updateCard = document.getElementById('update-card');
  const verCurrent = document.getElementById('ver-current');
  const verLatest = document.getElementById('ver-latest');
  const updateStatusText = document.getElementById('update-status-text');
  const updateCheckedAge = document.getElementById('update-checked-age');
  const checkUpdateBtn = document.getElementById('check-update-btn');
  const downloadUpdateLink = document.getElementById('download-update-link');
  const issueWithLogBtn = document.getElementById('issue-with-log-btn');

  const footerLinkWeb = document.getElementById('footer-link-web');
  const footerLinkX = document.getElementById('footer-link-x');
  const footerLinkGithub = document.getElementById('footer-link-github');
  const footerLinkIssues = document.getElementById('footer-link-issues');

  if (versionBadge) versionBadge.textContent = `v${VERSION}`;
  if (verCurrent) verCurrent.textContent = `v${VERSION}`;

  function getTranslator() {
    return createTranslator(config.language);
  }

  function setActiveUiTab(tabKey, focusTab = false) {
    const valid = tabBtns.some((b) => b.getAttribute('data-tab') === tabKey);
    const nextTab = valid ? tabKey : 'metrics';
    currentUiTab = nextTab;

    for (const btn of tabBtns) {
      const isSelected = btn.getAttribute('data-tab') === nextTab;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      btn.setAttribute('tabindex', isSelected ? '0' : '-1');
      if (isSelected && focusTab) btn.focus();
    }

    for (const panel of tabPanels) {
      const isMatch = panel.getAttribute('data-panel') === nextTab;
      panel.hidden = !isMatch;
      panel.classList.toggle('is-active', isMatch);
    }
  }

  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      setActiveUiTab(btn.getAttribute('data-tab'));
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = tabBtns[(idx + 1) % tabBtns.length];
        setActiveUiTab(next.getAttribute('data-tab'), true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = tabBtns[(idx - 1 + tabBtns.length) % tabBtns.length];
        setActiveUiTab(prev.getAttribute('data-tab'), true);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActiveUiTab(tabBtns[0].getAttribute('data-tab'), true);
      } else if (e.key === 'End') {
        e.preventDefault();
        setActiveUiTab(tabBtns[tabBtns.length - 1].getAttribute('data-tab'), true);
      }
    });
  });

  if (headerUpdatePill) {
    headerUpdatePill.addEventListener('click', () => {
      setActiveUiTab('about', true);
    });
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
    if (copyLogBtn) copyLogBtn.title = tr.t('copyLogTitle');
    if (refreshBtn) refreshBtn.title = tr.t('refreshTitle');

    if (footerLinkWeb) footerLinkWeb.title = tr.t('footerLinkWeb');
    if (footerLinkX) footerLinkX.title = tr.t('footerLinkX');
    if (footerLinkGithub) footerLinkGithub.title = tr.t('footerLinkGithub');
    if (footerLinkIssues) footerLinkIssues.title = tr.t('footerLinkIssues');

    renderStatusBar();
    renderTrafficCacheRow();
    renderVersionCard();
  }

  function renderTrafficCacheRow() {
    if (!trafficCacheMeta || !trafficClearBtn) return;
    const tr = getTranslator();
    if (!lastTrafficStats || !lastTrafficStats.tweetCount) {
      trafficCacheMeta.textContent = tr.t('trafficCacheEmpty');
      trafficClearBtn.disabled = true;
      return;
    }
    trafficCacheMeta.textContent = tr.t('trafficCacheSummary', {
      tweets: lastTrafficStats.tweetCount,
      samples: lastTrafficStats.sampleCount || 0,
      size: lastTrafficStats.estimatedSize || '0 B'
    });
    trafficClearBtn.disabled = false;
  }

  function renderVersionCard() {
    const tr = getTranslator();
    if (!updateCard || !verLatest || !updateStatusText) return;

    if (checkingUpdate) {
      updateCard.setAttribute('data-status', 'checking');
      updateStatusText.textContent = tr.t('verChecking');
      if (checkUpdateBtn) checkUpdateBtn.disabled = true;
      return;
    }

    if (checkUpdateBtn) checkUpdateBtn.disabled = false;

    if (!lastUpdateResult) {
      updateCard.setAttribute('data-status', 'idle');
      verLatest.textContent = '—';
      updateStatusText.textContent = tr.t('verChecking');
      if (updateCheckedAge) updateCheckedAge.textContent = '';
      if (downloadUpdateLink) downloadUpdateLink.hidden = true;
      if (headerUpdatePill) headerUpdatePill.hidden = true;
      if (tabAboutDot) tabAboutDot.hidden = true;
      return;
    }

    const latest = lastUpdateResult.latestVersion;
    verLatest.textContent = latest ? `v${latest}` : '—';

    if (updateCheckedAge) {
      if (typeof lastUpdateResult.checkedAt === 'number' && versionCheck) {
        const ageLabel = versionCheck.formatRelativeAge(Date.now() - lastUpdateResult.checkedAt, tr.lang);
        updateCheckedAge.textContent = ageLabel
          ? tr.t('verCheckedAgo', { time: ageLabel })
          : tr.t('verCheckedJustNow');
      } else {
        updateCheckedAge.textContent = '';
      }
    }

    if (lastUpdateResult.hasUpdate && latest) {
      updateCard.setAttribute('data-status', 'available');
      updateStatusText.textContent = tr.t('verAvailable', { latest });
      if (downloadUpdateLink) {
        downloadUpdateLink.href = lastUpdateResult.releaseUrl || (LINKS && LINKS.releases) || 'https://github.com/016/x-plus/releases';
        downloadUpdateLink.textContent = tr.t('verDownloadBtn', { latest });
        downloadUpdateLink.hidden = false;
      }
      if (headerUpdatePill) {
        headerUpdatePill.hidden = false;
        headerUpdatePill.title = tr.t('updateBadgeTitle', { latest });
      }
      if (tabAboutDot) tabAboutDot.hidden = false;
      return;
    }

    if (headerUpdatePill) headerUpdatePill.hidden = true;
    if (tabAboutDot) tabAboutDot.hidden = true;
    if (downloadUpdateLink) downloadUpdateLink.hidden = true;

    if (lastUpdateResult.ok) {
      updateCard.setAttribute('data-status', 'latest');
      updateStatusText.textContent = tr.t('verUpToDate');
    } else {
      updateCard.setAttribute('data-status', 'error');
      updateStatusText.textContent = tr.t('verCheckFailed');
    }
  }

  function readVersionCache() {
    return new Promise((resolve) => {
      if (!chrome.storage || !chrome.storage.local || !VERSION_CACHE_KEY) {
        resolve(null);
        return;
      }
      chrome.storage.local.get({ [VERSION_CACHE_KEY]: null }, (res) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        resolve(res ? res[VERSION_CACHE_KEY] : null);
      });
    });
  }

  function writeVersionCache(record) {
    return new Promise((resolve) => {
      if (!chrome.storage || !chrome.storage.local || !VERSION_CACHE_KEY) {
        resolve();
        return;
      }
      chrome.storage.local.set({ [VERSION_CACHE_KEY]: record }, () => resolve());
    });
  }

  async function runVersionCheck(force = false) {
    if (!versionCheck || checkingUpdate) return;
    checkingUpdate = true;
    renderVersionCard();

    try {
      lastUpdateResult = await versionCheck.checkForUpdates({
        currentVersion: VERSION,
        force,
        storageGet: readVersionCache,
        storageSet: writeVersionCache,
        urls: LINKS
          ? {
              releaseApi: LINKS.releaseApi,
              rawManifest: LINKS.rawManifest,
              releasesPage: LINKS.releases
            }
          : undefined
      });
    } catch (_) {
      lastUpdateResult = {
        ok: false,
        currentVersion: VERSION,
        latestVersion: null,
        hasUpdate: false
      };
    } finally {
      checkingUpdate = false;
      renderVersionCard();
    }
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

    pauseableEls.forEach((el) => {
      el.classList.toggle('is-paused', !config.enabled);
    });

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
      statusMetrics.textContent =
        statusFlashText ||
        (lastRpcError ? tr.t('statusBridgeError', { error: lastRpcError }) : '');
      if (copyLogBtn) copyLogBtn.hidden = true;
      if (refreshBtn) refreshBtn.hidden = true;
      if (diagCopyBtn) diagCopyBtn.disabled = true;
      if (diagRefreshBtn) diagRefreshBtn.disabled = true;
      if (exportCsvBtn) exportCsvBtn.disabled = true;
      if (exportJsonBtn) exportJsonBtn.disabled = true;
      if (exportSummary) exportSummary.textContent = tr.t('exportSummaryEmpty');
      return;
    }

    if (!config.enabled) {
      statusBar.setAttribute('data-state', 'paused');
      statusLabel.textContent = tr.t('statusPaused');
    } else {
      statusBar.setAttribute('data-state', 'active');
      statusLabel.textContent = tr.t('statusActive');
    }

    const tweetCount = lastStats.tweetCount || 0;
    const userCount = lastStats.userCount || 0;
    statusMetrics.textContent =
      statusFlashText ||
      tr.t('statusMetrics', { tweets: tweetCount, users: userCount });

    if (copyLogBtn) copyLogBtn.hidden = false;
    if (refreshBtn) refreshBtn.hidden = false;
    if (diagCopyBtn) diagCopyBtn.disabled = false;
    if (diagRefreshBtn) diagRefreshBtn.disabled = false;

    const canExport = tweetCount > 0;
    if (exportCsvBtn) exportCsvBtn.disabled = !canExport;
    if (exportJsonBtn) exportJsonBtn.disabled = !canExport;
    if (exportSummary) {
      exportSummary.textContent = canExport
        ? tr.t('exportSummaryReady', { count: tweetCount })
        : tr.t('exportSummaryEmpty');
    }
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
          : (key === 'trafficRetentionHours' || key === 'trafficAnchorMinutes' ? Number(el.value) : el.value);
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
      const tr = getTranslator();
      persistConfig({ ...DEFAULT_CONFIG, language: config.language });
      flashStatusMessage(tr.t('resetDone'), true);
    });
  }

  if (checkUpdateBtn) {
    checkUpdateBtn.addEventListener('click', () => {
      runVersionCheck(true);
    });
  }

  function flashStatusMessage(text, isSuccess = true) {
    if (statusFlashTimer) clearTimeout(statusFlashTimer);
    statusFlashText = text;
    if (copyLogBtn) copyLogBtn.classList.toggle('is-success', isSuccess);
    renderStatusBar();
    statusFlashTimer = setTimeout(() => {
      statusFlashText = '';
      if (copyLogBtn) copyLogBtn.classList.remove('is-success');
      renderStatusBar();
    }, 2000);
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

  function copyDiagnosticReport() {
    return new Promise((resolve) => {
      if (typeof activeTabId !== 'number' || !lastStats) {
        resolve(false);
        return;
      }
      chrome.tabs.sendMessage(
        activeTabId,
        { type: 'xplus:export-report', payload: { format: 'markdown' } },
        async (resp) => {
          if (chrome.runtime && chrome.runtime.lastError) {
            resolve(false);
            return;
          }
          const content = resp && resp.ok && resp.data && resp.data.content;
          if (!content) {
            resolve(false);
            return;
          }
          const ok = await writeClipboard(content);
          resolve(ok);
        }
      );
    });
  }

  async function handleCopyReportClick() {
    const tr = getTranslator();
    const ok = await copyDiagnosticReport();
    flashStatusMessage(ok ? tr.t('copyLogSuccess') : tr.t('copyLogFailed'), ok);
  }

  if (copyLogBtn) copyLogBtn.addEventListener('click', handleCopyReportClick);
  if (diagCopyBtn) diagCopyBtn.addEventListener('click', handleCopyReportClick);

  function handleRefreshClick() {
    if (typeof activeTabId === 'number') {
      queryActiveTab('xplus:refresh');
    }
  }

  if (refreshBtn) refreshBtn.addEventListener('click', handleRefreshClick);
  if (diagRefreshBtn) diagRefreshBtn.addEventListener('click', handleRefreshClick);

  function openExternalUrl(url) {
    if (chrome.tabs && typeof chrome.tabs.create === 'function') {
      chrome.tabs.create({ url });
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  if (issueWithLogBtn) {
    issueWithLogBtn.addEventListener('click', async () => {
      const tr = getTranslator();
      const issueUrl = (LINKS && LINKS.issues) || 'https://github.com/016/x-plus/issues';
      const copied = await copyDiagnosticReport();
      if (copied) {
        flashStatusMessage(tr.t('issueCopiedOpening'), true);
      }
      setTimeout(() => openExternalUrl(issueUrl), copied ? 260 : 0);
    });
  }

  // Boot sequence
  setActiveUiTab(currentUiTab);
  chrome.storage.sync.get({ [STORAGE_KEY]: DEFAULT_CONFIG }, (res) => {
    config = sanitizeConfig(res ? res[STORAGE_KEY] : DEFAULT_CONFIG);
    syncControls();
    queryActiveTab('xplus:get-stats');
    runVersionCheck(false);
  });
})();
