(() => {
  'use strict';

  const FONT_STACK =
    'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';

  function createBookmarksModule() {
    return {
      id: 'bookmarks',
      order: 20,

      render(ctx) {
        const { rec, slots, isFocalDetail, config, dom, i18n } = ctx;
        if (isFocalDetail) return;

        const bmBtn = slots.bookmarkBtn;
        if (!bmBtn) return;

        let badge = bmBtn.querySelector('[data-xplus="bm-count"]');
        if (!config.showBookmarks || !rec || rec.bookmarks === undefined) {
          if (badge) badge.remove();
          bmBtn.style.marginRight = '';
          return;
        }

        // Optimistic +1 / -1 sync when user toggles bookmark state before next GraphQL refresh
        const isDomBookmarked = bmBtn.getAttribute('data-testid') === 'removeBookmark';
        let count = rec.bookmarks;
        if (typeof rec.bookmarked === 'boolean' && isDomBookmarked !== rec.bookmarked) {
          count = Math.max(0, count + (isDomBookmarked ? 1 : -1));
        }

        if (config.hideZeroBookmarks && count <= 0) {
          if (badge) badge.remove();
          bmBtn.style.marginRight = '';
          return;
        }

        const formatted = dom.formatCount(count);
        const tooltip = `${dom.formatFullCount(count)} ${i18n.t('bookmarksUnit')}`;
        const inner = bmBtn.querySelector('div[dir]') || bmBtn;

        if (!badge) {
          badge = document.createElement('span');
          badge.setAttribute('data-xplus', 'bm-count');
          badge.style.paddingLeft = '4px';
          badge.style.fontFamily = FONT_STACK;
          badge.style.fontSize = '13px';
          badge.style.lineHeight = '16px';
          badge.style.fontWeight = '400';
          badge.style.fontVariantNumeric = 'tabular-nums';
          badge.style.position = 'relative';
          badge.style.top = '1px';
          badge.style.whiteSpace = 'nowrap';
          inner.appendChild(badge);
        }

        if (badge.textContent !== formatted) {
          badge.textContent = formatted;
        }
        if (bmBtn.getAttribute('title') !== tooltip) {
          bmBtn.setAttribute('title', tooltip);
        }
        bmBtn.style.marginRight = '6px';
      },

      cleanup(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('[data-xplus="bm-count"]').forEach((el) => el.remove());
        root
          .querySelectorAll('[data-testid="bookmark"], [data-testid="removeBookmark"]')
          .forEach((btn) => {
            btn.style.marginRight = '';
          });
      }
    };
  }

  const exported = Object.freeze({ createBookmarksModule });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.bookmarksModule = exported;

  if (root.__XPlusNS.kernel) {
    root.__XPlusNS.kernel.registerModule(createBookmarksModule());
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
