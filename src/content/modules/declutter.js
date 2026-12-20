(() => {
  'use strict';

  const FONT_STACK =
    'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';

  const GROK_SELECTOR = 'button[aria-label*="grok" i], a[href*="/i/grok"], [data-testid*="grok" i]';

  function isSafeGrokCandidate(candidate) {
    if (!candidate) return false;
    const tid = candidate.getAttribute('data-testid') || '';
    if (
      tid === 'reply' ||
      tid === 'retweet' ||
      tid === 'unretweet' ||
      tid === 'like' ||
      tid === 'unlike' ||
      tid === 'bookmark' ||
      tid === 'removeBookmark' ||
      tid === 'caret' ||
      candidate.hasAttribute('data-xplus')
    ) {
      return false;
    }
    return true;
  }

  function climbSinglePurposeWrapper(candidate, stopBoundary) {
    let target = candidate;
    let curr = candidate.parentElement;
    let steps = 0;
    while (curr && curr !== stopBoundary && steps < 4) {
      const siblingInteractive = curr.querySelectorAll
        ? curr.querySelectorAll('button, a, [role="button"], [role="link"]').length
        : 2;
      if (
        siblingInteractive <= 1 &&
        !(curr.querySelector && curr.querySelector('[data-testid="bookmark"], [data-testid="removeBookmark"], [data-testid="caret"], [data-xplus]'))
      ) {
        target = curr;
        curr = curr.parentElement;
        steps++;
      } else {
        break;
      }
    }
    return target;
  }

  function findGrokTarget(slots) {
    if (!slots || !slots.bar) return null;
    const candidate = slots.bar.querySelector(GROK_SELECTOR);
    if (!isSafeGrokCandidate(candidate)) return null;
    return climbSinglePurposeWrapper(candidate, slots.bar);
  }

  /**
   * Locate all safe Grok triggers belonging to this tweet article — covers both the
   * timeline/reply action-bar Grok slot and the focal detail header Grok button
   * while ignoring embedded Quote Tweets and native controls.
   */
  function findGrokTargets(article, slots, dom) {
    const targets = [];
    const seen = new Set();

    const barTarget = findGrokTarget(slots);
    if (barTarget) {
      seen.add(barTarget);
      targets.push(barTarget);
    }

    if (article && typeof article.querySelectorAll === 'function') {
      const candidates = article.querySelectorAll(GROK_SELECTOR);
      for (const candidate of candidates) {
        if (!isSafeGrokCandidate(candidate)) continue;
        if (slots && slots.bar && typeof slots.bar.contains === 'function' && slots.bar.contains(candidate)) {
          continue;
        }
        if (dom && typeof dom.isInsideEmbeddedContainer === 'function' && dom.isInsideEmbeddedContainer(candidate, article)) {
          continue;
        }
        const wrapped = climbSinglePurposeWrapper(candidate, article);
        if (!seen.has(wrapped)) {
          seen.add(wrapped);
          targets.push(wrapped);
        }
      }
    }

    return targets;
  }

  function restoreCollapsedAd(article) {
    const placeholder = article.querySelector('[data-xplus="ad-placeholder"]');
    if (placeholder) placeholder.remove();
    article.querySelectorAll('[data-xplus-ad-hidden="1"]').forEach((el) => {
      el.style.display = '';
      el.removeAttribute('data-xplus-ad-hidden');
    });
  }

  function hideDisplayImportant(el) {
    if (!el || !el.style) return;
    if (typeof el.style.setProperty === 'function') {
      el.style.setProperty('display', 'none', 'important');
    } else {
      el.style.display = 'none';
    }
  }

  function restoreDisplayStyle(el) {
    if (!el || !el.style) return;
    if (typeof el.style.removeProperty === 'function') {
      el.style.removeProperty('display');
    } else {
      el.style.display = '';
    }
  }

  function restoreHiddenGrok(article) {
    article.querySelectorAll('[data-xplus-grok-hidden="1"]').forEach((el) => {
      restoreDisplayStyle(el);
      el.removeAttribute('data-xplus-grok-hidden');
    });
  }

  function restoreGlobalGrok(doc) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    doc.querySelectorAll('[data-xplus-grok-global-hidden="1"]').forEach((el) => {
      restoreDisplayStyle(el);
      el.removeAttribute('data-xplus-grok-global-hidden');
    });
  }

  function resolveGlobalGrokTargets(doc) {
    const nsAdapters = root.__XPlusNS && root.__XPlusNS.adapters;
    if (nsAdapters && typeof nsAdapters.findGlobalGrokTargets === 'function') {
      return nsAdapters.findGlobalGrokTargets(doc);
    }
    if (!doc || typeof doc.querySelectorAll !== 'function') return [];
    return Array.from(doc.querySelectorAll('a[href="/i/grok"], button[aria-label*="grok" i], a[aria-label*="grok" i]')).filter(
      (el) => !(typeof el.closest === 'function' && el.closest('article'))
    );
  }

  function syncGlobalGrok(doc, hide) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    if (!hide) {
      restoreGlobalGrok(doc);
      return;
    }
    const targets = resolveGlobalGrokTargets(doc);
    for (const el of targets) {
      if (!el) continue;
      if (el.getAttribute('data-xplus-grok-global-hidden') !== '1') {
        el.setAttribute('data-xplus-grok-global-hidden', '1');
      }
      hideDisplayImportant(el);
    }
  }

  function createDeclutterModule() {
    return {
      id: 'declutter',
      order: 5,
      supportsUnlinkedAds: true,

      render(ctx) {
        const { article, adapter, slots, isAd, baseColor, theme, config, dom, i18n } = ctx;

        // 1. Soft-collapse Promoted Ad cards (preserves virtual-scroll stability + click to expand)
        const shouldCollapseAd =
          Boolean(config.collapseAds) &&
          Boolean(isAd) &&
          article.getAttribute('data-xplus-ad-expanded') !== '1';

        if (shouldCollapseAd) {
          for (const child of Array.from(article.children)) {
            if (child.getAttribute('data-xplus') === 'ad-placeholder') continue;
            if (child.getAttribute('data-xplus-ad-hidden') !== '1') {
              child.setAttribute('data-xplus-ad-hidden', '1');
              child.style.display = 'none';
            }
          }

          let bar = article.querySelector('[data-xplus="ad-placeholder"]');
          const isLight = theme === 'light';
          const sig = `${i18n.lang}|${theme}`;

          if (!bar) {
            bar = document.createElement('div');
            bar.setAttribute('data-xplus', 'ad-placeholder');
            bar.style.display = 'flex';
            bar.style.alignItems = 'center';
            bar.style.justifyContent = 'space-between';
            bar.style.height = '28px';
            bar.style.padding = '0 12px';
            bar.style.margin = '2px 0';
            bar.style.borderRadius = '8px';
            bar.style.fontFamily = FONT_STACK;
            bar.style.fontSize = '12px';
            bar.style.lineHeight = '16px';
            bar.style.userSelect = 'none';
            bar.addEventListener('click', (e) => e.stopPropagation());

            const label = document.createElement('span');
            label.setAttribute('data-xplus-ad-label', '1');

            const expandBtn = document.createElement('button');
            expandBtn.type = 'button';
            expandBtn.setAttribute('data-xplus-ad-expand', '1');
            expandBtn.style.background = 'transparent';
            expandBtn.style.border = 'none';
            expandBtn.style.padding = '2px 6px';
            expandBtn.style.borderRadius = '9999px';
            expandBtn.style.fontFamily = FONT_STACK;
            expandBtn.style.fontSize = '11.5px';
            expandBtn.style.fontWeight = '600';
            expandBtn.style.color = 'rgb(29, 155, 240)';
            expandBtn.style.cursor = 'pointer';
            expandBtn.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              article.setAttribute('data-xplus-ad-expanded', '1');
              restoreCollapsedAd(article);
            });

            bar.appendChild(label);
            bar.appendChild(expandBtn);
            article.prepend(bar);
          }

          if (bar.getAttribute('data-xplus-sig') !== sig) {
            bar.setAttribute('data-xplus-sig', sig);
            bar.style.color = baseColor;
            bar.style.backgroundColor = isLight ? 'rgba(83, 100, 113, 0.06)' : 'rgba(113, 118, 123, 0.10)';
            const labelEl = bar.querySelector('[data-xplus-ad-label]');
            const btnEl = bar.querySelector('[data-xplus-ad-expand]');
            if (labelEl) labelEl.textContent = i18n.t('adCollapsedLabel');
            if (btnEl) btnEl.textContent = i18n.t('adExpandBtn');
          }
        } else {
          restoreCollapsedAd(article);
        }

        // 2. Hide Grok buttons inside tweet action bar and focal tweet header
        if (config.hideGrokButton) {
          const grokEls =
            adapter && typeof adapter.findGrokTargets === 'function'
              ? adapter.findGrokTargets(article, slots)
              : findGrokTargets(article, slots, dom);
          for (const grokEl of grokEls) {
            if (grokEl) {
              if (grokEl.getAttribute('data-xplus-grok-hidden') !== '1') {
                grokEl.setAttribute('data-xplus-grok-hidden', '1');
              }
              hideDisplayImportant(grokEl);
            }
          }
        } else {
          restoreHiddenGrok(article);
        }
      },

      renderGlobal(globalCtx) {
        const doc = (globalCtx && globalCtx.document) || (typeof document !== 'undefined' ? document : null);
        const cfg = globalCtx && globalCtx.config;
        if (!doc || !cfg) return;
        syncGlobalGrok(doc, Boolean(cfg.enabled && cfg.hideGrokButton));
      },

      cleanup(rootEl) {
        if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
        rootEl.querySelectorAll('[data-xplus="ad-placeholder"]').forEach((el) => el.remove());
        rootEl.querySelectorAll('[data-xplus-ad-hidden="1"]').forEach((el) => {
          el.style.display = '';
          el.removeAttribute('data-xplus-ad-hidden');
        });
        rootEl.querySelectorAll('[data-xplus-ad-expanded="1"]').forEach((el) => {
          el.removeAttribute('data-xplus-ad-expanded');
        });
        rootEl.querySelectorAll('[data-xplus-grok-hidden="1"]').forEach((el) => {
          restoreDisplayStyle(el);
          el.removeAttribute('data-xplus-grok-hidden');
        });
        restoreGlobalGrok(rootEl);
      }
    };
  }

  const exported = Object.freeze({
    createDeclutterModule,
    findGrokTarget,
    findGrokTargets,
    syncGlobalGrok
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.declutterModule = exported;

  if (root.__XPlusNS.kernel) {
    root.__XPlusNS.kernel.registerModule(createDeclutterModule());
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
