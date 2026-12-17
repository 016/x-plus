(() => {
  'use strict';

  const FONT_STACK =
    'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';

  function findGrokTarget(slots) {
    if (!slots || !slots.bar) return null;
    const candidate = slots.bar.querySelector(
      'button[aria-label*="grok" i], a[href*="/i/grok"], [data-testid*="grok" i]'
    );
    if (!candidate) return null;

    // Never hide standard native controls or XPlus injected controls
    const tid = candidate.getAttribute('data-testid') || '';
    if (
      tid === 'reply' ||
      tid === 'retweet' ||
      tid === 'unretweet' ||
      tid === 'like' ||
      tid === 'unlike' ||
      tid === 'bookmark' ||
      tid === 'removeBookmark' ||
      candidate.hasAttribute('data-xplus')
    ) {
      return null;
    }

    // Walk up through single-purpose wrappers inside slots.bar so hiding Grok also removes
    // its outer placeholder slot instead of leaving an empty ~45px gap before Bookmark.
    let target = candidate;
    let curr = candidate.parentElement;
    while (curr && curr !== slots.bar) {
      const siblingInteractive = curr.querySelectorAll
        ? curr.querySelectorAll('button, a, [role="button"], [role="link"]').length
        : 2;
      if (
        siblingInteractive <= 1 &&
        !(curr.querySelector && curr.querySelector('[data-testid="bookmark"], [data-testid="removeBookmark"], [data-xplus]'))
      ) {
        target = curr;
        curr = curr.parentElement;
      } else {
        break;
      }
    }
    return target;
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
        const { article, slots, isAd, baseColor, theme, config, i18n } = ctx;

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

        // 2. Hide Grok button inside tweet action bar
        if (config.hideGrokButton && slots) {
          const grokEl = findGrokTarget(slots);
          if (grokEl && grokEl.getAttribute('data-xplus-grok-hidden') !== '1') {
            grokEl.setAttribute('data-xplus-grok-hidden', '1');
            grokEl.style.display = 'none';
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
    findGrokTarget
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
