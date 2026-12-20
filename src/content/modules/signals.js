(() => {
  'use strict';

  const FONT_STACK =
    'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';

  const BOOKMARK_ICON_PATH =
    'M4 4.5C4 3.12 5.12 2 6.5 2h11C18.88 2 20 3.12 20 4.5v18.44l-8-5.71-8 5.71V4.5z';
  const TRENDING_UP_ICON_PATH =
    'M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6h-6z';

  // Tuned thresholds to surface genuine signal without small-sample noise
  const SAVE_MIN_LIKES = 5;
  const SAVE_MIN_BOOKMARKS = 3;
  const SAVE_RATIO_THRESHOLD = 30; // >= 30% bookmark-to-like ratio

  const BREAKOUT_MIN_FOLLOWERS = 100;
  const BREAKOUT_MIN_VIEWS = 1000;
  const BREAKOUT_MULT_THRESHOLD = 5; // >= 5x views-to-followers multiplier

  function formatMultiplier(mult) {
    if (!Number.isFinite(mult) || mult <= 0) return '';
    if (mult >= 100) return String(Math.round(mult));
    const fixed = mult.toFixed(1);
    return fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed;
  }

  /**
   * Compute high-save ratio, breakout reach multiplier, and quote split metadata.
   * Pure helper exported for unit testing.
   * @param {Record<string, any> | undefined} rec
   * @param {Record<string, any> | undefined} author
   */
  function computeSignals(rec, author) {
    if (!rec || typeof rec !== 'object') {
      return {
        saveRatioPct: null,
        isHighSave: false,
        breakoutMult: null,
        isBreakout: false,
        hasQuotes: false
      };
    }

    let saveRatioPct = null;
    if (
      typeof rec.likes === 'number' &&
      typeof rec.bookmarks === 'number' &&
      rec.likes >= SAVE_MIN_LIKES &&
      rec.bookmarks >= SAVE_MIN_BOOKMARKS
    ) {
      saveRatioPct = (rec.bookmarks / rec.likes) * 100;
    }

    let breakoutMult = null;
    if (
      author &&
      typeof author.followers === 'number' &&
      typeof rec.views === 'number' &&
      author.followers >= BREAKOUT_MIN_FOLLOWERS &&
      rec.views >= BREAKOUT_MIN_VIEWS
    ) {
      breakoutMult = rec.views / author.followers;
    }

    return {
      saveRatioPct,
      isHighSave: saveRatioPct !== null && saveRatioPct >= SAVE_RATIO_THRESHOLD,
      breakoutMult,
      isBreakout: breakoutMult !== null && breakoutMult >= BREAKOUT_MULT_THRESHOLD,
      hasQuotes: typeof rec.quotes === 'number' && rec.quotes > 0
    };
  }

  function buildPill(iconPath, text, title, palette, dom) {
    const pill = document.createElement('span');
    pill.setAttribute('title', title);
    pill.style.display = 'inline-flex';
    pill.style.alignItems = 'center';
    pill.style.gap = '3px';
    pill.style.height = '18px';
    pill.style.padding = '0 6px';
    pill.style.borderRadius = '9999px';
    pill.style.fontFamily = FONT_STACK;
    pill.style.fontSize = '11.5px';
    pill.style.lineHeight = '14px';
    pill.style.fontWeight = '600';
    pill.style.fontVariantNumeric = 'tabular-nums';
    pill.style.whiteSpace = 'nowrap';
    pill.style.flexShrink = '0';
    pill.style.color = palette.color;
    pill.style.backgroundColor = palette.bg;
    pill.style.border = `1px solid ${palette.border}`;
    pill.style.cursor = 'default';

    pill.appendChild(dom.createSvgIcon(iconPath, { width: '11px', height: '11px' }));
    const label = document.createElement('span');
    label.textContent = text;
    pill.appendChild(label);
    return pill;
  }

  function createSignalsModule() {
    return {
      id: 'signals',
      order: 33,

      render(ctx) {
        const {
          article,
          adapter,
          frontendMode,
          meta,
          rec,
          author,
          slots,
          theme,
          isFocalDetail,
          focalMeta,
          config,
          dom,
          i18n
        } = ctx;
        const sig = computeSignals(rec, author);
        const isLight = theme === 'light';

        // 1. Signal pill strip (High-Save & Breakout)
        const existingStrip = article.querySelector('[data-xplus="signals-strip"]');
        const pills = [];

        if (config.showSignals && rec) {
          if (sig.isHighSave) {
            const pct = Math.round(sig.saveRatioPct);
            pills.push({
              key: `save:${pct}:${i18n.lang}:${theme}`,
              iconPath: BOOKMARK_ICON_PATH,
              text: `${pct}%`,
              title: i18n.t('signalSaveTitle', {
                pct,
                bookmarks: dom.formatFullCount(rec.bookmarks),
                likes: dom.formatFullCount(rec.likes)
              }),
              palette: isLight
                ? { color: 'rgb(0, 135, 90)', bg: 'rgba(0, 186, 124, 0.11)', border: 'rgba(0, 186, 124, 0.30)' }
                : { color: 'rgb(0, 186, 124)', bg: 'rgba(0, 186, 124, 0.13)', border: 'rgba(0, 186, 124, 0.28)' }
            });
          }

          if (sig.isBreakout) {
            const mult = formatMultiplier(sig.breakoutMult);
            pills.push({
              key: `brk:${mult}:${i18n.lang}:${theme}`,
              iconPath: TRENDING_UP_ICON_PATH,
              text: `${mult}x`,
              title: i18n.t('signalBreakoutTitle', {
                mult,
                views: dom.formatFullCount(rec.views),
                followers: dom.formatFullCount(author.followers)
              }),
              palette: isLight
                ? { color: 'rgb(180, 100, 0)', bg: 'rgba(245, 158, 11, 0.12)', border: 'rgba(245, 158, 11, 0.32)' }
                : { color: 'rgb(255, 173, 31)', bg: 'rgba(255, 173, 31, 0.13)', border: 'rgba(255, 173, 31, 0.28)' }
            });
          }
        }

        let headerAnchor = null;
        let focalRow = null;
        if (isFocalDetail) {
          const fm =
            focalMeta ||
            (adapter && typeof adapter.findFocalMetaRow === 'function'
              ? adapter.findFocalMetaRow(article, meta, slots)
              : (typeof dom.findFocalMetaRow === 'function' ? dom.findFocalMetaRow(article, meta, slots) : null));
          if (fm && fm.row) {
            focalRow = fm.row;
            if (focalRow.getAttribute('data-xplus-focal-row') !== '1') {
              focalRow.setAttribute('data-xplus-focal-row', '1');
              focalRow.style.flexWrap = 'wrap';
              focalRow.style.rowGap = '4px';
            }
            const erEl = article.querySelector('[data-xplus="focal-er"]');
            const deltaV = article.querySelector('[data-xplus="delta-views"]');
            const fViews = article.querySelector('[data-xplus="focal-views"]');
            if (erEl && erEl.parentElement === focalRow) headerAnchor = erEl;
            else if (deltaV && deltaV.parentElement === focalRow) headerAnchor = deltaV;
            else if (fm.viewsEl && fm.viewsEl.parentElement === focalRow) headerAnchor = fm.viewsEl;
            else if (fViews && fViews.parentElement === focalRow) headerAnchor = fViews;
            else if (fm.timeSlot && fm.timeSlot.parentElement === focalRow) headerAnchor = fm.timeSlot;
          }
        }
        if (!headerAnchor && !focalRow) {
          headerAnchor =
            article.querySelector('[data-xplus="header-meta"]') ||
            (meta && meta.timeLink) ||
            null;
        }

        if (pills.length === 0 || (!headerAnchor && !focalRow && (!slots.bar || !slots.bar.parentElement))) {
          if (existingStrip) existingStrip.remove();
        } else {
          const signature = pills.map((p) => p.key).join('|');
          let strip = existingStrip;
          if (!strip) {
            strip = document.createElement('span');
            strip.setAttribute('data-xplus', 'signals-strip');
            strip.style.display = 'inline-flex';
            strip.style.alignItems = 'center';
            strip.style.alignSelf = 'center';
            strip.style.gap = '4px';
            strip.style.marginLeft = (headerAnchor || focalRow) ? '6px' : '0';
            strip.style.flexShrink = '0';
            strip.style.whiteSpace = 'nowrap';
            strip.addEventListener('click', (e) => e.stopPropagation());
            if (headerAnchor) {
              headerAnchor.after(strip);
            } else if (focalRow) {
              focalRow.appendChild(strip);
            } else {
              strip.style.display = 'flex';
              strip.style.flexWrap = 'wrap';
              strip.style.marginTop = '8px';
              strip.style.marginBottom = '-2px';
              slots.bar.before(strip);
            }
          } else if (headerAnchor && headerAnchor.nextElementSibling !== strip) {
            headerAnchor.after(strip);
          } else if (!headerAnchor && focalRow && strip.parentElement !== focalRow) {
            focalRow.appendChild(strip);
          } else if (!headerAnchor && !focalRow && slots.bar && strip.nextElementSibling !== slots.bar) {
            slots.bar.before(strip);
          }

          strip.setAttribute('data-xplus-tid', meta.tweetId);
          if (strip.getAttribute('data-xplus-sig') !== signature) {
            strip.setAttribute('data-xplus-sig', signature);
            while (strip.firstChild) strip.removeChild(strip.firstChild);
            for (const p of pills) {
              strip.appendChild(buildPill(p.iconPath, p.text, p.title, p.palette, dom));
            }
          }
        }

        // 2. Quote vs Pure Retweet split on native retweet button
        const rtBtn = slots.retweetBtn;
        if (!rtBtn) return;

        let qBadge = rtBtn.querySelector('[data-xplus="quote-split"]');
        if (!config.showQuoteSplit || !rec) {
          if (qBadge) qBadge.remove();
          return;
        }

        if (rec.retweets !== undefined || rec.quotes !== undefined) {
          const pureRt = rec.retweets || 0;
          const quotes = rec.quotes || 0;
          const splitTip = i18n.t('quoteSplitTitle', {
            total: dom.formatFullCount(pureRt + quotes),
            retweets: dom.formatFullCount(pureRt),
            quotes: dom.formatFullCount(quotes)
          });
          if (rtBtn.getAttribute('title') !== splitTip) {
            rtBtn.setAttribute('title', splitTip);
          }
        }

        if (!sig.hasQuotes) {
          if (qBadge) qBadge.remove();
          return;
        }

        const qText = i18n.t('quoteSplitBadge', { count: dom.formatCount(rec.quotes) });
        const isNext = frontendMode === 'next';
        const nativeCountEl =
          isNext && adapter && typeof adapter.findNativeCountEl === 'function'
            ? adapter.findNativeCountEl(rtBtn)
            : null;
        if (nativeCountEl && adapter && typeof adapter.ensureInlineCountContainer === 'function') {
          adapter.ensureInlineCountContainer(nativeCountEl, rtBtn);
        }
        const inner = nativeCountEl || rtBtn.querySelector('div[dir]') || rtBtn;

        if (!qBadge) {
          qBadge = document.createElement('span');
          qBadge.setAttribute('data-xplus', 'quote-split');
          qBadge.style.fontFamily = FONT_STACK;
          qBadge.style.fontWeight = '400';
          qBadge.style.fontVariantNumeric = 'tabular-nums';
          qBadge.style.opacity = '0.78';
          qBadge.style.whiteSpace = 'nowrap';
          qBadge.style.padding = '0';
          inner.appendChild(qBadge);
        } else if (qBadge.parentElement !== inner) {
          inner.appendChild(qBadge);
        }

        // Keep quote-split BEFORE delta-repost if both live inside the same count container
        const deltaRepost = inner.querySelector('[data-xplus="delta-repost"]');
        if (deltaRepost && deltaRepost.parentElement === inner && qBadge.nextElementSibling !== deltaRepost) {
          deltaRepost.before(qBadge);
        }

        qBadge.setAttribute('data-xplus-tid', meta.tweetId);
        if (isNext) {
          qBadge.style.display = 'inline-block';
          qBadge.style.position = 'static';
          qBadge.style.top = '';
          qBadge.style.fontSize = isFocalDetail ? '13px' : '12px';
          qBadge.style.lineHeight = '1';
          qBadge.style.marginLeft = '2px';
        } else {
          qBadge.style.display = '';
          qBadge.style.position = 'relative';
          qBadge.style.fontSize = isFocalDetail ? '13px' : '12px';
          qBadge.style.lineHeight = isFocalDetail ? '18px' : '16px';
          qBadge.style.top = isFocalDetail ? '0px' : '1px';
          qBadge.style.marginLeft = isFocalDetail ? '3px' : '0px';
        }
        if (qBadge.textContent !== qText) {
          qBadge.textContent = qText;
        }
      },

      cleanup(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('[data-xplus="signals-strip"]').forEach((el) => el.remove());
        root.querySelectorAll('[data-xplus="quote-split"]').forEach((el) => el.remove());
      }
    };
  }

  const exported = Object.freeze({
    createSignalsModule,
    computeSignals,
    formatMultiplier
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.signalsModule = exported;

  if (root.__XPlusNS.kernel) {
    root.__XPlusNS.kernel.registerModule(createSignalsModule());
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
