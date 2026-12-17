(() => {
  'use strict';

  const VIEWS_ICON_PATH =
    'M8.75 21V3h2v18h-2zM18 21V8.5h2V21h-2zM4 21l.004-10h2L6 21H4zm9.248 0v-7h2v7h-2z';
  const HOVER_BLUE = 'rgb(29, 155, 240)';
  const HOVER_HALO = 'rgba(29, 155, 240, 0.1)';
  const FONT_STACK =
    'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';

  function resetSlotFlex(slots) {
    if (slots && slots.bar && slots.bar.getAttribute('data-xplus-bar-tuned') === '1') {
      slots.bar.style.justifyContent = '';
      slots.bar.style.columnGap = '';
      slots.bar.removeAttribute('data-xplus-bar-tuned');
    }
    for (const key of ['replySlot', 'retweetSlot', 'likeSlot']) {
      const el = slots && slots[key];
      if (el && el.getAttribute('data-xplus-flex-tuned') === '1') {
        el.style.flex = '';
        el.removeAttribute('data-xplus-flex-tuned');
      }
    }
  }

  function applySpaceBetweenLayout(slots) {
    // Let every action group take its natural content width and distribute all remaining space
    // evenly across gaps via space-between — eliminates collisions on viral big-V posts and dead gaps before Bookmark.
    if (slots.bar) {
      slots.bar.setAttribute('data-xplus-bar-tuned', '1');
      slots.bar.style.justifyContent = 'space-between';
      slots.bar.style.columnGap = '6px';
    }
    for (const key of ['replySlot', 'retweetSlot', 'likeSlot']) {
      const el = slots[key];
      if (el) {
        el.setAttribute('data-xplus-flex-tuned', '1');
        el.style.flex = '0 0 auto';
      }
    }
  }

  function createViewsModule() {
    return {
      id: 'views',
      order: 10,

      render(ctx) {
        const { article, meta, rec, slots, baseColor, isFocalDetail, config, dom, i18n } = ctx;
        if (isFocalDetail) return;
        if (article.querySelector('a[href$="/analytics"]:not([data-xplus-views])')) return;

        let slot = article.querySelector('[data-xplus="views-slot"]');
        if (!config.showViews || !rec || rec.views === undefined) {
          if (slot) slot.remove();
          resetSlotFlex(slots);
          return;
        }

        const { rate } = dom.calculateEngagement(rec);
        const erSuffix = config.showEngagementRate && rate !== null
          ? `·${rate.toFixed(1)}%`
          : '';
        const displayStr = `${dom.formatCount(rec.views)}${erSuffix}`;
        const exactCount = dom.formatFullCount(rec.views);
        const exactTitle =
          `${exactCount} ${i18n.t('viewsUnit')}` +
          (rate !== null ? ` · ${i18n.t('erLabel')}: ${rate.toFixed(2)}%` : '');
        const targetHref = `/${meta.handle}/status/${meta.tweetId}/analytics`;

        if (!slot) {
          slot = document.createElement('div');
          slot.setAttribute('data-xplus', 'views-slot');

          const link = document.createElement('a');
          link.setAttribute('data-xplus-views', '1');
          link.setAttribute('role', 'link');
          link.style.color = baseColor;
          link.style.display = 'inline-flex';
          link.style.alignItems = 'center';
          link.style.minHeight = '20px';
          link.style.textDecoration = 'none';
          link.style.fontFamily = FONT_STACK;
          link.style.fontSize = '13px';
          link.style.lineHeight = '16px';
          link.style.fontWeight = '400';
          link.style.fontVariantNumeric = 'tabular-nums';
          link.style.cursor = 'pointer';
          link.style.transition = 'color 0.15s ease';

          const iconWrap = document.createElement('span');
          iconWrap.style.position = 'relative';
          iconWrap.style.display = 'inline-flex';
          iconWrap.style.alignItems = 'center';
          iconWrap.style.justifyContent = 'center';
          iconWrap.style.height = '20px';

          const halo = document.createElement('span');
          halo.setAttribute('data-xplus-halo', '1');
          halo.style.position = 'absolute';
          halo.style.inset = '-8px';
          halo.style.borderRadius = '9999px';
          halo.style.backgroundColor = 'transparent';
          halo.style.transition = 'background-color 0.15s ease';
          halo.style.pointerEvents = 'none';

          const svg = dom.createSvgIcon(VIEWS_ICON_PATH);
          iconWrap.appendChild(halo);
          iconWrap.appendChild(svg);

          const textSpan = document.createElement('span');
          textSpan.setAttribute('data-xplus-views-text', '1');
          textSpan.style.paddingLeft = '4px';
          textSpan.style.position = 'relative';
          textSpan.style.top = '1px';
          textSpan.style.whiteSpace = 'nowrap';

          link.appendChild(iconWrap);
          link.appendChild(textSpan);

          link.__xplusBaseColor = baseColor;
          link.__xplusHovered = false;

          link.addEventListener('mouseenter', () => {
            link.__xplusHovered = true;
            link.style.color = HOVER_BLUE;
            halo.style.backgroundColor = HOVER_HALO;
          });
          link.addEventListener('mouseleave', () => {
            link.__xplusHovered = false;
            link.style.color = link.__xplusBaseColor || baseColor;
            halo.style.backgroundColor = 'transparent';
          });
          link.addEventListener('click', (e) => {
            e.stopPropagation();
          });

          slot.appendChild(link);
        }

        // Apply configured layout alignment cleanly without self-cancelling on re-renders
        const alreadyTuned = slots.likeSlot.getAttribute('data-xplus-flex-tuned') === '1';
        const likeStyle = !alreadyTuned && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
          ? window.getComputedStyle(slots.likeSlot)
          : null;
        const likeGrow = alreadyTuned ? '1' : (likeStyle ? likeStyle.flexGrow : '1');
        const useFlex = config.viewsLayout !== 'right' && likeGrow !== '0';

        // Strip native flex:1 classes on our slot when using space-between so inline flex:0 0 auto holds
        if (slot.className) {
          slot.className = '';
        }

        slot.style.display = 'flex';
        slot.style.alignItems = 'center';
        slot.style.justifyContent = 'flex-start';

        if (useFlex && (config.viewsLayout === 'equal' || config.viewsLayout === 'left')) {
          applySpaceBetweenLayout(slots);
          slot.style.flex = '0 0 auto';
          slot.style.minWidth = '';
          slot.style.paddingRight = '';
          slot.style.marginRight = '';
        } else {
          resetSlotFlex(slots);
          slot.style.flex = '0 0 auto';
          slot.style.minWidth = '';
          slot.style.paddingRight = '';
          slot.style.marginRight = '12px';
        }

        if (config.viewsLayout === 'left') {
          if (slots.replySlot.previousElementSibling !== slot) {
            slots.replySlot.before(slot);
          }
        } else if (slots.likeSlot.nextElementSibling !== slot) {
          slots.likeSlot.after(slot);
        }

        const link = slot.querySelector('[data-xplus-views]');
        const txt = slot.querySelector('[data-xplus-views-text]');
        if (link) {
          link.__xplusBaseColor = baseColor;
          if (!link.__xplusHovered && link.style.color !== baseColor) {
            link.style.color = baseColor;
          }
          if (link.getAttribute('href') !== targetHref) {
            link.setAttribute('href', targetHref);
          }
          if (link.getAttribute('title') !== exactTitle) {
            link.setAttribute('title', exactTitle);
            link.setAttribute('aria-label', exactTitle);
          }
        }
        if (txt && txt.textContent !== displayStr) {
          txt.textContent = displayStr;
        }
      },

      cleanup(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('[data-xplus="views-slot"]').forEach((el) => el.remove());
        root.querySelectorAll('[data-xplus-bar-tuned="1"]').forEach((el) => {
          el.style.justifyContent = '';
          el.style.columnGap = '';
          el.removeAttribute('data-xplus-bar-tuned');
        });
        root.querySelectorAll('[data-xplus-flex-tuned="1"]').forEach((el) => {
          el.style.flex = '';
          el.removeAttribute('data-xplus-flex-tuned');
        });
      }
    };
  }

  const exported = Object.freeze({ createViewsModule });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.viewsModule = exported;

  if (root.__XPlusNS.kernel) {
    root.__XPlusNS.kernel.registerModule(createViewsModule());
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
