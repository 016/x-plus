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
   * Format Popover KPI delta: exact comma-separated integer when |v| < 10,000,
   * compact K/M notation at >= 10,000. Pure helper exported for unit testing.
   */
  function formatKpiDelta(value, dom) {
    if (!Number.isFinite(value) || value === 0) return '+0';
    const trunc = Math.trunc(value);
    const abs = Math.abs(trunc);
    const sign = trunc > 0 ? '+' : '-';
    if (abs < 10000) {
      const full = dom && typeof dom.formatFullCount === 'function'
        ? dom.formatFullCount(abs)
        : String(abs);
      return `${sign}${full}`;
    }
    const compact = dom && typeof dom.formatCount === 'function'
      ? dom.formatCount(abs)
      : String(abs);
    return `${sign}${compact}`;
  }

  /**
   * Format per-row table delta: positive -> "+N", negative -> "-N", zero/null -> "".
   * Pure helper exported for unit testing.
   */
  function formatTableDelta(value, dom) {
    if (value === null || value === undefined || !Number.isFinite(value)) return '';
    const trunc = Math.trunc(value);
    if (trunc === 0) return '';
    const abs = Math.abs(trunc);
    const sign = trunc > 0 ? '+' : '-';
    const formatted = dom && typeof dom.formatCount === 'function'
      ? dom.formatCount(abs)
      : String(abs);
    return `${sign}${formatted}`;
  }

  /**
   * Compute pure SVG polyline & area-fill geometry for a traffic series [[t, v, l, b, r], ...].
   * `valueIndex` selects the plotted metric: 1=views (default), 2=likes, 3=bookmarks, 4=reposts.
   * Pure helper exported for unit testing.
   */
  function computeSparklineGeometry(series, width = 330, height = 64, pad = 7, valueIndex = 1) {
    if (!Array.isArray(series) || series.length === 0) {
      return { points: [], linePoints: '', areaPath: '', minV: 0, maxV: 0 };
    }

    const idxVal = Number.isInteger(valueIndex) && valueIndex >= 1 && valueIndex <= 4 ? valueIndex : 1;
    const innerW = Math.max(1, width - pad * 2);
    const innerH = Math.max(1, height - pad * 2);

    const minT = series[0][0];
    const maxT = series[series.length - 1][0];
    const spanT = Math.max(1, maxT - minT);

    let minV = Infinity;
    let maxV = -Infinity;
    for (const s of series) {
      const v = Number(s[idxVal]) || 0;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const spanV = maxV - minV;

    const points = series.map((s, idx) => {
      const v = Number(s[idxVal]) || 0;
      const fracX = series.length === 1
        ? 0.5
        : (maxT === minT ? idx / (series.length - 1) : (s[0] - minT) / spanT);
      const fracY = spanV === 0 ? 0.5 : (v - minV) / spanV;
      const x = Number((pad + fracX * innerW).toFixed(1));
      const y = Number((pad + innerH - fracY * innerH).toFixed(1));
      return { x, y, value: v, sample: s };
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
        activeCardBg: 'rgba(29, 155, 240, 0.08)',
        border: '#cfd9de',
        text: '#0f1419',
        muted: '#536471',
        green: 'rgb(0, 135, 90)',
        red: 'rgb(220, 38, 38)',
        anchor: 'rgb(217, 119, 6)',
        accent: 'rgb(29, 155, 240)',
        areaFill: 'rgba(29, 155, 240, 0.14)',
        shadow: '0 10px 30px rgba(15, 20, 25, 0.18)'
      };
    }
    if (theme === 'dim') {
      return {
        bg: '#15202b',
        cardBg: '#1e2732',
        activeCardBg: 'rgba(29, 155, 240, 0.14)',
        border: '#38444d',
        text: '#f7f9f9',
        muted: '#8b98a5',
        green: 'rgb(0, 186, 124)',
        red: 'rgb(244, 63, 94)',
        anchor: 'rgb(245, 158, 11)',
        accent: 'rgb(29, 155, 240)',
        areaFill: 'rgba(29, 155, 240, 0.18)',
        shadow: '0 12px 32px rgba(0, 0, 0, 0.55)'
      };
    }
    return {
      bg: '#16181c',
      cardBg: '#0b0e11',
      activeCardBg: 'rgba(29, 155, 240, 0.14)',
      border: '#2f3336',
      text: '#e7e9ea',
      muted: '#71767b',
      green: 'rgb(0, 186, 124)',
      red: 'rgb(244, 63, 94)',
      anchor: 'rgb(245, 158, 11)',
      accent: 'rgb(29, 155, 240)',
      areaFill: 'rgba(29, 155, 240, 0.18)',
      shadow: '0 12px 34px rgba(0, 0, 0, 0.7)'
    };
  }

  function createSparklineSvg(series, palette, dom, opts = {}) {
    const valueIndex = opts.valueIndex || 1;
    const anchorIndex = typeof opts.anchorIndex === 'number' ? opts.anchorIndex : -1;
    const metricLabel = opts.metricLabel || '';
    const anchorLabel = opts.anchorLabel || '';
    const width = 330;
    const height = 64;
    const pad = 7;
    const geo = computeSparklineGeometry(series, width, height, pad, valueIndex);
    const hasDistinctAnchor =
      anchorIndex >= 0 && anchorIndex < geo.points.length - 1 && geo.points.length >= 2;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.style.width = '100%';
    svg.style.height = `${height}px`;
    svg.style.display = 'block';

    // Subtle baseline guide
    const guide = document.createElementNS(SVG_NS, 'line');
    guide.setAttribute('x1', String(pad));
    guide.setAttribute('x2', String(width - pad));
    guide.setAttribute('y1', String(height - pad));
    guide.setAttribute('y2', String(height - pad));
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

    if (hasDistinctAnchor) {
      const anchorPt = geo.points[anchorIndex];
      const vGuide = document.createElementNS(SVG_NS, 'line');
      vGuide.setAttribute('data-xplus', 'sparkline-anchor-line');
      vGuide.setAttribute('x1', String(anchorPt.x));
      vGuide.setAttribute('x2', String(anchorPt.x));
      vGuide.setAttribute('y1', String(anchorPt.y));
      vGuide.setAttribute('y2', String(height - pad));
      vGuide.setAttribute('stroke', palette.anchor);
      vGuide.setAttribute('stroke-width', '1');
      vGuide.setAttribute('stroke-opacity', '0.6');
      vGuide.setAttribute('stroke-dasharray', '2 2');
      svg.appendChild(vGuide);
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

    // Draw sample point dots (cap visible dots to keep dense curves crisp; always keep anchor & ends)
    const step = geo.points.length > 24 ? Math.ceil(geo.points.length / 24) : 1;
    for (let i = 0; i < geo.points.length; i++) {
      if (hasDistinctAnchor && i === anchorIndex) continue;
      if (i !== 0 && i !== geo.points.length - 1 && i % step !== 0) continue;
      const pt = geo.points[i];
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', String(pt.x));
      dot.setAttribute('cy', String(pt.y));
      dot.setAttribute('r', i === geo.points.length - 1 ? '3.2' : '2.1');
      dot.setAttribute('fill', i === geo.points.length - 1 ? palette.green : palette.accent);
      svg.appendChild(dot);
    }

    if (hasDistinctAnchor) {
      const anchorPt = geo.points[anchorIndex];
      const anchorDot = document.createElementNS(SVG_NS, 'circle');
      anchorDot.setAttribute('data-xplus', 'sparkline-anchor-dot');
      anchorDot.setAttribute('cx', String(anchorPt.x));
      anchorDot.setAttribute('cy', String(anchorPt.y));
      anchorDot.setAttribute('r', '4');
      anchorDot.setAttribute('fill', palette.cardBg);
      anchorDot.setAttribute('stroke', palette.anchor);
      anchorDot.setAttribute('stroke-width', '1.8');
      svg.appendChild(anchorDot);
    }

    const wrap = document.createElement('div');
    wrap.setAttribute('data-xplus', 'sparkline-wrap');
    wrap.setAttribute('data-xplus-metric-idx', String(valueIndex));
    wrap.style.backgroundColor = palette.cardBg;
    wrap.style.border = `1px solid ${palette.border}`;
    wrap.style.borderRadius = '10px';
    wrap.style.padding = '6px 8px 4px';
    wrap.style.marginBottom = '8px';

    const axisRow = document.createElement('div');
    axisRow.style.display = 'flex';
    axisRow.style.justifyContent = 'space-between';
    axisRow.style.alignItems = 'center';
    axisRow.style.gap = '6px';
    axisRow.style.fontSize = '10px';
    axisRow.style.color = palette.muted;
    axisRow.style.fontVariantNumeric = 'tabular-nums';
    axisRow.style.marginBottom = '2px';

    const minLabel = document.createElement('span');
    minLabel.setAttribute('data-xplus', 'sparkline-min');
    minLabel.textContent = dom.formatCount(geo.minV);

    const centerMeta = document.createElement('span');
    centerMeta.style.display = 'inline-flex';
    centerMeta.style.alignItems = 'center';
    centerMeta.style.gap = '6px';
    centerMeta.style.whiteSpace = 'nowrap';
    centerMeta.style.overflow = 'hidden';
    centerMeta.style.textOverflow = 'ellipsis';

    if (metricLabel) {
      const mSpan = document.createElement('span');
      mSpan.setAttribute('data-xplus', 'sparkline-metric');
      mSpan.style.fontWeight = '600';
      mSpan.style.color = palette.text;
      mSpan.style.opacity = '0.8';
      mSpan.textContent = metricLabel;
      centerMeta.appendChild(mSpan);
    }
    if (hasDistinctAnchor && anchorLabel) {
      const aSpan = document.createElement('span');
      aSpan.setAttribute('data-xplus', 'sparkline-anchor-legend');
      aSpan.style.display = 'inline-flex';
      aSpan.style.alignItems = 'center';
      aSpan.style.gap = '3px';
      aSpan.style.color = palette.anchor;

      const dotMark = document.createElement('span');
      dotMark.style.width = '5px';
      dotMark.style.height = '5px';
      dotMark.style.borderRadius = '50%';
      dotMark.style.border = `1.5px solid ${palette.anchor}`;
      dotMark.style.display = 'inline-block';
      dotMark.style.boxSizing = 'border-box';

      const aText = document.createElement('span');
      aText.textContent = anchorLabel;

      aSpan.appendChild(dotMark);
      aSpan.appendChild(aText);
      centerMeta.appendChild(aSpan);
    }

    const maxLabel = document.createElement('span');
    maxLabel.setAttribute('data-xplus', 'sparkline-max');
    maxLabel.textContent = dom.formatCount(geo.maxV);

    axisRow.appendChild(minLabel);
    axisRow.appendChild(centerMeta);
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
      popoverEl.style.width = '356px';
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
      const series = delta.series;
      const multiDay = series.length >= 2 && (series[series.length - 1][0] - series[0][0]) > 20 * 3600000;
      const anchorTime = formatSampleTime(delta.ref[0], multiDay);

      activeTrigger = triggerEl;
      if (pinMode) pinned = true;

      pop.style.backgroundColor = palette.bg;
      pop.style.color = palette.text;
      pop.style.border = `1px solid ${palette.border}`;
      pop.style.boxShadow = palette.shadow;

      while (pop.firstChild) pop.removeChild(pop.firstChild);

      // 1. Header with 2-line subtitle (anchor recent window + full tracking context)
      const header = document.createElement('div');
      header.style.display = 'flex';
      header.style.alignItems = 'flex-start';
      header.style.justifyContent = 'space-between';
      header.style.gap = '8px';
      header.style.marginBottom = '9px';

      const titleGroup = document.createElement('div');
      titleGroup.style.display = 'flex';
      titleGroup.style.alignItems = 'flex-start';
      titleGroup.style.gap = '6px';
      titleGroup.style.minWidth = '0';

      const iconBox = document.createElement('span');
      iconBox.style.color = palette.accent;
      iconBox.style.display = 'inline-flex';
      iconBox.style.marginTop = '2px';
      iconBox.appendChild(dom.createSvgIcon(PULSE_ICON_PATH, { width: '16px', height: '16px' }));

      const titleCol = document.createElement('div');
      titleCol.style.minWidth = '0';
      const titleLine = document.createElement('div');
      titleLine.style.fontWeight = '700';
      titleLine.style.fontSize = '13px';
      titleLine.textContent = i18n.t('trafficPopoverTitle');
      titleCol.appendChild(titleLine);

      const subLine1 = document.createElement('div');
      subLine1.setAttribute('data-xplus', 'traffic-sub-anchor');
      subLine1.style.fontSize = '11px';
      subLine1.style.fontVariantNumeric = 'tabular-nums';

      if (!delta.isAnchorFirst) {
        subLine1.style.color = palette.text;
        subLine1.style.opacity = '0.88';
        const anchorMeta = i18n.t('trafficAnchorMeta', {
          time: anchorTime,
          span: delta.spanLabel
        });
        subLine1.textContent =
          delta.viewsPerHour && delta.viewsPerHour > 0
            ? `${anchorMeta} · ${i18n.t('trafficRecentRate', { rate: dom.formatCount(delta.viewsPerHour) })}`
            : anchorMeta;
        titleCol.appendChild(subLine1);

        const subLine2 = document.createElement('div');
        subLine2.setAttribute('data-xplus', 'traffic-sub-full');
        subLine2.style.fontSize = '10.5px';
        subLine2.style.color = palette.muted;
        subLine2.style.fontVariantNumeric = 'tabular-nums';
        const totalDv = Math.max(0, Number(delta.totalDv) || 0);
        const totalFmt =
          totalDv < 10000 && typeof dom.formatFullCount === 'function'
            ? dom.formatFullCount(totalDv)
            : dom.formatCount(totalDv);
        const fullMeta = i18n.t('trafficFullMeta', {
          span: delta.totalSpanLabel || delta.spanLabel,
          count: delta.sampleCount,
          total: totalFmt
        });
        subLine2.textContent =
          delta.totalViewsPerHour && delta.totalViewsPerHour > 0
            ? `${fullMeta} (${i18n.t('trafficRateViews', { rate: dom.formatCount(delta.totalViewsPerHour) })})`
            : fullMeta;
        titleCol.appendChild(subLine2);
      } else {
        subLine1.style.color = palette.muted;
        const firstMeta = i18n.t('trafficFirstMeta', {
          time: anchorTime,
          span: delta.spanLabel,
          count: delta.sampleCount
        });
        subLine1.textContent =
          delta.viewsPerHour && delta.viewsPerHour > 0
            ? `${firstMeta} · ${i18n.t('trafficRateViews', { rate: dom.formatCount(delta.viewsPerHour) })}`
            : firstMeta;
        titleCol.appendChild(subLine1);
      }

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
      closeBtn.style.flexShrink = '0';
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        hidePopover();
      });

      header.appendChild(titleGroup);
      header.appendChild(closeBtn);
      pop.appendChild(header);

      // 2. 4-Metric Interactive KPI Grid (click any card to switch the sparkline below)
      const kpiGrid = document.createElement('div');
      kpiGrid.style.display = 'grid';
      kpiGrid.style.gridTemplateColumns = 'repeat(4, 1fr)';
      kpiGrid.style.gap = '6px';
      kpiGrid.style.marginBottom = '8px';

      const kpis = [
        { key: 'views', idx: 1, label: i18n.t('trafficMetricViews'), d: delta.dv, cur: delta.current[1] },
        { key: 'likes', idx: 2, label: i18n.t('trafficMetricLikes'), d: delta.dl, cur: delta.current[2] },
        { key: 'bookmarks', idx: 3, label: i18n.t('trafficMetricBookmarks'), d: delta.db, cur: delta.current[3] },
        { key: 'reposts', idx: 4, label: i18n.t('trafficMetricReposts'), d: delta.dr, cur: delta.current[4] }
      ];

      let selectedMetricIdx = 1; // Always default to Views when opening popover
      const cardEntries = [];
      const sparklineSlot = document.createElement('div');
      sparklineSlot.setAttribute('data-xplus', 'sparkline-slot');

      const renderActiveSparkline = () => {
        const activeKpi = kpis.find((item) => item.idx === selectedMetricIdx) || kpis[0];
        for (const entry of cardEntries) {
          const isActive = entry.kpi.idx === selectedMetricIdx;
          entry.el.setAttribute('aria-pressed', isActive ? 'true' : 'false');
          entry.el.setAttribute('data-active', isActive ? '1' : '0');
          entry.el.style.border = `1px solid ${isActive ? palette.accent : palette.border}`;
          entry.el.style.backgroundColor = isActive ? palette.activeCardBg : palette.cardBg;
        }
        while (sparklineSlot.firstChild) sparklineSlot.removeChild(sparklineSlot.firstChild);
        if (series.length >= 2) {
          sparklineSlot.appendChild(
            createSparklineSvg(series, palette, dom, {
              valueIndex: selectedMetricIdx,
              anchorIndex: typeof delta.refIndex === 'number' ? delta.refIndex : -1,
              metricLabel: activeKpi.label,
              anchorLabel: i18n.t('trafficAnchorLabel', { time: anchorTime })
            })
          );
        }
      };

      for (const k of kpis) {
        const card = document.createElement('div');
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');
        card.setAttribute('data-xplus-kpi', k.key);
        card.setAttribute('title', i18n.t('trafficCardSwitchHint', { metric: k.label }));
        card.style.backgroundColor = palette.cardBg;
        card.style.border = `1px solid ${palette.border}`;
        card.style.borderRadius = '8px';
        card.style.padding = '5px 4px';
        card.style.textAlign = 'center';
        card.style.fontVariantNumeric = 'tabular-nums';
        card.style.cursor = 'pointer';
        card.style.userSelect = 'none';
        card.style.transition = 'border-color 0.15s ease, background-color 0.15s ease';

        const lbl = document.createElement('div');
        lbl.style.fontSize = '10px';
        lbl.style.color = palette.muted;
        lbl.textContent = k.label;

        const inc = document.createElement('div');
        inc.setAttribute('data-xplus-kpi-delta', k.key);
        inc.style.fontSize = '12px';
        inc.style.fontWeight = '700';
        inc.style.whiteSpace = 'nowrap';
        inc.style.color = k.d > 0 ? palette.green : (k.d < 0 ? palette.red : palette.muted);
        inc.textContent = formatKpiDelta(k.d, dom);

        const total = document.createElement('div');
        total.style.fontSize = '10.5px';
        total.style.color = palette.text;
        total.style.opacity = '0.85';
        total.textContent = dom.formatCount(k.cur);

        card.appendChild(lbl);
        card.appendChild(inc);
        card.appendChild(total);

        const activateCard = (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (selectedMetricIdx !== k.idx) {
            selectedMetricIdx = k.idx;
            renderActiveSparkline();
          }
        };
        card.addEventListener('click', activateCard);
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') activateCard(e);
        });

        cardEntries.push({ kpi: k, el: card });
        kpiGrid.appendChild(card);
      }
      pop.appendChild(kpiGrid);

      // 3. Interactive Multi-Metric SVG Sparkline
      renderActiveSparkline();
      if (series.length >= 2) {
        pop.appendChild(sparklineSlot);
      }

      // 4. Recent Snapshot History Table (up to 6 most recent points, newest first, 4-metric step deltas)
      const tableWrap = document.createElement('div');
      tableWrap.setAttribute('data-xplus', 'traffic-table');
      tableWrap.style.borderTop = `1px solid ${palette.border}`;
      tableWrap.style.paddingTop = '6px';

      const startIdx = Math.max(0, series.length - 6);
      const gridCols = multiDay
        ? '1.55fr 1.5fr 0.95fr 0.95fr 0.95fr'
        : '1.05fr 1.6fr 1.05fr 1.05fr 1.05fr';

      const headerRow = document.createElement('div');
      headerRow.style.display = 'grid';
      headerRow.style.gridTemplateColumns = gridCols;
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

      const createMetricCell = (val, stepDelta, colKey, isViewsCol) => {
        const cell = document.createElement('span');
        cell.setAttribute('data-xplus-col', colKey);
        cell.style.display = 'inline-flex';
        cell.style.alignItems = 'baseline';
        cell.style.whiteSpace = 'nowrap';
        cell.style.minWidth = '0';

        const main = document.createElement('span');
        main.textContent = dom.formatCount(val);
        cell.appendChild(main);

        if (stepDelta === null && isViewsCol) {
          const baseTag = document.createElement('span');
          baseTag.setAttribute('data-xplus-step-delta', colKey);
          baseTag.style.marginLeft = '2px';
          baseTag.style.fontSize = '10px';
          baseTag.style.color = palette.muted;
          baseTag.textContent = `(${i18n.t('trafficBaseline')})`;
          cell.appendChild(baseTag);
        } else if (stepDelta !== null && stepDelta !== 0) {
          const dTag = document.createElement('span');
          dTag.setAttribute('data-xplus-step-delta', colKey);
          dTag.style.marginLeft = '2px';
          dTag.style.fontSize = '10px';
          dTag.style.fontWeight = '600';
          dTag.style.color = stepDelta > 0 ? palette.green : palette.red;
          dTag.textContent = formatTableDelta(stepDelta, dom);
          cell.appendChild(dTag);
        }

        return cell;
      };

      for (let i = series.length - 1; i >= startIdx; i--) {
        const cur = series[i];
        const prev = i > 0 ? series[i - 1] : null;
        const stepDv = prev ? cur[1] - prev[1] : null;
        const stepDl = prev ? cur[2] - prev[2] : null;
        const stepDb = prev ? cur[3] - prev[3] : null;
        const stepDr = prev ? cur[4] - prev[4] : null;
        const isAnchorRow = typeof delta.refIndex === 'number' && i === delta.refIndex;

        const row = document.createElement('div');
        row.setAttribute('data-xplus-row', String(i));
        if (isAnchorRow) row.setAttribute('data-xplus-anchor-row', '1');
        row.style.display = 'grid';
        row.style.gridTemplateColumns = gridCols;
        row.style.gap = '4px';
        row.style.fontSize = '11px';
        row.style.fontVariantNumeric = 'tabular-nums';
        row.style.padding = '2px 0';

        const timeLabel = formatSampleTime(cur[0], multiDay);
        const cTime = document.createElement('span');
        cTime.style.whiteSpace = 'nowrap';
        cTime.style.display = 'inline-flex';
        cTime.style.alignItems = 'center';
        cTime.style.gap = '3px';
        if (isAnchorRow) {
          cTime.style.color = palette.anchor;
          cTime.style.fontWeight = '600';
          cTime.setAttribute('title', i18n.t('trafficAnchorBadgeTip', { time: timeLabel }));
          const aDot = document.createElement('span');
          aDot.style.width = '4.5px';
          aDot.style.height = '4.5px';
          aDot.style.borderRadius = '50%';
          aDot.style.backgroundColor = palette.anchor;
          aDot.style.flexShrink = '0';
          cTime.appendChild(aDot);
          const tSpan = document.createElement('span');
          tSpan.textContent = timeLabel;
          cTime.appendChild(tSpan);
        } else {
          cTime.style.color = palette.muted;
          cTime.textContent = timeLabel;
        }

        const cViews = createMetricCell(cur[1], stepDv, 'views', true);
        const cLikes = createMetricCell(cur[2], stepDl, 'likes', false);
        const cBm = createMetricCell(cur[3], stepDb, 'bookmarks', false);
        const cRt = createMetricCell(cur[4], stepDr, 'reposts', false);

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

    function upsertDeltaBadge(article, attrKey, mountSpec, deltaVal, liveData, opts = {}) {
      const existing = article.querySelector(`[data-xplus="${attrKey}"]`);
      const anchorEl = mountSpec && mountSpec.anchor ? mountSpec.anchor : null;
      const mountMode = (mountSpec && mountSpec.mode) || 'after';
      const insideBmGroup = Boolean(mountSpec && mountSpec.insideBmGroup);

      if (!anchorEl || !deltaVal || deltaVal <= 0) {
        if (existing) existing.remove();
        return;
      }

      const { delta, theme, dom, i18n } = liveData;
      const isFocal = Boolean(opts.isFocalDetail);
      const isNext = opts.frontendMode === 'next';
      const tweetId = opts.tweetId || '';
      const color = theme === 'light' ? 'rgb(0, 135, 90)' : 'rgb(0, 186, 124)';
      const text = `+${dom.formatCount(deltaVal)}`;
      const series = Array.isArray(delta.series) ? delta.series : [];
      const multiDay = series.length >= 2 && (series[series.length - 1][0] - series[0][0]) > 20 * 3600000;
      const anchorTime = delta.ref ? formatSampleTime(delta.ref[0], multiDay) : '';
      const fmtFull = typeof dom.formatFullCount === 'function' ? dom.formatFullCount : dom.formatCount;
      const totalMetricDelta = Math.max(0, Number(opts.totalDeltaVal !== undefined ? opts.totalDeltaVal : deltaVal) || 0);
      const tip = anchorTime
        ? (!delta.isAnchorFirst
            ? i18n.t('trafficDeltaTipAnchor', {
                delta: fmtFull(deltaVal),
                time: anchorTime,
                span: delta.spanLabel,
                total: fmtFull(totalMetricDelta)
              })
            : i18n.t('trafficDeltaTipFirst', {
                delta: fmtFull(deltaVal),
                time: anchorTime,
                span: delta.spanLabel
              }))
        : i18n.t('trafficDeltaTip', {
            delta: fmtFull(deltaVal),
            span: delta.spanLabel
          });

      let btn = existing;
      if (!btn) {
        // Use <span role="button"> so mounting inside host <button class="x-engagement-button">
        // produces valid HTML while still intercepting click/keyboard before React root delegation.
        btn = document.createElement('span');
        btn.setAttribute('role', 'button');
        btn.setAttribute('tabindex', '0');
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

        const togglePinnedPopover = (e) => {
          e.preventDefault();
          e.stopPropagation();
          clearTimers();
          if (pinned && activeTrigger === btn && popoverEl && popoverEl.style.display !== 'none') {
            hidePopover();
          } else if (btn.__xplusTrafficLive) {
            showPopoverForTrigger(btn, btn.__xplusTrafficLive, true);
          }
        };

        btn.addEventListener('click', togglePinnedPopover);
        btn.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            togglePinnedPopover(e);
          }
        });

        if (mountMode === 'append') {
          anchorEl.appendChild(btn);
        } else {
          anchorEl.after(btn);
        }
      } else if (mountMode === 'append') {
        if (btn.parentElement !== anchorEl) {
          anchorEl.appendChild(btn);
        }
      } else if (anchorEl.nextElementSibling !== btn) {
        anchorEl.after(btn);
      }

      if (opts.ensureInlineRow && mountMode === 'after' && anchorEl.parentElement) {
        if (anchorEl.parentElement.getAttribute('data-xplus-delta-row') !== '1') {
          anchorEl.parentElement.setAttribute('data-xplus-delta-row', '1');
          anchorEl.parentElement.style.display = 'flex';
          anchorEl.parentElement.style.alignItems = 'center';
        }
      }

      if (tweetId) btn.setAttribute('data-xplus-tid', tweetId);
      if (isNext) {
        // Strict horizontal midline alignment on x-web: zero vertical offset, compact 11px / line-height 1
        btn.style.fontSize = '11px';
        btn.style.lineHeight = '1';
        btn.style.position = 'static';
        btn.style.top = '';
        btn.style.marginTop = '0px';
        btn.style.verticalAlign = 'middle';
        btn.style.alignSelf = 'center';
        btn.style.padding = '0 1px';
        btn.style.marginLeft = insideBmGroup ? '0px' : '3px';
        btn.style.marginRight = '0px';
      } else if (isFocal) {
        btn.style.position = 'relative';
        btn.style.fontSize = attrKey === 'delta-views' ? '12px' : '11.5px';
        btn.style.lineHeight = attrKey === 'delta-views' ? '20px' : '18px';
        btn.style.top = '0px';
        btn.style.marginTop = '';
        btn.style.verticalAlign = '';
        btn.style.alignSelf = '';
        btn.style.marginLeft = attrKey === 'delta-views' ? '5px' : '3px';
        btn.style.marginRight = '0px';
      } else {
        btn.style.position = 'relative';
        btn.style.fontSize = '10.5px';
        btn.style.lineHeight = '16px';
        btn.style.top = '1px';
        btn.style.marginTop = '';
        btn.style.verticalAlign = '';
        btn.style.alignSelf = '';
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

    function removeArticleDeltas(article, adapter, slots, isNext) {
      article.querySelectorAll(
        '[data-xplus="delta-repost"], [data-xplus="delta-like"], [data-xplus="delta-views"], [data-xplus="delta-bookmark"]'
      ).forEach((el) => el.remove());
      if (isNext && slots && slots.bookmarkBtn && adapter && typeof adapter.cleanupBookmarkGroupIfEmpty === 'function') {
        adapter.cleanupBookmarkGroupIfEmpty(slots.bookmarkBtn);
      }
    }

    return {
      id: 'trafficMonitor',
      order: 40,

      render(ctx) {
        const {
          article,
          adapter,
          frontendMode,
          meta,
          rec,
          slots,
          theme,
          isFocalDetail,
          focalMeta,
          config,
          dom,
          i18n,
          trafficDB
        } = ctx;
        const isNext = frontendMode === 'next';

        if (!config.enableTrafficMonitor || !rec || !meta || !trafficDB) {
          removeArticleDeltas(article, adapter, slots, isNext);
          return;
        }

        if (!trafficDB.isLoadedSync(meta.tweetId)) {
          queuePreload(trafficDB, meta.tweetId);
          return;
        }

        const history = trafficDB.getRecordSync(meta.tweetId);
        if (!history || !Array.isArray(history.samples) || history.samples.length === 0) {
          removeArticleDeltas(article, adapter, slots, isNext);
          return;
        }

        const lastStored = history.samples[history.samples.length - 1];
        const liveTuple = trafficDBMod.buildSampleTuple(rec, Date.now(), lastStored);
        const anchorMinutes = Number(config.trafficAnchorMinutes) || 60;
        const delta = trafficDBMod.computeTrafficDelta(history.samples, liveTuple, Date.now(), {
          anchorGapMs: anchorMinutes * 60 * 1000
        });
        if (!delta || !delta.hasGrowth) {
          removeArticleDeltas(article, adapter, slots, isNext);
          return;
        }

        const liveData = { delta, theme, dom, i18n };
        let viewsAnchor = null;
        if (isFocalDetail) {
          const fm =
            focalMeta ||
            (adapter && typeof adapter.findFocalMetaRow === 'function'
              ? adapter.findFocalMetaRow(article, meta, slots)
              : (typeof dom.findFocalMetaRow === 'function' ? dom.findFocalMetaRow(article, meta, slots) : null));
          viewsAnchor = (fm && fm.viewsEl) || article.querySelector('[data-xplus="focal-views"]') || null;
        } else {
          viewsAnchor = article.querySelector('[data-xplus-views]');
        }

        let repostMount = { mode: 'after', anchor: slots.retweetBtn };
        let likeMount = { mode: 'after', anchor: slots.likeBtn };
        let viewsMount = { mode: 'after', anchor: viewsAnchor };
        let bookmarkMount = { mode: 'after', anchor: slots.bookmarkBtn };

        if (isNext) {
          // Place repost/like deltas right next to the innermost count inside the button (eliminates px-2 gap)
          if (slots.retweetBtn) {
            const qBadge = slots.retweetBtn.querySelector('[data-xplus="quote-split"]');
            const rtCountEl = adapter && typeof adapter.findNativeCountEl === 'function'
              ? adapter.findNativeCountEl(slots.retweetBtn)
              : null;
            if (rtCountEl && adapter && typeof adapter.ensureInlineCountContainer === 'function') {
              adapter.ensureInlineCountContainer(rtCountEl, slots.retweetBtn);
            }
            if (qBadge) {
              repostMount = { mode: 'after', anchor: qBadge };
            } else if (rtCountEl) {
              repostMount = { mode: 'append', anchor: rtCountEl };
            } else {
              repostMount = { mode: 'append', anchor: slots.retweetBtn };
            }
          }

          if (slots.likeBtn) {
            const likeCountEl = adapter && typeof adapter.findNativeCountEl === 'function'
              ? adapter.findNativeCountEl(slots.likeBtn)
              : null;
            if (likeCountEl && adapter && typeof adapter.ensureInlineCountContainer === 'function') {
              adapter.ensureInlineCountContainer(likeCountEl, slots.likeBtn);
            }
            likeMount = { mode: 'append', anchor: likeCountEl || slots.likeBtn };
          }

          // Place bookmark delta inside unified [data-xplus="bm-group"] (or native focal count container)
          // so [icon], count, and +N share the exact same vertical midline.
          if (slots.bookmarkBtn) {
            const existingBmGroup = slots.bookmarkBtn.querySelector('[data-xplus="bm-group"]');
            if (existingBmGroup) {
              bookmarkMount = { mode: 'append', anchor: existingBmGroup, insideBmGroup: true };
            } else if (delta.db > 0) {
              const hasNativeBm = adapter && typeof adapter.hasNativeCountText === 'function'
                ? adapter.hasNativeCountText(slots.bookmarkBtn)
                : false;
              if (hasNativeBm) {
                const bmCountEl = adapter && typeof adapter.findNativeCountEl === 'function'
                  ? adapter.findNativeCountEl(slots.bookmarkBtn)
                  : null;
                bookmarkMount = { mode: 'append', anchor: bmCountEl || slots.bookmarkBtn, insideBmGroup: false };
              } else if (adapter && typeof adapter.ensureBookmarkGroup === 'function') {
                const group = adapter.ensureBookmarkGroup(slots.bookmarkBtn, { isFocalDetail });
                bookmarkMount = { mode: 'append', anchor: group || slots.bookmarkBtn, insideBmGroup: Boolean(group) };
              } else {
                bookmarkMount = { mode: 'append', anchor: slots.bookmarkBtn, insideBmGroup: false };
              }
            } else {
              bookmarkMount = { mode: 'append', anchor: null, insideBmGroup: false };
            }
          }
        }

        const badgeOpts = {
          isFocalDetail,
          frontendMode,
          tweetId: meta.tweetId,
          ensureInlineRow: isNext && !isFocalDetail
        };
        upsertDeltaBadge(article, 'delta-repost', repostMount, delta.dr, liveData, {
          ...badgeOpts,
          totalDeltaVal: delta.totalDr
        });
        upsertDeltaBadge(article, 'delta-like', likeMount, delta.dl, liveData, {
          ...badgeOpts,
          totalDeltaVal: delta.totalDl
        });
        upsertDeltaBadge(article, 'delta-views', viewsMount, delta.dv, liveData, {
          ...badgeOpts,
          totalDeltaVal: delta.totalDv
        });
        upsertDeltaBadge(article, 'delta-bookmark', bookmarkMount, delta.db, liveData, {
          isFocalDetail,
          frontendMode,
          tweetId: meta.tweetId,
          ensureInlineRow: false,
          totalDeltaVal: delta.totalDb
        });

        if (isNext && (!delta.db || delta.db <= 0) && slots.bookmarkBtn && adapter && typeof adapter.cleanupBookmarkGroupIfEmpty === 'function') {
          adapter.cleanupBookmarkGroupIfEmpty(slots.bookmarkBtn);
        }
      },

      cleanup(root) {
        hidePopover();
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll(
          '[data-xplus="delta-repost"], [data-xplus="delta-like"], [data-xplus="delta-views"], [data-xplus="delta-bookmark"], [data-xplus="traffic-popover"]'
        ).forEach((el) => el.remove());
        root.querySelectorAll('[data-xplus-delta-row="1"]').forEach((el) => {
          el.style.display = '';
          el.style.alignItems = '';
          el.removeAttribute('data-xplus-delta-row');
        });
      }
    };
  }

  const exported = Object.freeze({
    createTrafficMonitorModule,
    computeSparklineGeometry,
    formatSampleTime,
    formatKpiDelta,
    formatTableDelta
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
