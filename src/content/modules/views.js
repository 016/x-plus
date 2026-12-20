(() => {
  'use strict';

  const root = typeof globalThis !== 'undefined' ? globalThis : window;

  const VIEWS_ICON_PATH =
    'M8.75 21V3h2v18h-2zM18 21V8.5h2V21h-2zM4 21l.004-10h2L6 21H4zm9.248 0v-7h2v7h-2z';
  const HOVER_BLUE = 'rgb(29, 155, 240)';
  const HOVER_HALO = 'rgba(29, 155, 240, 0.1)';
  const FONT_STACK =
    'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';

  function setImp(el, cssProp, camelProp, val) {
    if (!el || !el.style) return;
    if (typeof el.style.setProperty === 'function') {
      el.style.setProperty(cssProp, val, 'important');
    } else {
      el.style[camelProp] = val;
    }
  }

  function resetNextBarLayout(slots) {
    if (slots && slots.bar && slots.bar.getAttribute('data-xplus-next-bar-tuned') === '1') {
      if (typeof slots.bar.style.removeProperty === 'function') {
        slots.bar.style.removeProperty('display');
        slots.bar.style.removeProperty('align-items');
        slots.bar.style.removeProperty('justify-content');
        slots.bar.style.removeProperty('column-gap');
      } else {
        slots.bar.style.display = '';
        slots.bar.style.alignItems = '';
        slots.bar.style.justifyContent = '';
        slots.bar.style.columnGap = '';
      }
      slots.bar.removeAttribute('data-xplus-next-bar-tuned');
    }
    for (const key of ['replySlot', 'retweetSlot', 'likeSlot']) {
      const el = slots && slots[key];
      if (el && el.getAttribute('data-xplus-next-slot-tuned') === '1') {
        if (typeof el.style.removeProperty === 'function') {
          el.style.removeProperty('flex');
          el.style.removeProperty('width');
          el.style.removeProperty('min-width');
          el.style.removeProperty('padding-right');
          el.style.removeProperty('display');
          el.style.removeProperty('align-items');
        } else {
          el.style.flex = '';
          el.style.width = '';
          el.style.minWidth = '';
          el.style.paddingRight = '';
          el.style.display = '';
          el.style.alignItems = '';
        }
        el.removeAttribute('data-xplus-next-slot-tuned');
      }
    }
    for (const key of ['replyBtn', 'retweetBtn', 'likeBtn']) {
      const btn = slots && slots[key];
      if (btn && btn.getAttribute('data-xplus-next-btn-tuned') === '1') {
        if (typeof btn.style.removeProperty === 'function') {
          btn.style.removeProperty('padding-left');
          btn.style.removeProperty('padding-right');
        } else {
          btn.style.paddingLeft = '';
          btn.style.paddingRight = '';
        }
        btn.removeAttribute('data-xplus-next-btn-tuned');
      }
    }
  }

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
        const {
          article,
          adapter,
          frontendMode,
          meta,
          rec,
          slots,
          baseColor,
          isFocalDetail,
          focalMeta,
          config,
          dom,
          i18n
        } = ctx;
        const isNext = frontendMode === 'next';

        // Focal detail page: X already renders native Views in the bottom metadata strip.
        // Do NOT draw a duplicate views icon in the focal action bar; instead enhance the
        // metadata strip with exact tooltip, inline ER%, and a fallback Views label if absent.
        if (isFocalDetail) {
          const oldSlot = article.querySelector('[data-xplus="views-slot"]');
          if (oldSlot) oldSlot.remove();
          if (isNext) resetNextBarLayout(slots);
          else resetSlotFlex(slots);

          const fm =
            focalMeta ||
            (adapter && typeof adapter.findFocalMetaRow === 'function'
              ? adapter.findFocalMetaRow(article, meta, slots)
              : (typeof dom.findFocalMetaRow === 'function' ? dom.findFocalMetaRow(article, meta, slots) : null));
          const existingFocalViews = article.querySelector('[data-xplus="focal-views"]');
          const existingFocalEr = article.querySelector('[data-xplus="focal-er"]');

          if (!fm || !fm.row || !rec || rec.views === undefined) {
            if (existingFocalViews) existingFocalViews.remove();
            if (existingFocalEr) existingFocalEr.remove();
            return;
          }

          if (fm.row.getAttribute('data-xplus-focal-row') !== '1') {
            fm.row.setAttribute('data-xplus-focal-row', '1');
            fm.row.style.flexWrap = 'wrap';
            fm.row.style.rowGap = '4px';
          }

          const { rate } = dom.calculateEngagement(rec);
          const exactCount = dom.formatFullCount(rec.views);
          const exactTitle =
            `${exactCount} ${i18n.t('viewsUnit')}` +
            (rate !== null ? ` · ${i18n.t('erLabel')}: ${rate.toFixed(2)}%` : '');

          let viewsAnchor = null;
          if (fm.hasNativeViews && fm.viewsEl) {
            if (existingFocalViews) existingFocalViews.remove();
            if (fm.viewsEl.getAttribute('title') !== exactTitle) {
              fm.viewsEl.setAttribute('title', exactTitle);
            }
            viewsAnchor = fm.viewsEl;
          } else if (config.showViews) {
            let fv = existingFocalViews;
            if (!fv) {
              fv = document.createElement('span');
              fv.setAttribute('data-xplus', 'focal-views');
              fv.style.display = 'inline-flex';
              fv.style.alignItems = 'baseline';
              fv.style.gap = '4px';
              fv.style.marginLeft = '4px';
              fv.style.fontFamily = FONT_STACK;
              fv.style.fontSize = '14px';
              fv.style.lineHeight = '20px';
              fv.style.fontVariantNumeric = 'tabular-nums';
              fv.style.whiteSpace = 'nowrap';
              fv.style.flexShrink = '0';
              const anchor = fm.timeSlot || meta.timeLink;
              if (anchor && anchor.parentElement === fm.row) {
                anchor.after(fv);
              } else {
                fm.row.appendChild(fv);
              }
            }
            fv.setAttribute('data-xplus-tid', meta.tweetId);
            if (fv.style.color !== baseColor) fv.style.color = baseColor;
            const fvText = `\u00B7 ${dom.formatCount(rec.views)} ${i18n.t('viewsUnit')}`;
            if (fv.textContent !== fvText) fv.textContent = fvText;
            if (fv.getAttribute('title') !== exactTitle) fv.setAttribute('title', exactTitle);
            viewsAnchor = fv;
          } else if (existingFocalViews) {
            existingFocalViews.remove();
          }

          if (!config.showEngagementRate || rate === null) {
            if (existingFocalEr) existingFocalEr.remove();
            return;
          }

          // Keep delta-views directly after Views if trafficMonitor already mounted it
          const deltaViews = article.querySelector('[data-xplus="delta-views"]');
          const erAnchor =
            deltaViews && deltaViews.parentElement === fm.row
              ? deltaViews
              : viewsAnchor;

          let erEl = existingFocalEr;
          if (!erEl) {
            erEl = document.createElement('span');
            erEl.setAttribute('data-xplus', 'focal-er');
            erEl.style.display = 'inline-flex';
            erEl.style.alignItems = 'baseline';
            erEl.style.gap = '4px';
            erEl.style.marginLeft = '4px';
            erEl.style.fontFamily = FONT_STACK;
            erEl.style.fontSize = '14px';
            erEl.style.lineHeight = '20px';
            erEl.style.fontWeight = '400';
            erEl.style.fontVariantNumeric = 'tabular-nums';
            erEl.style.whiteSpace = 'nowrap';
            erEl.style.flexShrink = '0';
            erEl.style.cursor = 'default';
            if (erAnchor && erAnchor.parentElement === fm.row) {
              erAnchor.after(erEl);
            } else {
              fm.row.appendChild(erEl);
            }
          } else if (erAnchor && erAnchor.parentElement === fm.row && erAnchor.nextElementSibling !== erEl) {
            erAnchor.after(erEl);
          }

          erEl.setAttribute('data-xplus-tid', meta.tweetId);
          if (erEl.style.color !== baseColor) erEl.style.color = baseColor;
          const erText = `\u00B7 ER ${rate.toFixed(1)}%`;
          if (erEl.textContent !== erText) erEl.textContent = erText;
          if (erEl.getAttribute('title') !== exactTitle) erEl.setAttribute('title', exactTitle);
          return;
        }

        // Timeline / reply card: remove any leftover focal-only badges
        const staleFv = article.querySelector('[data-xplus="focal-views"]');
        if (staleFv) staleFv.remove();
        const staleFe = article.querySelector('[data-xplus="focal-er"]');
        if (staleFe) staleFe.remove();

        const hasOwnNativeAnalytics = Array.from(
          article.querySelectorAll('a[href$="/analytics"]:not([data-xplus-views])') || []
        ).some((a) => typeof a.closest !== 'function' || a.closest('article') === article);
        if (hasOwnNativeAnalytics) return;

        let slot = article.querySelector('[data-xplus="views-slot"]');
        if (!config.showViews || !rec || rec.views === undefined || !slots.likeSlot || !slots.replySlot) {
          if (slot) slot.remove();
          if (isNext) {
            // Keep anti-overlap flex allocation on x-web even when Views is hidden (for quote split / deltas)
            if (adapter && typeof adapter.tuneActionBarLayout === 'function') {
              adapter.tuneActionBarLayout(slots, null);
            }
          } else {
            resetSlotFlex(slots);
          }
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

            // Preserve native browser behavior for modified / non-primary clicks (Cmd/Ctrl+Click, middle-click, etc.)
            if (
              e.defaultPrevented ||
              (typeof e.button === 'number' && e.button !== 0) ||
              e.metaKey ||
              e.ctrlKey ||
              e.shiftKey ||
              e.altKey
            ) {
              return;
            }

            const href = link.getAttribute('href');
            if (!href) return;

            const nav =
              (typeof link.__xplusNavigateSpa === 'function' && link.__xplusNavigateSpa) ||
              (root.__XPlusNS &&
                root.__XPlusNS.sniffer &&
                typeof root.__XPlusNS.sniffer.navigateSpa === 'function'
                ? root.__XPlusNS.sniffer.navigateSpa
                : null);
            if (!nav) return;

            try {
              const currentArticle = typeof link.closest === 'function' ? link.closest('article') : null;
              const res = nav(href, {
                anchorEl: currentArticle || link.parentElement || link
              });
              if (res && res.ok) {
                e.preventDefault();
              }
            } catch (_) {
              // Fall back gracefully to native <a href> navigation
            }
          });

          slot.appendChild(link);
        }

        if (isNext) {
          // Next-Web (x-web Tailwind XDS): equal net gap via flex: 0 0 auto + space-between
          // so narrow Reply (`1K`) no longer leaves an oversized gap before Repost (`1.6K (527)`).
          if (adapter && typeof adapter.tuneActionBarLayout === 'function') {
            adapter.tuneActionBarLayout(slots, slot, { viewsOnLeft: config.viewsLayout === 'left' });
          }
          slot.className = 'inline-flex items-center';
          setImp(slot, 'flex', 'flex', '0 0 auto');
          setImp(slot, 'width', 'width', 'auto');
          setImp(slot, 'min-width', 'minWidth', 'auto');
          setImp(slot, 'padding-right', 'paddingRight', '0px');
          setImp(slot, 'display', 'display', 'inline-flex');
          setImp(slot, 'align-items', 'alignItems', 'center');
          slot.style.justifyContent = 'flex-start';
          slot.style.marginRight = config.viewsLayout === 'right' ? '8px' : '';
        } else {
          // Classic RNW: Apply configured layout alignment cleanly without self-cancelling on re-renders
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
        slot.setAttribute('data-xplus-tid', meta.tweetId);
        if (link) {
          link.__xplusBaseColor = baseColor;
          link.__xplusFrontendMode = frontendMode || 'classic';
          link.__xplusNavigateSpa = typeof ctx.navigateSpa === 'function' ? ctx.navigateSpa : null;
          const targetCls = isNext
            ? 'group x-engagement-button inline-flex items-center transition-colors hover:text-brand text-secondary'
            : '';
          if (link.className !== targetCls) {
            link.className = targetCls;
          }
          if (isNext) {
            link.style.paddingLeft = config.viewsLayout === 'left' ? '0px' : '4px';
            link.style.paddingRight = '4px';
          } else {
            link.style.paddingLeft = '';
            link.style.paddingRight = '';
          }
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
        if (txt) {
          txt.style.top = isNext ? '0px' : '1px';
          txt.style.lineHeight = isNext ? '1' : '';
          if (txt.textContent !== displayStr) {
            txt.textContent = displayStr;
          }
        }
      },

      cleanup(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('[data-xplus="views-slot"], [data-xplus="focal-views"], [data-xplus="focal-er"]').forEach((el) => el.remove());
        root.querySelectorAll('[data-xplus-bar-tuned="1"]').forEach((el) => {
          el.style.justifyContent = '';
          el.style.columnGap = '';
          el.removeAttribute('data-xplus-bar-tuned');
        });
        root.querySelectorAll('[data-xplus-flex-tuned="1"]').forEach((el) => {
          el.style.flex = '';
          el.removeAttribute('data-xplus-flex-tuned');
        });
        root.querySelectorAll('[data-xplus-next-bar-tuned="1"]').forEach((el) => {
          if (typeof el.style.removeProperty === 'function') {
            el.style.removeProperty('display');
            el.style.removeProperty('align-items');
            el.style.removeProperty('justify-content');
            el.style.removeProperty('column-gap');
          } else {
            el.style.display = '';
            el.style.alignItems = '';
            el.style.justifyContent = '';
            el.style.columnGap = '';
          }
          el.removeAttribute('data-xplus-next-bar-tuned');
        });
        root.querySelectorAll('[data-xplus-next-slot-tuned="1"]').forEach((el) => {
          if (typeof el.style.removeProperty === 'function') {
            el.style.removeProperty('flex');
            el.style.removeProperty('width');
            el.style.removeProperty('min-width');
            el.style.removeProperty('padding-right');
            el.style.removeProperty('display');
            el.style.removeProperty('align-items');
          } else {
            el.style.flex = '';
            el.style.width = '';
            el.style.minWidth = '';
            el.style.paddingRight = '';
            el.style.display = '';
            el.style.alignItems = '';
          }
          el.removeAttribute('data-xplus-next-slot-tuned');
        });
        root.querySelectorAll('[data-xplus-next-btn-tuned="1"]').forEach((el) => {
          if (typeof el.style.removeProperty === 'function') {
            el.style.removeProperty('padding-left');
            el.style.removeProperty('padding-right');
          } else {
            el.style.paddingLeft = '';
            el.style.paddingRight = '';
          }
          el.removeAttribute('data-xplus-next-btn-tuned');
        });
        root.querySelectorAll('[data-xplus-focal-row="1"]').forEach((el) => {
          el.style.flexWrap = '';
          el.style.rowGap = '';
          el.removeAttribute('data-xplus-focal-row');
        });
      }
    };
  }

  const exported = Object.freeze({ createViewsModule });

  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.viewsModule = exported;

  if (root.__XPlusNS.kernel) {
    root.__XPlusNS.kernel.registerModule(createViewsModule());
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
