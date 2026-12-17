(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const FONT_STACK =
    'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';
  const PULSE_ICON_PATH =
    'M3 13h3.2l2.1-6.2a.75.75 0 0 1 1.43.02L12.6 16l2.05-4.7a.75.75 0 0 1 .69-.45H21a.75.75 0 0 1 0 1.5h-5.17l-2.6 5.95a.75.75 0 0 1-1.4-.06L9.02 9.45 7.46 14a.75.75 0 0 1-.71.5H3a.75.75 0 0 1 0-1.5z';

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatSampleTime(ms, multiDay) {
    const d = new Date(ms);
    const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    if (!multiDay) return hm;
    return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hm}`;
  }

  /**
   * Compute pure SVG polyline & area-fill geometry for a traffic series [[t, v, l, b, r], ...].
   * Pure helper exported for unit testing.
   */
  function computeSparklineGeometry(series, width = 296, height = 60, pad = 6) {
    if (!Array.isArray(series) || series.length === 0) {
      return { points: [], linePoints: '', areaPath: '', minV: 0, maxV: 0 };
    }

    const innerW = Math.max(1, width - pad * 2);
    const innerH = Math.max(1, height - pad * 2);

    const minT = series[0][0];
    const maxT = series[series.length - 1][0];
    const spanT = Math.max(1, maxT - minT);

    let minV = Infinity;
    let maxV = -Infinity;
    for (const s of series) {
      if (s[1] < minV) minV = s[1];
      if (s[1] > maxV) maxV = s[1];
    }
    const spanV = maxV - minV;

    const points = series.map((s, idx) => {
      const fracX = series.length === 1
        ? 0.5
        : (maxT === minT ? idx / (series.length - 1) : (s[0] - minT) / spanT);
      const fracY = spanV === 0 ? 0.5 : (s[1] - minV) / spanV;
      const x = Number((pad + fracX * innerW).toFixed(1));
      const y = Number((pad + innerH - fracY * innerH).toFixed(1));
      return { x, y, sample: s };
    });

    const linePoints = points.map((p) => `${p.x},${p.y}`).join(' ');
    const bottomY = Number((height - pad).toFixed(1));
    const areaPath =
      points.length >= 2
        ? `M ${points[0].x} ${bottomY} ` +
          points.map((p) => `L ${p.x} ${p.y}`).join(' ') +
          ` L ${points[points.length - 1].x} ${bottomY} Z`
        : '';

    return { points, linePoints, areaPath, minV, maxV };
  }

  function getPopoverTheme(theme) {
    if (theme === 'light') {
      return {
        bg: '#ffffff',
        cardBg: '#f7f9f9',
        border: '#cfd9de',
        text: '#0f1419',
        muted: '#536471',
        green: 'rgb(0, 135, 90)',
        accent: 'rgb(29, 155, 240)',
        areaFill: 'rgba(29, 155, 240, 0.14)',
        shadow: '0 10px 30px rgba(15, 20, 25, 0.18)'
      };
    }
    if (theme === 'dim') {
      return {
        bg: '#15202b',
        cardBg: '#1e2732',
        border: '#38444d',
        text: '#f7f9f9',
        muted: '#8b98a5',
        green: 'rgb(0, 186, 124)',
        accent: 'rgb(29, 155, 240)',
        areaFill: 'rgba(29, 155, 240, 0.18)',
        shadow: '0 12px 32px rgba(0, 0, 0, 0.55)'
      };
    }
    return {
      bg: '#16181c',
      cardBg: '#0b0e11',
      border: '#2f3336',
      text: '#e7e9ea',
      muted: '#71767b',
      green: 'rgb(0, 186, 124)',
      accent: 'rgb(29, 155, 240)',
      areaFill: 'rgba(29, 155, 240, 0.18)',
      shadow: '0 12px 34px rgba(0, 0, 0, 0.7)'
    };
  }

  function createSparklineSvg(series, palette, dom) {
    const width = 296;
    const height = 60;
    const geo = computeSparklineGeometry(series, width, height, 7);

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.style.width = '100%';
    svg.style.height = `${height}px`;
    svg.style.display = 'block';

    // Subtle baseline guide
    const guide = document.createElementNS(SVG_NS, 'line');
    guide.setAttribute('x1', '7');
    guide.setAttribute('x2', String(width - 7));
    guide.setAttribute('y1', String(height - 7));
    guide.setAttribute('y2', String(height - 7));
    guide.setAttribute('stroke', palette.border);
    guide.setAttribute('stroke-width', '1');
    guide.setAttribute('stroke-dasharray', '2 3');
    svg.appendChild(guide);

    if (geo.areaPath) {
      const area = document.createElementNS(SVG_NS, 'path');
      area.setAttribute('d', geo.areaPath);
      area.setAttribute('fill', palette.areaFill);
      svg.appendChild(area);
    }

    if (geo.linePoints && geo.points.length >= 2) {
      const poly = document.createElementNS(SVG_NS, 'polyline');
      poly.setAttribute('points', geo.linePoints);
      poly.setAttribute('fill', 'none');
      poly.setAttribute('stroke', palette.accent);
      poly.setAttribute('stroke-width', '2');
      poly.setAttribute('stroke-linecap', 'round');
      poly.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(poly);
    }

    // Draw sample point dots (cap visible dots to keep dense curves crisp)
    const step = geo.points.length > 24 ? Math.ceil(geo.points.length / 24) : 1;
    for (let i = 0; i < geo.points.length; i++) {
      if (i !== 0 && i !== geo.points.length - 1 && i % step !== 0) continue;
      const pt = geo.points[i];
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', String(pt.x));
      dot.setAttribute('cy', String(pt.y));
      dot.setAttribute('r', i === geo.points.length - 1 ? '3.2' : '2.2');
      dot.setAttribute('fill', i === geo.points.length - 1 ? palette.green : palette.accent);
      svg.appendChild(dot);
    }

    const wrap = document.createElement('div');
    wrap.style.backgroundColor = palette.cardBg;
    wrap.style.border = `1px solid ${palette.border}`;
    wrap.style.borderRadius = '10px';
    wrap.style.padding = '6px 8px 4px';
    wrap.style.marginBottom = '8px';

    const axisRow = document.createElement('div');
    axisRow.style.display = 'flex';
    axisRow.style.justifyContent = 'space-between';
    axisRow.style.fontSize = '10px';
    axisRow.style.color = palette.muted;
    axisRow.style.fontVariantNumeric = 'tabular-nums';
    axisRow.style.marginBottom = '2px';

    const minLabel = document.createElement('span');
    minLabel.textContent = dom.formatCount(geo.minV);
    const maxLabel = document.createElement('span');
    maxLabel.textContent = dom.formatCount(geo.maxV);
    axisRow.appendChild(minLabel);
    axisRow.appendChild(maxLabel);

    wrap.appendChild(axisRow);
    wrap.appendChild(svg);
    return wrap;
  }

  /**
   * Create the Traffic Monitor module (4 action-bar +N badges + floating Trend Popover).
   */
  function createTrafficMonitorModule(deps) {
    const trafficDBMod = deps.trafficDB;
    let popoverEl = null;
    let openTimer = null;
    let closeTimer = null;
    let pinned = false;
    let activeTrigger = null;
    let preloadQueue = new Set();
    let preloadScheduled = false;
    let globalDismissBound = false;

    function clearTimers() {
      if (openTimer) { clearTimeout(openTimer); openTimer = null; }
      if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
    }

    function hidePopover() {
      clearTimers();
      pinned = false;
      activeTrigger = null;
      if (popoverEl) {
        popoverEl.style.display = 'none';
      }
    }

    function ensureGlobalDismiss() {
      if (globalDismissBound || typeof document === 'undefined') return;
      globalDismissBound = true;
      document.addEventListener('click', (e) => {
        if (!popoverEl || popoverEl.style.display === 'none') return;
        if (popoverEl.contains(e.target)) return;
        if (activeTrigger && activeTrigger.contains(e.target)) return;
        hidePopover();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') hidePopover();
      });
      if (typeof window !== 'undefined') {
        window.addEventListener('scroll', () => {
          if (!pinned && popoverEl && popoverEl.style.display !== 'none') {
            hidePopover();
          }
        }, { passive: true });
      }
    }

    function ensurePopover() {
      if (popoverEl && document.body && document.body.contains(popoverEl)) return popoverEl;
      if (typeof document === 'undefined' || !document.body) return null;

      popoverEl = document.createElement('div');
      popoverEl.setAttribute('data-xplus', 'traffic-popover');
      popoverEl.style.position = 'fixed';
      popoverEl.style.zIndex = '2147483000';
      popoverEl.style.width = '322px';
      popoverEl.style.borderRadius = '14px';
      popoverEl.style.padding = '11px 12px';
      popoverEl.style.fontFamily = FONT_STACK;
      popoverEl.style.fontSize = '12px';
      popoverEl.style.lineHeight = '1.35';
      popoverEl.style.display = 'none';
      popoverEl.style.boxSizing = 'border-box';

      popoverEl.addEventListener('mouseenter', () => {
        if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
      });
      popoverEl.addEventListener('mouseleave', () => {
        if (!pinned) scheduleClose();
      });
      popoverEl.addEventListener('click', (e) => e.stopPropagation());

      document.body.appendChild(popoverEl);
      ensureGlobalDismiss();
      return popoverEl;
    }

    function scheduleClose() {
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        closeTimer = null;
        if (!pinned) hidePopover();
      }, 220);
    }

    function showPopoverForTrigger(triggerEl, liveData, pinMode) {
      const pop = ensurePopover();
      if (!pop || !liveData || !liveData.delta) return;

      const { delta, theme, dom, i18n } = liveData;
      const palette = getPopoverTheme(theme);

      activeTrigger = triggerEl;
      if (pinMode) pinned = true;

      pop.style.backgroundColor = palette.bg;
      pop.style.color = palette.text;
      pop.style.border = `1px solid ${palette.border}`;
      pop.style.boxShadow = palette.shadow;

      while (pop.firstChild) pop.removeChild(pop.firstChild);

      // 1. Header
      const header = document.createElement('div');
      header.style.display = 'flex';
      header.style.alignItems = 'center';
      header.style.justifyContent = 'space-between';
      header.style.gap = '8px';
      header.style.marginBottom = '9px';

      const titleGroup = document.createElement('div');
      titleGroup.style.display = 'flex';
      titleGroup.style.alignItems = 'center';
      titleGroup.style.gap = '6px';
      titleGroup.style.minWidth = '0';

      const iconBox = document.createElement('span');
      iconBox.style.color = palette.accent;
      iconBox.style.display = 'inline-flex';
      iconBox.appendChild(dom.createSvgIcon(PULSE_ICON_PATH, { width: '16px', height: '16px' }));

      const titleCol = document.createElement('div');
      const titleLine = document.createElement('div');
      titleLine.style.fontWeight = '700';
      titleLine.style.fontSize = '13px';
      titleLine.textContent = i18n.t('trafficPopoverTitle');

      const subLine = document.createElement('div');
      subLine.style.fontSize = '11px';
      subLine.style.color = palette.muted;
      subLine.style.fontVariantNumeric = 'tabular-nums';
      const baseMeta = i18n.t('trafficWindowMeta', {
        span: delta.spanLabel,
        count: delta.sampleCount
      });
      subLine.textContent =
        delta.viewsPerHour && delta.viewsPerHour > 0
          ? `${baseMeta} · ${i18n.t('trafficRateViews', { rate: dom.formatCount(delta.viewsPerHour) })}`
          : baseMeta;

      titleCol.appendChild(titleLine);
      titleCol.appendChild(subLine);
      titleGroup.appendChild(iconBox);
      titleGroup.appendChild(titleCol);

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.textContent = '\u2715';
      closeBtn.style.background = 'transparent';
      closeBtn.style.border = 'none';
      closeBtn.style.color = palette.muted;
      closeBtn.style.fontSize = '13px';
      closeBtn.style.cursor = 'pointer';
      closeBtn.style.padding = '2px 5px';
      closeBtn.style.borderRadius = '6px';
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        hidePopover();
      });

      header.appendChild(titleGroup);
      header.appendChild(closeBtn);
      pop.appendChild(header);

      // 2. 4-Metric KPI Grid (Views / Likes / Bookmarks / Reposts)
      const kpiGrid = document.createElement('div');
      kpiGrid.style.display = 'grid';
      kpiGrid.style.gridTemplateColumns = 'repeat(4, 1fr)';
      kpiGrid.style.gap = '6px';
      kpiGrid.style.marginBottom = '8px';

      const kpis = [
        { label: i18n.t('trafficMetricViews'), d: delta.dv, cur: delta.current[1] },
        { label: i18n.t('trafficMetricLikes'), d: delta.dl, cur: delta.current[2] },
        { label: i18n.t('trafficMetricBookmarks'), d: delta.db, cur: delta.current[3] },
        { label: i18n.t('trafficMetricReposts'), d: delta.dr, cur: delta.current[4] }
      ];

      for (const k of kpis) {
        const card = document.createElement('div');
        card.style.backgroundColor = palette.cardBg;
        card.style.border = `1px solid ${palette.border}`;
        card.style.borderRadius = '8px';
        card.style.padding = '5px 6px';
        card.style.textAlign = 'center';
        card.style.fontVariantNumeric = 'tabular-nums';

        const lbl = document.createElement('div');
        lbl.style.fontSize = '10px';
        lbl.style.color = palette.muted;
        lbl.textContent = k.label;

        const inc = document.createElement('div');
        inc.style.fontSize = '12px';
        inc.style.fontWeight = '700';
        inc.style.color = k.d > 0 ? palette.green : palette.muted;
        inc.textContent = k.d > 0 ? `+${dom.formatCount(k.d)}` : '+0';

        const total = document.createElement('div');
        total.style.fontSize = '10.5px';
        total.style.color = palette.text;
        total.style.opacity = '0.85';
        total.textContent = dom.formatCount(k.cur);

        card.appendChild(lbl);
        card.appendChild(inc);
        card.appendChild(total);
        kpiGrid.appendChild(card);
      }
      pop.appendChild(kpiGrid);

      // 3. Pure SVG Views Sparkline
      if (delta.series.length >= 2) {
        pop.appendChild(createSparklineSvg(delta.series, palette, dom));
      }

      // 4. Recent Snapshot History Table (up to 6 most recent points, newest first)
      const tableWrap = document.createElement('div');
      tableWrap.style.borderTop = `1px solid ${palette.border}`;
      tableWrap.style.paddingTop = '6px';

      const series = delta.series;
      const multiDay = series.length >= 2 && (series[series.length - 1][0] - series[0][0]) > 20 * 3600000;
      const startIdx = Math.max(0, series.length - 6);

      const headerRow = document.createElement('div');
      headerRow.style.display = 'grid';
      headerRow.style.gridTemplateColumns = '1.35fr 1.6fr 0.8fr 0.75fr 0.75fr';
      headerRow.style.gap = '4px';
      headerRow.style.fontSize = '10px';
      headerRow.style.color = palette.muted;
      headerRow.style.marginBottom = '3px';

      for (const colTitle of [
        i18n.t('trafficColTime'),
        i18n.t('trafficMetricViews'),
        i18n.t('trafficMetricLikes'),
        i18n.t('trafficMetricBookmarks'),
        i18n.t('trafficMetricReposts')
      ]) {
        const c = document.createElement('span');
        c.textContent = colTitle;
        headerRow.appendChild(c);
      }
      tableWrap.appendChild(headerRow);

      for (let i = series.length - 1; i >= startIdx; i--) {
        const cur = series[i];
        const prev = i > 0 ? series[i - 1] : null;
        const stepDv = prev ? cur[1] - prev[1] : null;

        const row = document.createElement('div');
        row.style.display = 'grid';
        row.style.gridTemplateColumns = '1.35fr 1.6fr 0.8fr 0.75fr 0.75fr';
        row.style.gap = '4px';
        row.style.fontSize = '11px';
        row.style.fontVariantNumeric = 'tabular-nums';
        row.style.padding = '2px 0';

        const cTime = document.createElement('span');
        cTime.style.color = palette.muted;
        cTime.textContent = formatSampleTime(cur[0], multiDay);

        const cViews = document.createElement('span');
        const vMain = document.createElement('span');
        vMain.textContent = dom.formatCount(cur[1]);
        cViews.appendChild(vMain);

        const vTag = document.createElement('span');
        vTag.style.marginLeft = '3px';
        vTag.style.fontSize = '10px';
        if (stepDv === null) {
          vTag.style.color = palette.muted;
          vTag.textContent = `(${i18n.t('trafficBaseline')})`;
        } else if (stepDv > 0) {
          vTag.style.color = palette.green;
          vTag.textContent = `+${dom.formatCount(stepDv)}`;
        } else {
          vTag.style.color = palette.muted;
          vTag.textContent = '+0';
        }
        cViews.appendChild(vTag);

        const cLikes = document.createElement('span');
        cLikes.textContent = dom.formatCount(cur[2]);

        const cBm = document.createElement('span');
        cBm.textContent = dom.formatCount(cur[3]);

        const cRt = document.createElement('span');
        cRt.textContent = dom.formatCount(cur[4]);

        row.appendChild(cTime);
        row.appendChild(cViews);
        row.appendChild(cLikes);
        row.appendChild(cBm);
        row.appendChild(cRt);
        tableWrap.appendChild(row);
      }

      pop.appendChild(tableWrap);

      // Show & clamp inside viewport
      pop.style.visibility = 'hidden';
      pop.style.display = 'block';
      const rect = triggerEl.getBoundingClientRect();
      const popRect = pop.getBoundingClientRect();
      const margin = 10;

      let left = rect.left + rect.width / 2 - popRect.width / 2;
      left = Math.max(margin, Math.min(window.innerWidth - popRect.width - margin, left));

      let top = rect.bottom + 8;
      if (top + popRect.height > window.innerHeight - margin) {
        top = Math.max(margin, rect.top - popRect.height - 8);
      }

      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
      pop.style.visibility = 'visible';
    }

    function queuePreload(trafficDB, tweetId) {
      preloadQueue.add(tweetId);
      if (preloadScheduled) return;
      preloadScheduled = true;
      Promise.resolve().then(() => {
        preloadScheduled = false;
        const ids = Array.from(preloadQueue);
        preloadQueue.clear();
        if (ids.length > 0) trafficDB.preloadIds(ids);
      });
    }

    function upsertDeltaBadge(article, attrKey, anchorEl, deltaVal, liveData, opts = {}) {
      const existing = article.querySelector(`[data-xplus="${attrKey}"]`);
      if (!anchorEl || !deltaVal || deltaVal <= 0) {
        if (existing) existing.remove();
        return;
      }

      const { delta, theme, dom, i18n } = liveData;
      const isFocal = Boolean(opts.isFocalDetail);
      const tweetId = opts.tweetId || '';
      const color = theme === 'light' ? 'rgb(0, 135, 90)' : 'rgb(0, 186, 124)';
      const text = `+${dom.formatCount(deltaVal)}`;
      const tip = i18n.t('trafficDeltaTip', {
        delta: dom.formatFullCount(deltaVal),
        span: delta.spanLabel
      });

      let btn = existing;
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-xplus', attrKey);
        btn.style.display = 'inline-flex';
        btn.style.alignItems = 'center';
        btn.style.background = 'transparent';
        btn.style.border = 'none';
        btn.style.padding = '0 2px';
        btn.style.borderRadius = '4px';
        btn.style.fontFamily = FONT_STACK;
        btn.style.fontWeight = '600';
        btn.style.fontVariantNumeric = 'tabular-nums';
        btn.style.position = 'relative';
        btn.style.whiteSpace = 'nowrap';
        btn.style.flexShrink = '0';
        btn.style.cursor = 'pointer';
        btn.style.transition = 'background-color 0.15s ease';

        btn.addEventListener('mouseenter', () => {
          btn.style.backgroundColor = 'rgba(0, 186, 124, 0.14)';
          if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
          if (openTimer) clearTimeout(openTimer);
          openTimer = setTimeout(() => {
            openTimer = null;
            if (btn.__xplusTrafficLive) {
              showPopoverForTrigger(btn, btn.__xplusTrafficLive, false);
            }
          }, 120);
        });

        btn.addEventListener('mouseleave', () => {
          btn.style.backgroundColor = 'transparent';
          if (openTimer) { clearTimeout(openTimer); openTimer = null; }
          if (!pinned) scheduleClose();
        });

        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          clearTimers();
          if (pinned && activeTrigger === btn && popoverEl && popoverEl.style.display !== 'none') {
            hidePopover();
          } else if (btn.__xplusTrafficLive) {
            showPopoverForTrigger(btn, btn.__xplusTrafficLive, true);
          }
        });

        anchorEl.after(btn);
      } else if (anchorEl.nextElementSibling !== btn) {
        anchorEl.after(btn);
      }

      if (tweetId) btn.setAttribute('data-xplus-tid', tweetId);
      if (isFocal) {
        btn.style.fontSize = attrKey === 'delta-views' ? '12px' : '11.5px';
        btn.style.lineHeight = attrKey === 'delta-views' ? '20px' : '18px';
        btn.style.top = '0px';
        btn.style.marginLeft = attrKey === 'delta-views' ? '5px' : '3px';
        btn.style.marginRight = '0px';
      } else {
        btn.style.fontSize = '10.5px';
        btn.style.lineHeight = '16px';
        btn.style.top = '1px';
        btn.style.marginLeft =
          attrKey === 'delta-views'
            ? '2px'
            : attrKey === 'delta-bookmark'
              ? '-4px'
              : attrKey === 'delta-repost'
                ? '3px'
                : '-1px';
        btn.style.marginRight = attrKey === 'delta-bookmark' ? '6px' : '0px';
      }

      btn.__xplusTrafficLive = liveData;
      if (btn.style.color !== color) btn.style.color = color;
      if (btn.textContent !== text) btn.textContent = text;
      if (btn.getAttribute('title') !== tip) btn.setAttribute('title', tip);
    }

    function removeArticleDeltas(article) {
      article.querySelectorAll(
        '[data-xplus="delta-repost"], [data-xplus="delta-like"], [data-xplus="delta-views"], [data-xplus="delta-bookmark"]'
      ).forEach((el) => el.remove());
    }

    return {
      id: 'trafficMonitor',
      order: 40,

      render(ctx) {
        const { article, meta, rec, slots, theme, isFocalDetail, focalMeta, config, dom, i18n, trafficDB } = ctx;

        if (!config.enableTrafficMonitor || !rec || !meta || !trafficDB) {
          removeArticleDeltas(article);
          return;
        }

        if (!trafficDB.isLoadedSync(meta.tweetId)) {
          queuePreload(trafficDB, meta.tweetId);
          return;
        }

        const history = trafficDB.getRecordSync(meta.tweetId);
        if (!history || !Array.isArray(history.samples) || history.samples.length === 0) {
          removeArticleDeltas(article);
          return;
        }

        const liveTuple = trafficDBMod.buildSampleTuple(rec, Date.now());
        const delta = trafficDBMod.computeTrafficDelta(history.samples, liveTuple, Date.now());
        if (!delta || !delta.hasGrowth) {
          removeArticleDeltas(article);
          return;
        }

        const liveData = { delta, theme, dom, i18n };
        let viewsAnchor = null;
        if (isFocalDetail) {
          const fm = focalMeta || (typeof dom.findFocalMetaRow === 'function' ? dom.findFocalMetaRow(article, meta, slots) : null);
          viewsAnchor = (fm && fm.viewsEl) || article.querySelector('[data-xplus="focal-views"]') || null;
        } else {
          viewsAnchor = article.querySelector('[data-xplus-views]');
        }

        const badgeOpts = { isFocalDetail, tweetId: meta.tweetId };
        upsertDeltaBadge(article, 'delta-repost', slots.retweetBtn, delta.dr, liveData, badgeOpts);
        upsertDeltaBadge(article, 'delta-like', slots.likeBtn, delta.dl, liveData, badgeOpts);
        upsertDeltaBadge(article, 'delta-views', viewsAnchor, delta.dv, liveData, badgeOpts);
        upsertDeltaBadge(article, 'delta-bookmark', slots.bookmarkBtn, delta.db, liveData, badgeOpts);
      },

      cleanup(root) {
        hidePopover();
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll(
          '[data-xplus="delta-repost"], [data-xplus="delta-like"], [data-xplus="delta-views"], [data-xplus="delta-bookmark"], [data-xplus="traffic-popover"]'
        ).forEach((el) => el.remove());
      }
    };
  }

  const exported = Object.freeze({
    createTrafficMonitorModule,
    computeSparklineGeometry,
    formatSampleTime
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.trafficMonitorModule = exported;

  if (root.__XPlusNS.kernel && root.__XPlusNS.trafficDB) {
    root.__XPlusNS.kernel.registerModule(
      createTrafficMonitorModule({ trafficDB: root.__XPlusNS.trafficDB })
    );
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
