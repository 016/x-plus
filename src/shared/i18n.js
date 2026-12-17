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
      sectionTraffic: 'Local Traffic Monitor',
      sectionSignals: 'Signals & Workflow',
      sectionMeta: 'Post Metadata',
      sectionDeclutter: 'Feed Declutter',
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
      showSignals: 'High-Save & Breakout Signals',
      showSignalsDesc: 'Highlight BM/Like ≥ 30% & Views/Followers ≥ 5x',
      showQuoteSplit: 'Quote vs Repost Split',
      showQuoteSplitDesc: 'Show quote count beside repost & split tooltip',
      showCopyMarkdown: 'One-Click Copy Markdown',
      showCopyMarkdownDesc: 'Copy full note text, metrics & orig media links',
      showMediaDownload: 'Lossless Media Download',
      showMediaDownloadDesc: 'Download orig photos & HD MP4 (zero extra perms)',
      showExactTime: 'Show Exact Timestamp',
      showExactTimeDesc: 'Display exact post time (MM-DD HH:mm)',
      replaceRelativeTime: 'Replace Native Relative Time',
      replaceRelativeTimeDesc: 'Hide X relative time to avoid duplicate timestamps',
      showAuthorBadge: 'Author Followers & New-Account Tag',
      showAuthorBadgeDesc: 'Show follower tier & highlight accounts < 180d old',
      showSource: 'Show Client Source',
      showSourceDesc: 'Display posting client when provided by X',
      showFlags: 'Show Edit & Sensitive Flags',
      showFlagsDesc: 'Mark edited posts and sensitive flag warnings',
      collapseAds: 'Soft-Collapse Promoted Ads',
      collapseAdsDesc: 'Collapse Ad cards into a slim bar (click to expand)',
      hideGrokButton: 'Hide Action-Bar Grok Icon',
      hideGrokButtonDesc: 'Free up horizontal space beside Bookmark & Share',
      enableTrafficMonitor: 'Track Post Growth Locally',
      enableTrafficMonitorDesc: 'Record Views, Likes, Bookmarks & Reposts in IndexedDB',
      trafficRetention: 'Retention Window',
      ret24h: '24 Hours',
      ret48h: '48 Hours (Default)',
      ret72h: '3 Days (72h)',
      ret7d: '7 Days',
      ret14d: '14 Days',
      ret28d: '28 Days',
      trafficCacheSummary: '{tweets} posts · {samples} pts (~{size})',
      trafficCacheEmpty: 'No local snapshots recorded yet',
      trafficClearBtn: 'Clear Cache',
      trafficCleared: 'Traffic cache cleared',
      trafficPopoverTitle: 'Traffic Growth',
      trafficWindowMeta: 'Past {span} · {count} pts',
      trafficRateViews: '~{rate}/h',
      trafficMetricViews: 'Views',
      trafficMetricLikes: 'Likes',
      trafficMetricBookmarks: 'Bookmarks',
      trafficMetricReposts: 'Reposts',
      trafficColTime: 'Time',
      trafficBaseline: 'base',
      trafficDeltaTip: '+{delta} over past {span} — hover or click for trend',
      exportCsvBtn: 'Export CSV',
      exportJsonBtn: 'Export JSON',
      exportDone: 'Exported {count} posts',
      exportEmpty: 'No captured posts yet',
      exportFailed: 'Export failed',
      resetBtn: 'Reset Defaults',
      footerBadge: 'Zero API Calls · @DPIT_HQ',
      viewsUnit: 'Views',
      bookmarksUnit: 'Bookmarks',
      erLabel: 'ER',
      editedTitle: 'Edited {count} time(s)',
      sensitiveLabel: 'Sensitive',
      sensitiveTitle: 'Marked possibly_sensitive by X',
      signalSaveTitle: 'High-save ratio: {pct}% ({bookmarks} bookmarks / {likes} likes)',
      signalBreakoutTitle: 'Breakout reach: {mult}x ({views} views / {followers} followers)',
      quoteSplitBadge: '({count})',
      quoteSplitTitle: '{total} total: {retweets} pure reposts · {quotes} quotes',
      copyMdTitle: 'Copy clean Markdown (full text + media)',
      copyMdCopied: 'Markdown copied!',
      copyMdFailed: 'Copy failed',
      mediaDlTitle: 'Download {count} original media file(s)',
      mediaDlDone: 'Download triggered ({count})',
      mediaDlFallback: 'Opened lossless media in new tab',
      authorNewTag: "New '{yr}",
      authorTitle: '{followers} followers · Joined {year} · {posts} posts',
      authorNewTitle: 'New account ({days}d old) · {followers} followers · Joined {year}',
      adCollapsedLabel: 'Ad · Collapsed by XPlus',
      adExpandBtn: 'Show'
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
      sectionTraffic: '本地流量增量监控',
      sectionSignals: '信号灯与提效工具',
      sectionMeta: '帖子元信息显影',
      sectionDeclutter: '信息流降噪',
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
      showSignals: '干货 / 破圈信号灯',
      showSignalsDesc: '高亮收藏点赞比 ≥ 30% 与 曝光/粉丝 ≥ 5x 爆款',
      showQuoteSplit: '引用与纯转推拆分',
      showQuoteSplitDesc: '转推旁标注带评引用数，悬停看拆分明细',
      showCopyMarkdown: '一键复制净版 Markdown',
      showCopyMarkdownDesc: '免展开直接复制长帖全文、指标快照与无损图链',
      showMediaDownload: '无损媒体一键下载',
      showMediaDownloadDesc: '零权限直取无损原图与最高清 MP4（跨域自动新标签打开）',
      showExactTime: '显示精确发布时间',
      showExactTimeDesc: '展示精确发帖时间 (MM-DD HH:mm)',
      replaceRelativeTime: '替换原生相对时间',
      replaceRelativeTimeDesc: '隐藏 X 原生相对时间，避免显示双份时间',
      showAuthorBadge: '作者粉丝量级与新号识别',
      showAuthorBadgeDesc: '展示粉丝数并标注注册不满 180 天的新号',
      showSource: '显示发帖客户端来源',
      showSourceDesc: '当后端下发来源字段时在时间旁显示',
      showFlags: '编辑次数与敏感限流标记',
      showFlagsDesc: '标注帖子编辑记录与 possibly_sensitive 提示',
      collapseAds: '柔和折叠信息流广告 (Ad)',
      collapseAdsDesc: '折叠为极淡占位条（支持单条点击展开，不跳屏）',
      hideGrokButton: '隐藏操作栏 Grok 图标',
      hideGrokButtonDesc: '为书签数与右侧工具按钮腾出清爽空间',
      enableTrafficMonitor: '开启本地流量变化追踪',
      enableTrafficMonitorDesc: '在本地 IndexedDB 被动记录曝光、点赞、收藏与转推变化',
      trafficRetention: '本地数据保留时长',
      ret24h: '24 小时',
      ret48h: '48 小时 (默认)',
      ret72h: '3 天 (72小时)',
      ret7d: '7 天',
      ret14d: '14 天',
      ret28d: '28 天',
      trafficCacheSummary: '已追踪 {tweets} 帖 · {samples} 采样点 (~{size})',
      trafficCacheEmpty: '暂无本地流量快照记录',
      trafficClearBtn: '清空记录',
      trafficCleared: '已清空本地流量缓存',
      trafficPopoverTitle: '流量趋势变化',
      trafficWindowMeta: '过去 {span} · {count} 个采样点',
      trafficRateViews: '约 {rate}/时',
      trafficMetricViews: '曝光',
      trafficMetricLikes: '点赞',
      trafficMetricBookmarks: '收藏',
      trafficMetricReposts: '转推',
      trafficColTime: '时间',
      trafficBaseline: '基准',
      trafficDeltaTip: '过去 {span} 新增 +{delta}（悬停或点击查看趋势）',
      exportCsvBtn: '导出 CSV',
      exportJsonBtn: '导出 JSON',
      exportDone: '已导出 {count} 条推文',
      exportEmpty: '当前页暂无可导出的推文',
      exportFailed: '导出失败',
      resetBtn: '恢复默认',
      footerBadge: '零额外请求 · @DPIT_HQ',
      viewsUnit: '次曝光',
      bookmarksUnit: '次收藏',
      erLabel: '互动率',
      editedTitle: '已编辑 {count} 次',
      sensitiveLabel: '敏感',
      sensitiveTitle: 'X 接口返回了 possibly_sensitive 敏感标记',
      signalSaveTitle: '高干货收藏比：{pct}%（{bookmarks} 次收藏 / {likes} 次点赞）',
      signalBreakoutTitle: '破圈传播倍率：{mult}x（{views} 次曝光 / {followers} 粉丝）',
      quoteSplitBadge: '({count})',
      quoteSplitTitle: '共 {total}：纯转推 {retweets} · 带评引用 {quotes}',
      copyMdTitle: '一键复制净版 Markdown（免展开含全文与原图链）',
      copyMdCopied: '已复制 Markdown！',
      copyMdFailed: '复制失败',
      mediaDlTitle: '下载 {count} 个无损原图 / 高清视频',
      mediaDlDone: '已触发下载 ({count})',
      mediaDlFallback: '已在新标签页打开无损源文件',
      authorNewTag: "'{yr}新",
      authorTitle: '{followers} 粉丝 · {year} 年注册 · {posts} 帖',
      authorNewTitle: '新注册账号（仅 {days} 天）· {followers} 粉丝 · {year} 年注册',
      adCollapsedLabel: '广告 · XPlus 已柔和折叠',
      adExpandBtn: '展开'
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
