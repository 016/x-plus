(() => {
  'use strict';

  const FONT_STACK =
    'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';

  function createBookmarksModule() {
    return {
      id: 'bookmarks',
      order: 20,

      render(ctx) {
        const { adapter, frontendMode, meta, rec, slots, isFocalDetail, config, dom, i18n } = ctx;
        const isNext = frontendMode === 'next';

        const bmBtn = slots.bookmarkBtn;
        if (!bmBtn) return;

        const clearNextOrClassicBm = (existingBadge) => {
          if (existingBadge) existingBadge.remove();
          if (isNext && adapter && typeof adapter.cleanupBookmarkGroupIfEmpty === 'function') {
            adapter.cleanupBookmarkGroupIfEmpty(bmBtn);
          } else {
            bmBtn.style.marginRight = '';
            bmBtn.removeAttribute('data-xplus-bm-tuned');
          }
        };

        let badge = bmBtn.querySelector('[data-xplus="bm-count"]');
        if (!config.showBookmarks || !rec || rec.bookmarks === undefined) {
          clearNextOrClassicBm(badge);
          return;
        }

        // Optimistic +1 / -1 sync when user toggles bookmark state before next GraphQL/Relay refresh
        const domBookmarked =
          adapter && typeof adapter.isBookmarked === 'function'
            ? adapter.isBookmarked(bmBtn)
            : (bmBtn.getAttribute('data-testid') === 'removeBookmark'
                ? true
                : bmBtn.getAttribute('data-testid') === 'bookmark'
                  ? false
                  : null);
        let count = rec.bookmarks;
        if (
          typeof domBookmarked === 'boolean' &&
          typeof rec.bookmarked === 'boolean' &&
          domBookmarked !== rec.bookmarked
        ) {
          count = Math.max(0, count + (domBookmarked ? 1 : -1));
        }

        const tooltip = `${dom.formatFullCount(count)} ${i18n.t('bookmarksUnit')}`;
        if (bmBtn.getAttribute('title') !== tooltip) {
          bmBtn.setAttribute('title', tooltip);
        }

        // On focal detail pages (both Classic and Next-Web), avoid duplicating native bookmark count text
        const hasNative =
          adapter && typeof adapter.hasNativeCountText === 'function'
            ? adapter.hasNativeCountText(bmBtn)
            : (typeof dom.hasNativeCountText === 'function' && dom.hasNativeCountText(bmBtn));
        if (hasNative) {
          clearNextOrClassicBm(badge);
          return;
        }

        if (config.hideZeroBookmarks && count <= 0) {
          clearNextOrClassicBm(badge);
          return;
        }

        const formatted = dom.formatCount(count);

        if (isNext && adapter && typeof adapter.ensureBookmarkGroup === 'function') {
          const group = adapter.ensureBookmarkGroup(bmBtn, { isFocalDetail });
          if (!group) return;

          if (!badge) {
            badge = document.createElement('span');
            badge.setAttribute('data-xplus', 'bm-count');
            badge.style.fontFamily = FONT_STACK;
            badge.style.fontWeight = '400';
            badge.style.fontVariantNumeric = 'tabular-nums';
            badge.style.whiteSpace = 'nowrap';
            badge.style.display = 'inline-flex';
            badge.style.alignItems = 'center';
            badge.style.paddingLeft = '0';
            badge.style.position = 'static';
            badge.style.top = '';
            badge.style.verticalAlign = 'middle';
            const deltaBm = group.querySelector('[data-xplus="delta-bookmark"]');
            if (deltaBm) deltaBm.before(badge);
            else group.appendChild(badge);
          } else if (badge.parentElement !== group) {
            const deltaBm = group.querySelector('[data-xplus="delta-bookmark"]');
            if (deltaBm) deltaBm.before(badge);
            else group.appendChild(badge);
          }

          badge.setAttribute('data-xplus-tid', meta.tweetId);
          badge.style.fontSize = isFocalDetail ? '14px' : '13px';
          badge.style.lineHeight = '1';
          if (badge.textContent !== formatted) {
            badge.textContent = formatted;
          }
          return;
        }

        const inner = bmBtn.querySelector('div[dir]') || bmBtn;
        if (!badge) {
          badge = document.createElement('span');
          badge.setAttribute('data-xplus', 'bm-count');
          badge.style.paddingLeft = '4px';
          badge.style.fontFamily = FONT_STACK;
          badge.style.fontWeight = '400';
          badge.style.fontVariantNumeric = 'tabular-nums';
          badge.style.position = 'relative';
          badge.style.whiteSpace = 'nowrap';
          inner.appendChild(badge);
        }

        badge.setAttribute('data-xplus-tid', meta.tweetId);
        badge.style.fontSize = isFocalDetail ? '14px' : '13px';
        badge.style.lineHeight = isFocalDetail ? '18px' : '16px';
        badge.style.top = isFocalDetail ? '0px' : '1px';

        if (badge.textContent !== formatted) {
          badge.textContent = formatted;
        }
        if (isFocalDetail) {
          bmBtn.style.marginRight = '';
          bmBtn.removeAttribute('data-xplus-bm-tuned');
        } else {
          bmBtn.style.marginRight = '6px';
          bmBtn.setAttribute('data-xplus-bm-tuned', '1');
        }
      },

      cleanup(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('[data-xplus="bm-count"], [data-xplus="bm-group"]').forEach((el) => el.remove());
        root
          .querySelectorAll('[data-testid="bookmark"], [data-testid="removeBookmark"], [data-xplus-bm-tuned="1"]')
          .forEach((btn) => {
            if (typeof btn.style.removeProperty === 'function') {
              btn.style.removeProperty('display');
              btn.style.removeProperty('align-items');
              btn.style.removeProperty('width');
              btn.style.removeProperty('min-width');
            } else {
              btn.style.display = '';
              btn.style.alignItems = '';
              btn.style.width = '';
              btn.style.minWidth = '';
            }
            btn.style.marginRight = '';
            btn.removeAttribute('data-xplus-bm-tuned');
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
