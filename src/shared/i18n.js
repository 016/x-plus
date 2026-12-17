(() => {
  'use strict';

  const MESSAGES = Object.freeze({
    en: Object.freeze({
      subtitle: 'Open Enhancement Hub for X',
      statusActive: 'Active on X',
      statusPaused: 'Paused',
      statusInactive: 'Open or refresh x.com tab',
      statusBridgeError: 'Waiting for page script ({error}) — try refreshing',
      statusMetrics: '{tweets} posts · {users} authors cached',
      copyLogTitle: 'Copy diagnostic report (Markdown)',
      copyLogSuccess: 'Diagnostic report copied!',
      copyLogFailed: 'Copy failed',
      refreshTitle: 'Refresh page scan',
      sectionCore: 'Timeline Metrics',
      sectionMeta: 'Post Metadata',
      showViews: 'Restore View Counts',
      showViewsDesc: 'Show timeline views & click for analytics',
      viewsLayout: 'Views Alignment',
      layoutEqual: '4-Column Equal (Native)',
      layoutLeft: 'Before Reply (Left)',
      layoutRight: 'Compact Right',
      showBookmarks: 'Show Bookmark Counts',
      showBookmarksDesc: 'Inline count beside native bookmark button',
      hideZeroBookmarks: 'Hide Zero Bookmarks',
      hideZeroBookmarksDesc: 'Match X native behavior when count is 0',
      showEngagementRate: 'Inline Engagement Rate (ER%)',
      showEngagementRateDesc: 'Always available on Views hover tooltip',
      showSource: 'Show Client Source',
      showSourceDesc: 'Display posting client when provided by X',
      showFlags: 'Show Edit & Sensitive Flags',
      showFlagsDesc: 'Mark edited posts and sensitive flag warnings',
      resetBtn: 'Reset Defaults',
      footerBadge: 'Zero API Calls · @DPIT_HQ',
      viewsUnit: 'Views',
      bookmarksUnit: 'Bookmarks',
      erLabel: 'ER',
      editedTitle: 'Edited {count} time(s)',
      sensitiveLabel: 'Sensitive',
      sensitiveTitle: 'Marked possibly_sensitive by X'
    }),
    zh: Object.freeze({
      subtitle: 'X 开源数据增强底座',
      statusActive: '已在 X 页面运行',
      statusPaused: '已暂停增强',
      statusInactive: '请打开或刷新 x.com 页面',
      statusBridgeError: '页面脚本未就绪 ({error})，请刷新页面',
      statusMetrics: '已捕获 {tweets} 条推文 · {users} 位作者',
      copyLogTitle: '一键复制诊断日志 (Markdown)',
      copyLogSuccess: '已复制诊断报告，可直接粘贴',
      copyLogFailed: '复制失败',
      refreshTitle: '重新扫描当前页',
      sectionCore: '时间线核心指标',
      sectionMeta: '帖子元信息显影',
      showViews: '恢复曝光量 (Views)',
      showViewsDesc: '时间线原位恢复曝光数，点击直达数据面板',
      viewsLayout: '曝光槽位布局',
      layoutEqual: '四列等距 (原生)',
      layoutLeft: '置于最左侧',
      layoutRight: '靠右紧凑留距',
      showBookmarks: '显示书签收藏数',
      showBookmarksDesc: '在原生书签按钮旁显示数量并支持即时 +1/-1',
      hideZeroBookmarks: '0 收藏时隐藏数字',
      hideZeroBookmarksDesc: '与 X 原生点赞/回复一致，0 值保持留白',
      showEngagementRate: '常驻显示互动率 (ER%)',
      showEngagementRateDesc: '关闭时仍可在悬停曝光量气泡中查看精确值',
      showSource: '显示发帖客户端来源',
      showSourceDesc: '当后端下发来源字段时在时间旁显示',
      showFlags: '编辑次数与敏感限流标记',
      showFlagsDesc: '标注帖子编辑记录与 possibly_sensitive 提示',
      resetBtn: '恢复默认',
      footerBadge: '零额外请求 · @DPIT_HQ',
      viewsUnit: '次曝光',
      bookmarksUnit: '次收藏',
      erLabel: '互动率',
      editedTitle: '已编辑 {count} 次',
      sensitiveLabel: '敏感',
      sensitiveTitle: 'X 接口返回了 possibly_sensitive 敏感标记'
    })
  });

  /**
   * Resolve effective language ('en' | 'zh') from config preference and browser locale.
   * @param {'auto' | 'en' | 'zh'} pref
   * @param {string} [browserLocale]
   * @returns {'en' | 'zh'}
   */
  function resolveLanguage(pref, browserLocale) {
    if (pref === 'en' || pref === 'zh') return pref;
    const raw = browserLocale ||
      (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getUILanguage === 'function'
        ? chrome.i18n.getUILanguage()
        : (typeof navigator !== 'undefined' ? navigator.language : 'en'));
    return String(raw || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
  }

  /**
   * Look up a localized string and interpolate `{key}` placeholders.
   * @param {'en' | 'zh'} lang
   * @param {string} key
   * @param {Record<string, string | number>} [vars]
   * @returns {string}
   */
  function t(lang, key, vars) {
    const dict = MESSAGES[lang] || MESSAGES.en;
    let text = dict[key] !== undefined ? dict[key] : (MESSAGES.en[key] !== undefined ? MESSAGES.en[key] : key);
    if (vars && typeof vars === 'object') {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
      }
    }
    return text;
  }

  function createTranslator(langPref, browserLocale) {
    const lang = resolveLanguage(langPref, browserLocale);
    return {
      lang,
      t: (key, vars) => t(lang, key, vars)
    };
  }

  const exported = Object.freeze({
    MESSAGES,
    resolveLanguage,
    t,
    createTranslator
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.i18n = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
