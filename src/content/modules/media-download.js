(() => {
  'use strict';

  const DOWNLOAD_ICON_PATH =
    'M12 3a1 1 0 0 1 1 1v9.59l3.3-3.3a1 1 0 1 1 1.4 1.42l-5 5a1 1 0 0 1-1.4 0l-5-5a1 1 0 1 1 1.4-1.42L11 13.59V4a1 1 0 0 1 1-1zm-7 16a1 1 0 1 0 0 2h14a1 1 0 1 0 0-2H5z';
  const CHECK_ICON_PATH =
    'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z';
  const HOVER_BLUE = 'rgb(29, 155, 240)';
  const HOVER_HALO = 'rgba(29, 155, 240, 0.1)';
  const SUCCESS_GREEN = 'rgb(0, 186, 124)';

  function guessExtension(url, fallback) {
    if (!url || typeof url !== 'string') return fallback;
    try {
      const parsed = new URL(url);
      const formatParam = parsed.searchParams.get('format');
      if (formatParam && /^[a-z0-9]{2,5}$/i.test(formatParam)) {
        return formatParam.toLowerCase();
      }
      const m = parsed.pathname.match(/\.([a-z0-9]{2,5})$/i);
      if (m) return m[1].toLowerCase();
    } catch (_) {
      const m = url.match(/\.([a-z0-9]{2,5})(?:\?|$)/i);
      if (m) return m[1].toLowerCase();
    }
    return fallback;
  }

  /**
   * Resolve downloadable lossless media items from a normalized tweet record.
   * Pure helper exported for unit testing.
   */
  function resolveMediaItems(rec, meta) {
    if (!rec || !Array.isArray(rec.media) || rec.media.length === 0) return [];
    const handle = String((meta && meta.handle) || 'x').replace(/[^A-Za-z0-9_]/g, '');
    const tweetId = String((meta && meta.tweetId) || rec.id || 'post');
    const items = [];

    for (const m of rec.media) {
      if (!m || typeof m !== 'object') continue;
      if (m.bestMp4) {
        items.push({
          url: m.bestMp4,
          ext: guessExtension(m.bestMp4, 'mp4'),
          kind: 'video'
        });
      } else if (m.origUrl) {
        items.push({
          url: m.origUrl,
          ext: guessExtension(m.origUrl, 'jpg'),
          kind: 'photo'
        });
      }
    }

    return items.map((item, idx) => ({
      url: item.url,
      kind: item.kind,
      filename:
        items.length === 1
          ? `${handle}_${tweetId}.${item.ext}`
          : `${handle}_${tweetId}_${idx + 1}.${item.ext}`
    }));
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Zero-permission download (Option A):
   * 1. Try CORS fetch -> Blob -> synthetic <a download> (works natively for pbs.twimg.com images).
   * 2. If blocked by CORS (e.g. certain video CDN edges), fall back cleanly to opening lossless URL in a new tab.
   */
  async function downloadSingleItem(item) {
    try {
      const res = await fetch(item.url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = item.filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => {
        try { URL.revokeObjectURL(blobUrl); } catch (_) {}
      }, 15000);
      return 'downloaded';
    } catch (_) {
      window.open(item.url, '_blank', 'noopener,noreferrer');
      return 'opened';
    }
  }

  function findMountTarget(article, slots, isFocalDetail, frontendMode) {
    const copyBtn = article.querySelector('[data-xplus="copy-md"]');
    if (copyBtn) return { mode: 'after', el: copyBtn };

    if (frontendMode === 'next' && slots.rightGroup) {
      return { mode: 'append', el: slots.rightGroup };
    }

    if (isFocalDetail && slots.bar) {
      return { mode: 'append', el: slots.bar };
    }

    const bm = slots.bookmarkBtn;
    if (bm && slots.bar) {
      let group = bm;
      while (group && group.parentElement && group.parentElement !== slots.bar) {
        group = group.parentElement;
      }
      if (group && group !== bm && group.parentElement === slots.bar) {
        return { mode: 'append', el: group };
      }
      return { mode: 'after', el: bm };
    }
    if (slots.bar) return { mode: 'append', el: slots.bar };
    return null;
  }

  function createMediaDownloadModule() {
    return {
      id: 'mediaDownload',
      order: 36,

      render(ctx) {
        const { article, frontendMode, meta, rec, slots, baseColor, isFocalDetail, config, store, dom, i18n } = ctx;
        const isNext = frontendMode === 'next';
        let btn = article.querySelector('[data-xplus="media-dl"]');
        const items = config.showMediaDownload ? resolveMediaItems(rec, meta) : [];

        if (!config.showMediaDownload || items.length === 0) {
          if (btn) btn.remove();
          return;
        }

        const target = findMountTarget(article, slots, isFocalDetail, frontendMode);
        if (!target) return;

        const iconSize = isFocalDetail ? (isNext ? '20px' : '22.5px') : '18.75px';

        if (!btn) {
          btn = document.createElement('button');
          btn.type = 'button';
          btn.setAttribute('data-xplus', 'media-dl');
          btn.style.position = 'relative';
          btn.style.display = 'inline-flex';
          btn.style.alignItems = 'center';
          btn.style.justifyContent = 'center';
          btn.style.background = 'transparent';
          btn.style.border = 'none';
          btn.style.padding = '0';
          btn.style.marginLeft = isFocalDetail ? '8px' : '8px';
          btn.style.alignSelf = 'center';
          btn.style.color = baseColor;
          btn.style.cursor = 'pointer';
          btn.style.transition = 'color 0.15s ease, opacity 0.15s ease';
          btn.style.flexShrink = '0';

          const halo = document.createElement('span');
          halo.setAttribute('data-xplus-halo', '1');
          halo.style.position = 'absolute';
          halo.style.inset = '-8px';
          halo.style.borderRadius = '9999px';
          halo.style.backgroundColor = 'transparent';
          halo.style.transition = 'background-color 0.15s ease';
          halo.style.pointerEvents = 'none';

          const iconWrap = document.createElement('span');
          iconWrap.setAttribute('data-xplus-icon', '1');
          iconWrap.style.display = 'inline-flex';
          iconWrap.style.alignItems = 'center';
          iconWrap.style.justifyContent = 'center';
          iconWrap.appendChild(dom.createSvgIcon(DOWNLOAD_ICON_PATH, { width: iconSize, height: iconSize }));

          btn.appendChild(halo);
          btn.appendChild(iconWrap);

          btn.__xplusBaseColor = baseColor;
          btn.__xplusHovered = false;
          btn.__xplusBusy = false;
          btn.__xplusDone = false;
          btn.__xplusTimer = null;

          btn.addEventListener('mouseenter', () => {
            btn.__xplusHovered = true;
            if (!btn.__xplusDone) {
              btn.style.color = HOVER_BLUE;
              halo.style.backgroundColor = HOVER_HALO;
            }
          });
          btn.addEventListener('mouseleave', () => {
            btn.__xplusHovered = false;
            if (!btn.__xplusDone) {
              btn.style.color = btn.__xplusBaseColor || baseColor;
            }
            halo.style.backgroundColor = 'transparent';
          });

          btn.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();

            const live = btn.__xplusLive;
            if (!live || btn.__xplusBusy) return;

            const latestRec = live.store.tweets.peek(live.meta.tweetId);
            const liveItems = resolveMediaItems(latestRec, live.meta);
            if (liveItems.length === 0) return;

            btn.__xplusBusy = true;
            btn.style.opacity = '0.55';

            let openedFallback = false;
            for (let i = 0; i < liveItems.length; i++) {
              const mode = await downloadSingleItem(liveItems[i]);
              if (mode === 'opened') openedFallback = true;
              if (i < liveItems.length - 1) await delay(160);
            }

            btn.__xplusBusy = false;
            btn.style.opacity = '1';
            btn.__xplusDone = true;
            btn.style.color = SUCCESS_GREEN;
            btn.setAttribute(
              'title',
              openedFallback
                ? live.i18n.t('mediaDlFallback')
                : live.i18n.t('mediaDlDone', { count: liveItems.length })
            );

            while (iconWrap.firstChild) iconWrap.removeChild(iconWrap.firstChild);
            iconWrap.appendChild(dom.createSvgIcon(CHECK_ICON_PATH, { width: live.iconSize, height: live.iconSize }));

            if (btn.__xplusTimer) clearTimeout(btn.__xplusTimer);
            btn.__xplusTimer = setTimeout(() => {
              btn.__xplusDone = false;
              btn.style.color = btn.__xplusHovered ? HOVER_BLUE : (btn.__xplusBaseColor || baseColor);
              btn.setAttribute('title', live.i18n.t('mediaDlTitle', { count: liveItems.length }));
              while (iconWrap.firstChild) iconWrap.removeChild(iconWrap.firstChild);
              iconWrap.appendChild(dom.createSvgIcon(DOWNLOAD_ICON_PATH, { width: live.iconSize, height: live.iconSize }));
            }, 1600);
          });

          if (target.mode === 'after') {
            target.el.after(btn);
          } else {
            target.el.appendChild(btn);
          }
        } else if (target.mode === 'after' && target.el.nextElementSibling !== btn) {
          target.el.after(btn);
        } else if (target.mode === 'append' && btn.parentElement !== target.el) {
          target.el.appendChild(btn);
        }

        // Keep live references fresh across virtual-scroll recycling
        btn.setAttribute('data-xplus-tid', meta.tweetId);
        const targetCls = isNext
          ? 'group x-engagement-button transition-colors hover:text-brand text-secondary'
          : '';
        if (btn.className !== targetCls) {
          btn.className = targetCls;
        }
        if (isNext) {
          btn.style.padding = '0 5px';
          btn.style.marginLeft = '0px';
          btn.style.minWidth = 'auto';
        } else {
          btn.style.padding = '0';
          btn.style.marginLeft = '8px';
          btn.style.minWidth = '';
        }
        btn.__xplusBaseColor = baseColor;
        btn.__xplusLive = { meta, store, i18n, iconSize };
        if (!btn.__xplusDone && !btn.__xplusHovered && btn.style.color !== baseColor) {
          btn.style.color = baseColor;
        }
        if (!btn.__xplusDone) {
          const tip = i18n.t('mediaDlTitle', { count: items.length });
          if (btn.getAttribute('title') !== tip) {
            btn.setAttribute('title', tip);
            btn.setAttribute('aria-label', tip);
          }
        }
      },

      cleanup(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('[data-xplus="media-dl"]').forEach((el) => {
          if (el.__xplusTimer) clearTimeout(el.__xplusTimer);
          el.remove();
        });
      }
    };
  }

  const exported = Object.freeze({
    createMediaDownloadModule,
    resolveMediaItems,
    guessExtension
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.mediaDownloadModule = exported;

  if (root.__XPlusNS.kernel) {
    root.__XPlusNS.kernel.registerModule(createMediaDownloadModule());
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
