(() => {
  'use strict';

  const FONT_STACK =
    'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';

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

  function buildPill(text, title, palette) {
    const pill = document.createElement('span');
    pill.textContent = text;
    pill.setAttribute('title', title);
    pill.style.display = 'inline-flex';
    pill.style.alignItems = 'center';
    pill.style.height = '20px';
    pill.style.padding = '0 7px';
    pill.style.borderRadius = '9999px';
    pill.style.fontFamily = FONT_STACK;
    pill.style.fontSize = '11.5px';
    pill.style.lineHeight = '16px';
    pill.style.fontWeight = '600';
    pill.style.fontVariantNumeric = 'tabular-nums';
    pill.style.whiteSpace = 'nowrap';
    pill.style.color = palette.color;
    pill.style.backgroundColor = palette.bg;
    pill.style.border = `1px solid ${palette.border}`;
    pill.style.cursor = 'default';
    return pill;
  }

  function createSignalsModule() {
    return {
      id: 'signals',
      order: 25,

      render(ctx) {
        const { article, rec, author, slots, theme, isFocalDetail, config, dom, i18n } = ctx;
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
              text: `\u2726 ${i18n.t('signalSaveBadge', { pct })}`,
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
              text: `\u2197 ${i18n.t('signalBreakoutBadge', { mult })}`,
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

        if (pills.length === 0 || !slots.bar || !slots.bar.parentElement) {
          if (existingStrip) existingStrip.remove();
        } else {
          const signature = pills.map((p) => p.key).join('|');
          let strip = existingStrip;
          if (!strip) {
            strip = document.createElement('div');
            strip.setAttribute('data-xplus', 'signals-strip');
            strip.style.display = 'flex';
            strip.style.flexWrap = 'wrap';
            strip.style.alignItems = 'center';
            strip.style.gap = '6px';
            strip.style.marginTop = '8px';
            strip.style.marginBottom = '-2px';
            strip.addEventListener('click', (e) => e.stopPropagation());
            slots.bar.before(strip);
          } else if (strip.nextElementSibling !== slots.bar) {
            slots.bar.before(strip);
          }

          if (strip.getAttribute('data-xplus-sig') !== signature) {
            strip.setAttribute('data-xplus-sig', signature);
            while (strip.firstChild) strip.removeChild(strip.firstChild);
            for (const p of pills) {
              strip.appendChild(buildPill(p.text, p.title, p.palette));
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

        if (isFocalDetail || !sig.hasQuotes) {
          if (qBadge) qBadge.remove();
          return;
        }

        const qText = i18n.t('quoteSplitBadge', { count: dom.formatCount(rec.quotes) });
        const inner = rtBtn.querySelector('div[dir]') || rtBtn;
        if (!qBadge) {
          qBadge = document.createElement('span');
          qBadge.setAttribute('data-xplus', 'quote-split');
          qBadge.style.fontFamily = FONT_STACK;
          qBadge.style.fontSize = '12px';
          qBadge.style.lineHeight = '16px';
          qBadge.style.fontWeight = '400';
          qBadge.style.fontVariantNumeric = 'tabular-nums';
          qBadge.style.position = 'relative';
          qBadge.style.top = '1px';
          qBadge.style.opacity = '0.78';
          qBadge.style.whiteSpace = 'nowrap';
          inner.appendChild(qBadge);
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
