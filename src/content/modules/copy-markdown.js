(() => {
  'use strict';

  const COPY_ICON_PATH =
    'M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z';
  const CHECK_ICON_PATH =
    'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z';
  const HOVER_BLUE = 'rgb(29, 155, 240)';
  const HOVER_HALO = 'rgba(29, 155, 240, 0.1)';
  const SUCCESS_GREEN = 'rgb(0, 186, 124)';

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatLocalDateTime(ms) {
    if (!Number.isFinite(ms)) return '';
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function fmtInt(n) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return null;
    return new Intl.NumberFormat('en-US').format(Math.trunc(n));
  }

  /**
   * Format a normalized tweet (plus optional author, quoted tweet, and DOM fallback text)
   * into clean, paste-ready Markdown for Obsidian, Notion, or AI prompts.
   * Pure helper exported for unit testing.
   */
  function formatTweetMarkdown({ meta, rec, author, quotedRec, quotedAuthor, domText }) {
    const handle = (meta && meta.handle) || (author && author.screenName) || 'unknown';
    const tweetId = (meta && meta.tweetId) || (rec && rec.id) || '';
    const displayName = author && author.name ? author.name : null;
    const url = tweetId ? `https://x.com/${handle}/status/${tweetId}` : `https://x.com/${handle}`;

    const timeMs =
      (rec && typeof rec.createdAtMs === 'number' ? rec.createdAtMs : null) ||
      (meta && meta.timeEl && typeof meta.timeEl.getAttribute === 'function'
        ? Date.parse(meta.timeEl.getAttribute('datetime') || '')
        : NaN);
    const timeStr = Number.isFinite(timeMs) ? formatLocalDateTime(timeMs) : '';

    // Build concise metrics summary
    const metrics = [];
    if (rec) {
      if (typeof rec.views === 'number') metrics.push(`${fmtInt(rec.views)} Views`);
      if (typeof rec.likes === 'number') metrics.push(`${fmtInt(rec.likes)} Likes`);
      if (typeof rec.replies === 'number') metrics.push(`${fmtInt(rec.replies)} Replies`);
      if (typeof rec.retweets === 'number') metrics.push(`${fmtInt(rec.retweets)} Retweets`);
      if (typeof rec.quotes === 'number' && rec.quotes > 0) metrics.push(`${fmtInt(rec.quotes)} Quotes`);
      if (typeof rec.bookmarks === 'number') metrics.push(`${fmtInt(rec.bookmarks)} Bookmarks`);
      if (typeof rec.views === 'number' && rec.views > 0) {
        const total =
          (rec.likes || 0) +
          (rec.replies || 0) +
          (rec.retweets || 0) +
          (rec.quotes || 0) +
          (rec.bookmarks || 0);
        const er = ((total / rec.views) * 100).toFixed(2);
        metrics.push(`ER ${er}%`);
      }
    }

    const lines = [
      displayName ? `### ${displayName} (@${handle})` : `### @${handle}`,
      `- **URL**: ${url}`
    ];
    if (timeStr) lines.push(`- **Time**: ${timeStr}`);
    if (author && typeof author.followers === 'number') {
      lines.push(`- **Author Followers**: ${fmtInt(author.followers)}`);
    }
    if (metrics.length > 0) {
      lines.push(`- **Metrics**: ${metrics.join(' · ')}`);
    }

    // Prefer full untruncated note_tweet text straight from memory (no need to click Show more)
    const body = (
      (rec && rec.noteFullText) ||
      (rec && rec.fullText) ||
      (typeof domText === 'string' ? domText : '')
    ).trim();

    if (body) {
      lines.push('', body);
    }

    // Include quoted tweet context if captured
    if (quotedRec) {
      const qHandle = (quotedAuthor && quotedAuthor.screenName) || 'quoted';
      const qUrl = quotedRec.id ? `https://x.com/${qHandle}/status/${quotedRec.id}` : '';
      const qBody = (quotedRec.noteFullText || quotedRec.fullText || '').trim();
      if (qBody || qUrl) {
        lines.push('', `> **Quoted @${qHandle}**${qUrl ? ` (${qUrl})` : ''}`);
        if (qBody) {
          lines.push('>');
          for (const line of qBody.split('\n')) {
            lines.push(line ? `> ${line}` : '>');
          }
        }
      }
    }

    // Include lossless images (?name=orig) and highest-bitrate MP4 video links
    const mediaList = rec && Array.isArray(rec.media) ? rec.media : [];
    if (mediaList.length > 0) {
      lines.push('', '#### Media');
      mediaList.forEach((m, idx) => {
        const n = idx + 1;
        if (m.bestMp4) {
          lines.push(`- [Video ${n} (MP4 HD)](${m.bestMp4})`);
        } else if (m.origUrl) {
          lines.push(`- ![Image ${n}](${m.origUrl})`);
        }
      });
    }

    return lines.join('\n');
  }

  async function writeClipboardText(text) {
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}

    if (typeof document !== 'undefined' && document.body) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.pointerEvents = 'none';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return Boolean(ok);
      } catch (_) {}
    }
    return false;
  }

  function findMountTarget(slots, isFocalDetail, frontendMode) {
    // Next-Web (x-web): append tools cleanly into the right compact group (div.flex.shrink-0.items-center)
    if (frontendMode === 'next' && slots.rightGroup) {
      return { mode: 'append', el: slots.rightGroup };
    }
    // On focal detail pages, Bookmark and Share sit in separate top-level action slots;
    // appending to slots.bar places XPlus tools neatly after Share at the far right.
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
    if (slots.bar) {
      return { mode: 'append', el: slots.bar };
    }
    return null;
  }

  function createCopyMarkdownModule() {
    return {
      id: 'copyMarkdown',
      order: 35,

      render(ctx) {
        const { article, frontendMode, meta, slots, baseColor, isFocalDetail, config, store, dom, i18n } = ctx;
        const isNext = frontendMode === 'next';
        let btn = article.querySelector('[data-xplus="copy-md"]');

        if (!config.showCopyMarkdown) {
          if (btn) btn.remove();
          return;
        }

        const target = findMountTarget(slots, isFocalDetail, frontendMode);
        if (!target) return;

        const iconSize = isFocalDetail ? (isNext ? '20px' : '22.5px') : '18.75px';

        if (!btn) {
          btn = document.createElement('button');
          btn.type = 'button';
          btn.setAttribute('data-xplus', 'copy-md');
          btn.style.position = 'relative';
          btn.style.display = 'inline-flex';
          btn.style.alignItems = 'center';
          btn.style.justifyContent = 'center';
          btn.style.background = 'transparent';
          btn.style.border = 'none';
          btn.style.padding = '0';
          btn.style.marginLeft = isFocalDetail ? '6px' : '8px';
          btn.style.alignSelf = 'center';
          btn.style.color = baseColor;
          btn.style.cursor = 'pointer';
          btn.style.transition = 'color 0.15s ease';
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
          iconWrap.appendChild(dom.createSvgIcon(COPY_ICON_PATH, { width: iconSize, height: iconSize }));

          btn.appendChild(halo);
          btn.appendChild(iconWrap);

          btn.__xplusBaseColor = baseColor;
          btn.__xplusHovered = false;
          btn.__xplusCopied = false;
          btn.__xplusTimer = null;

          btn.addEventListener('mouseenter', () => {
            btn.__xplusHovered = true;
            if (!btn.__xplusCopied) {
              btn.style.color = HOVER_BLUE;
              halo.style.backgroundColor = HOVER_HALO;
            }
          });
          btn.addEventListener('mouseleave', () => {
            btn.__xplusHovered = false;
            if (!btn.__xplusCopied) {
              btn.style.color = btn.__xplusBaseColor || baseColor;
            }
            halo.style.backgroundColor = 'transparent';
          });

          btn.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();

            const live = btn.__xplusLive;
            if (!live) return;

            const rec = live.store.tweets.peek(live.meta.tweetId);
            const author = live.store.getAuthorForTweet(rec, live.meta && live.meta.handle);
            const quotedRec = rec && rec.quotedTweetId ? live.store.tweets.peek(rec.quotedTweetId) : undefined;
            const quotedAuthor = quotedRec ? live.store.getAuthorForTweet(quotedRec) : undefined;
            const domText = live.tweetTextEl ? (live.tweetTextEl.innerText || live.tweetTextEl.textContent || '') : '';

            const md = formatTweetMarkdown({
              meta: live.meta,
              rec,
              author,
              quotedRec,
              quotedAuthor,
              domText
            });

            const ok = await writeClipboardText(md);
            if (btn.__xplusTimer) clearTimeout(btn.__xplusTimer);

            if (ok) {
              btn.__xplusCopied = true;
              btn.style.color = SUCCESS_GREEN;
              btn.setAttribute('title', live.i18n.t('copyMdCopied'));
              while (iconWrap.firstChild) iconWrap.removeChild(iconWrap.firstChild);
              iconWrap.appendChild(dom.createSvgIcon(CHECK_ICON_PATH, { width: live.iconSize, height: live.iconSize }));

              btn.__xplusTimer = setTimeout(() => {
                btn.__xplusCopied = false;
                btn.style.color = btn.__xplusHovered ? HOVER_BLUE : (btn.__xplusBaseColor || baseColor);
                btn.setAttribute('title', live.i18n.t('copyMdTitle'));
                while (iconWrap.firstChild) iconWrap.removeChild(iconWrap.firstChild);
                iconWrap.appendChild(dom.createSvgIcon(COPY_ICON_PATH, { width: live.iconSize, height: live.iconSize }));
              }, 1600);
            } else {
              btn.setAttribute('title', live.i18n.t('copyMdFailed'));
            }
          });

          if (target.mode === 'after') {
            target.el.after(btn);
          } else {
            target.el.appendChild(btn);
          }
        } else if (target.mode === 'append' && btn.parentElement !== target.el) {
          target.el.appendChild(btn);
        } else if (target.mode === 'after' && target.el.nextElementSibling !== btn) {
          target.el.after(btn);
        }

        // Keep live metadata fresh across virtual-scroll DOM recycling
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
          btn.style.marginLeft = isFocalDetail ? '6px' : '8px';
          btn.style.minWidth = '';
        }
        btn.__xplusBaseColor = baseColor;
        btn.__xplusLive = {
          meta,
          store,
          tweetTextEl: slots.tweetTextEl,
          i18n,
          iconSize
        };
        if (!btn.__xplusCopied && !btn.__xplusHovered && btn.style.color !== baseColor) {
          btn.style.color = baseColor;
        }
        if (!btn.__xplusCopied) {
          const tip = i18n.t('copyMdTitle');
          if (btn.getAttribute('title') !== tip) {
            btn.setAttribute('title', tip);
            btn.setAttribute('aria-label', tip);
          }
        }
      },

      cleanup(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('[data-xplus="copy-md"]').forEach((el) => {
          if (el.__xplusTimer) clearTimeout(el.__xplusTimer);
          el.remove();
        });
      }
    };
  }

  const exported = Object.freeze({
    createCopyMarkdownModule,
    formatTweetMarkdown,
    formatLocalDateTime
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.copyMarkdownModule = exported;

  if (root.__XPlusNS.kernel) {
    root.__XPlusNS.kernel.registerModule(createCopyMarkdownModule());
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
