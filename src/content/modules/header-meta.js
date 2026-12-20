(() => {
  'use strict';

  const FONT_STACK =
    'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';
  const SENSITIVE_COLOR = 'rgb(245, 158, 11)';

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  /**
   * Format exact post timestamp cleanly (same-year compact MM-DD HH:mm, else YYYY-MM-DD HH:mm).
   * @param {number} ms
   * @param {number} [nowYear]
   */
  function formatExactTimestamp(ms, nowYear = new Date().getFullYear()) {
    if (!Number.isFinite(ms)) return null;
    const d = new Date(ms);
    const yyyy = d.getFullYear();
    const mm = pad2(d.getMonth() + 1);
    const dd = pad2(d.getDate());
    const hh = pad2(d.getHours());
    const mi = pad2(d.getMinutes());
    const ss = pad2(d.getSeconds());
    return {
      short: yyyy === nowYear ? `${mm}-${dd} ${hh}:${mi}` : `${yyyy}-${mm}-${dd} ${hh}:${mi}`,
      full: `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`
    };
  }

  function restoreNativeTime(timeLink, timeEl) {
    if (timeEl && timeEl.getAttribute('data-xplus-time-hidden') === '1') {
      timeEl.style.display = '';
      timeEl.removeAttribute('data-xplus-time-hidden');
    }
    if (timeLink) {
      if (timeLink.getAttribute('data-xplus-time-font-zero') === '1') {
        timeLink.style.fontSize = '';
        timeLink.removeAttribute('data-xplus-time-font-zero');
      }
      const exactSpan = timeLink.querySelector('[data-xplus="exact-time"]');
      if (exactSpan) exactSpan.remove();
    }
  }

  function getHeaderTypography(timeLink) {
    if (typeof window !== 'undefined' && timeLink && typeof window.getComputedStyle === 'function') {
      const cs = window.getComputedStyle(timeLink);
      return {
        fontSize: cs.fontSize || '15px',
        lineHeight: cs.lineHeight || '20px',
        fontFamily: cs.fontFamily || FONT_STACK
      };
    }
    return {
      fontSize: '15px',
      lineHeight: '20px',
      fontFamily: FONT_STACK
    };
  }

  function createHeaderMetaModule() {
    return {
      id: 'headerMeta',
      order: 30,

      render(ctx) {
        const { article, adapter, meta, rec, slots, baseColor, isFocalDetail, focalMeta, config, dom, i18n } = ctx;
        const existingMeta = article.querySelector('[data-xplus="header-meta"]');

        if (!meta.timeLink) {
          if (existingMeta) existingMeta.remove();
          return;
        }

        const typo = getHeaderTypography(meta.timeLink);
        const items = [];

        // Exact timestamp: either replace native relative time cleanly in-place (React-safe for both
        // Classic <time> / Next child <span> and Next bare text node), or append beside it.
        const tsMs =
          (rec && typeof rec.createdAtMs === 'number' ? rec.createdAtMs : NaN) ||
          (meta.timeEl && typeof meta.timeEl.getAttribute === 'function'
            ? Date.parse(meta.timeEl.getAttribute('datetime') || '')
            : NaN);
        const formattedTime = config.showExactTime ? formatExactTimestamp(tsMs) : null;

        if (formattedTime && config.replaceRelativeTime) {
          let exactSpan = meta.timeLink.querySelector('[data-xplus="exact-time"]');
          if (meta.timeEl) {
            if (meta.timeLink.getAttribute('data-xplus-time-font-zero') === '1') {
              meta.timeLink.style.fontSize = '';
              meta.timeLink.removeAttribute('data-xplus-time-font-zero');
            }
            if (meta.timeEl.getAttribute('data-xplus-time-hidden') !== '1') {
              meta.timeEl.style.display = 'none';
              meta.timeEl.setAttribute('data-xplus-time-hidden', '1');
            }
          } else {
            // Bare text node inside Next-Web <a>: collapse parent font-size to 0 without touching React's text node
            if (meta.timeLink.getAttribute('data-xplus-time-font-zero') !== '1') {
              meta.timeLink.style.fontSize = '0';
              meta.timeLink.setAttribute('data-xplus-time-font-zero', '1');
            }
          }
          if (!exactSpan) {
            exactSpan = document.createElement('span');
            exactSpan.setAttribute('data-xplus', 'exact-time');
            exactSpan.style.display = 'inline-block';
            exactSpan.style.fontFamily = typo.fontFamily;
            exactSpan.style.letterSpacing = '-0.01em';
            exactSpan.style.color = 'inherit';
            exactSpan.style.verticalAlign = 'baseline';
            exactSpan.style.position = 'relative';
            exactSpan.style.fontVariantNumeric = 'tabular-nums';
            exactSpan.style.whiteSpace = 'nowrap';
            if (meta.timeEl) {
              meta.timeEl.after(exactSpan);
            } else {
              meta.timeLink.appendChild(exactSpan);
            }
          }
          exactSpan.setAttribute('data-xplus-tid', meta.tweetId);
          exactSpan.style.fontSize = isFocalDetail ? '14px' : '12.5px';
          exactSpan.style.lineHeight = isFocalDetail ? '20px' : '16px';
          exactSpan.style.opacity = isFocalDetail ? '1' : '0.86';
          exactSpan.style.top = isFocalDetail ? '0px' : '1px';
          if (exactSpan.textContent !== formattedTime.short) {
            exactSpan.textContent = formattedTime.short;
          }
          if (exactSpan.getAttribute('title') !== formattedTime.full) {
            exactSpan.setAttribute('title', formattedTime.full);
          }
        } else {
          restoreNativeTime(meta.timeLink, meta.timeEl);
          if (formattedTime) {
            items.push({
              key: `ts:${formattedTime.short}`,
              text: formattedTime.short,
              title: formattedTime.full,
              accent: false
            });
          }
        }

        if (config.showSource && rec && rec.source) {
          items.push({
            key: `src:${rec.source}`,
            text: rec.source,
            title: rec.source,
            accent: false
          });
        }

        if (config.showFlags && rec) {
          if (typeof rec.editCount === 'number' && rec.editCount > 0) {
            items.push({
              key: `edit:${rec.editCount}`,
              text: `\u270E${rec.editCount}`,
              title: i18n.t('editedTitle', { count: rec.editCount }),
              accent: false
            });
          }
          if (rec.possiblySensitive === true) {
            items.push({
              key: `sens:${i18n.lang}`,
              text: `\u26A0 ${i18n.t('sensitiveLabel')}`,
              title: i18n.t('sensitiveTitle'),
              accent: true
            });
          }
        }

        if (items.length === 0) {
          if (existingMeta) existingMeta.remove();
          return;
        }

        const fm = isFocalDetail
          ? (focalMeta ||
            (adapter && typeof adapter.findFocalMetaRow === 'function'
              ? adapter.findFocalMetaRow(article, meta, slots)
              : (typeof dom.findFocalMetaRow === 'function' ? dom.findFocalMetaRow(article, meta, slots) : null)))
          : null;
        const mountAtFocalRowEnd = Boolean(isFocalDetail && fm && fm.row);

        const signature = items.map((item) => item.key).join('|');
        let container = existingMeta;

        if (!container) {
          container = document.createElement('span');
          container.setAttribute('data-xplus', 'header-meta');
          container.style.display = 'inline-flex';
          container.style.alignItems = 'baseline';
          container.style.gap = '4px';
          container.style.marginLeft = '4px';
          container.style.fontFamily = typo.fontFamily;
          container.style.letterSpacing = '-0.01em';
          container.style.position = 'relative';
          container.style.fontVariantNumeric = 'tabular-nums';
          container.style.whiteSpace = 'nowrap';
          container.style.flexShrink = '0';
          if (mountAtFocalRowEnd) {
            fm.row.appendChild(container);
          } else {
            meta.timeLink.after(container);
          }
        } else if (mountAtFocalRowEnd && container.parentElement !== fm.row) {
          fm.row.appendChild(container);
        }

        container.setAttribute('data-xplus-tid', meta.tweetId);
        container.style.fontSize = isFocalDetail ? '14px' : '12.5px';
        container.style.lineHeight = isFocalDetail ? '20px' : '16px';
        container.style.opacity = isFocalDetail ? '0.92' : '0.86';
        container.style.top = isFocalDetail ? '0px' : '1px';

        if (container.style.color !== baseColor) {
          container.style.color = baseColor;
        }

        if (container.getAttribute('data-xplus-sig') !== signature) {
          container.setAttribute('data-xplus-sig', signature);
          while (container.firstChild) container.removeChild(container.firstChild);

          for (const item of items) {
            const sep = document.createElement('span');
            sep.setAttribute('aria-hidden', 'true');
            sep.textContent = '\u00B7';
            container.appendChild(sep);

            const pill = document.createElement('span');
            pill.textContent = item.text;
            pill.setAttribute('title', item.title);
            if (item.accent) {
              pill.style.color = SENSITIVE_COLOR;
              pill.style.fontWeight = '500';
            }
            container.appendChild(pill);
          }
        }
      },

      cleanup(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('[data-xplus="header-meta"]').forEach((el) => el.remove());
        root.querySelectorAll('[data-xplus="exact-time"]').forEach((el) => el.remove());
        root.querySelectorAll('[data-xplus-time-hidden="1"]').forEach((el) => {
          el.style.display = '';
          el.removeAttribute('data-xplus-time-hidden');
        });
        root.querySelectorAll('[data-xplus-time-font-zero="1"]').forEach((el) => {
          el.style.fontSize = '';
          el.removeAttribute('data-xplus-time-font-zero');
        });
      }
    };
  }

  const exported = Object.freeze({
    createHeaderMetaModule,
    formatExactTimestamp
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.headerMetaModule = exported;

  if (root.__XPlusNS.kernel) {
    root.__XPlusNS.kernel.registerModule(createHeaderMetaModule());
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
