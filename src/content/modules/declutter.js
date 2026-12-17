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

  function restoreHiddenGrok(article) {
    article.querySelectorAll('[data-xplus-grok-hidden="1"]').forEach((el) => {
      el.style.display = '';
      el.removeAttribute('data-xplus-grok-hidden');
    });
  }

  function createDeclutterModule() {
    return {
      id: 'declutter',
      order: 5,
      supportsUnlinkedAds: true,

      render(ctx) {
        const { article, slots, isAd, baseColor, theme, config, dom, i18n } = ctx;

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
          const grokEls = findGrokTargets(article, slots, dom);
          for (const grokEl of grokEls) {
            if (grokEl && grokEl.getAttribute('data-xplus-grok-hidden') !== '1') {
              grokEl.setAttribute('data-xplus-grok-hidden', '1');
              grokEl.style.display = 'none';
            }
          }
        } else {
          restoreHiddenGrok(article);
        }
      },

      cleanup(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('[data-xplus="ad-placeholder"]').forEach((el) => el.remove());
        root.querySelectorAll('[data-xplus-ad-hidden="1"]').forEach((el) => {
          el.style.display = '';
          el.removeAttribute('data-xplus-ad-hidden');
        });
        root.querySelectorAll('[data-xplus-ad-expanded="1"]').forEach((el) => {
          el.removeAttribute('data-xplus-ad-expanded');
        });
        root.querySelectorAll('[data-xplus-grok-hidden="1"]').forEach((el) => {
          el.style.display = '';
          el.removeAttribute('data-xplus-grok-hidden');
        });
      }
    };
  }

  const exported = Object.freeze({
    createDeclutterModule,
    findGrokTarget,
    findGrokTargets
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
