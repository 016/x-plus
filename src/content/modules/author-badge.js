(() => {
  'use strict';

  const FONT_STACK =
    'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';
  const NEW_ACCOUNT_DAYS = 180;
  const MS_PER_DAY = 86400000;

  /**
   * Compute normalized author profile badge details.
   * Pure helper exported for unit testing.
   * @param {Record<string, any> | undefined} author
   * @param {number} [nowMs]
   */
  function computeAuthorBadge(author, nowMs = Date.now()) {
    if (!author || typeof author !== 'object') {
      return {
        followers: null,
        createdYear: null,
        shortYear: null,
        ageDays: null,
        isNewAccount: false,
        statusesCount: null
      };
    }

    const followers = typeof author.followers === 'number' && Number.isFinite(author.followers)
      ? author.followers
      : null;
    const statusesCount = typeof author.statusesCount === 'number' && Number.isFinite(author.statusesCount)
      ? author.statusesCount
      : null;

    let createdYear = null;
    let shortYear = null;
    let ageDays = null;
    if (typeof author.createdAtMs === 'number' && Number.isFinite(author.createdAtMs)) {
      createdYear = new Date(author.createdAtMs).getFullYear();
      shortYear = String(createdYear).slice(-2);
      ageDays = Math.max(0, Math.floor((nowMs - author.createdAtMs) / MS_PER_DAY));
    }

    return {
      followers,
      createdYear,
      shortYear,
      ageDays,
      isNewAccount: ageDays !== null && ageDays <= NEW_ACCOUNT_DAYS,
      statusesCount
    };
  }

  /**
   * Find the insertion anchor right after the author's `@handle` slot (before the `· timestamp`).
   * Uses LCA between `@handle` link and `timeLink` when both share the header row so the badge
   * never ends up inside the `<a>` tag or behind the timestamp.
   */
  function findHandleSlotAnchor(article, meta, slots) {
    const row = (slots && slots.userNameRow) || article.querySelector('[data-testid="User-Name"]');
    if (!row) return meta && meta.timeLink ? meta.timeLink : null;

    const links = row.querySelectorAll('a[href]');
    const targetHandle = meta && meta.handle ? meta.handle.toLowerCase() : null;
    let handleLink = null;

    for (const link of links) {
      if (meta && link === meta.timeLink) continue;
      const text = (link.textContent || '').trim();
      if (text.startsWith('@')) {
        if (!targetHandle || text.slice(1).toLowerCase() === targetHandle) {
          handleLink = link;
          break;
        }
        if (!handleLink) handleLink = link;
      }
    }

    if (!handleLink) {
      // Fallback for views where @handle is rendered as plain <span> text inside User-Name
      const spans = row.querySelectorAll('span');
      for (const span of spans) {
        if (span.hasAttribute('data-xplus')) continue;
        if (span.children && span.children.length > 0) continue;
        const text = (span.textContent || '').trim();
        if (text.startsWith('@')) {
          if (!targetHandle || text.slice(1).toLowerCase() === targetHandle) {
            handleLink = span;
            break;
          }
          if (!handleLink) handleLink = span;
        }
      }
    }

    if (!handleLink) {
      return meta && meta.timeLink && row.contains(meta.timeLink) ? meta.timeLink : null;
    }

    // If timeLink is inside User-Name (timeline cards), climb from handleLink to the sibling
    // container sharing the same flex row as timeLink (right before the `·` dot separator).
    if (meta && meta.timeLink && row.contains(meta.timeLink)) {
      const timeAncestors = new Set();
      let p = meta.timeLink.parentElement;
      while (p && p !== article) {
        timeAncestors.add(p);
        p = p.parentElement;
      }
      let slot = handleLink;
      while (slot && slot.parentElement && slot.parentElement !== article && !timeAncestors.has(slot.parentElement)) {
        slot = slot.parentElement;
      }
      if (slot && slot.parentElement && timeAncestors.has(slot.parentElement)) {
        return slot;
      }
    }

    return handleLink;
  }

  function createAuthorBadgeModule() {
    return {
      id: 'authorBadge',
      order: 32,

      render(ctx) {
        const {
          article,
          adapter,
          frontendMode,
          meta,
          author,
          slots,
          baseColor,
          theme,
          isFocalDetail,
          config,
          dom,
          i18n
        } = ctx;
        const existing = article.querySelector('[data-xplus="author-badge"]');

        if (!config.showAuthorBadge || !author) {
          if (existing) existing.remove();
          return;
        }

        const info = computeAuthorBadge(author);
        if (info.followers === null && !info.isNewAccount) {
          if (existing) existing.remove();
          return;
        }

        const anchor =
          adapter && typeof adapter.findHandleSlotAnchor === 'function'
            ? adapter.findHandleSlotAnchor(article, meta, slots)
            : findHandleSlotAnchor(article, meta, slots);
        if (!anchor) {
          if (existing) existing.remove();
          return;
        }

        const parts = [];
        if (info.followers !== null) {
          parts.push(dom.formatCount(info.followers));
        }
        if (info.isNewAccount && info.shortYear) {
          parts.push(i18n.t('authorNewTag', { yr: info.shortYear }));
        }
        const label = parts.join(' · ');

        const tooltip = info.isNewAccount
          ? i18n.t('authorNewTitle', {
              days: info.ageDays,
              followers: info.followers !== null ? dom.formatFullCount(info.followers) : '-',
              year: info.createdYear || '-'
            })
          : i18n.t('authorTitle', {
              followers: info.followers !== null ? dom.formatFullCount(info.followers) : '-',
              year: info.createdYear || '-',
              posts: info.statusesCount !== null ? dom.formatFullCount(info.statusesCount) : '-'
            });

        const isLight = theme === 'light';
        const sig = `${label}|${info.isNewAccount ? 1 : 0}|${theme}|${i18n.lang}`;

        // On Classic focal 2-line User-Name headers, ensure the @handle wrapper flows horizontally
        // so the follower badge sits beside @handle instead of wrapping onto a 3rd line.
        // Next-Web already wraps @handle inside `flex max-w-full min-w-0 items-center gap-2`.
        const userRow = frontendMode === 'next'
          ? null
          : ((slots && slots.userNameRow) || article.querySelector('[data-testid="User-Name"]'));
        if (frontendMode !== 'next' && isFocalDetail && anchor.parentElement && anchor.parentElement !== userRow) {
          const parentLinks = typeof anchor.parentElement.querySelectorAll === 'function'
            ? anchor.parentElement.querySelectorAll('a[href]').length
            : 2;
          if (parentLinks <= 1) {
            const pStyle = typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
              ? window.getComputedStyle(anchor.parentElement)
              : null;
            if (!pStyle || pStyle.flexDirection === 'column' || pStyle.display === 'block') {
              anchor.parentElement.setAttribute('data-xplus-handle-row', '1');
              anchor.parentElement.style.display = 'flex';
              anchor.parentElement.style.flexDirection = 'row';
              anchor.parentElement.style.alignItems = 'center';
              anchor.parentElement.style.flexWrap = 'wrap';
            }
          }
        }

        let badge = existing;
        if (!badge) {
          badge = document.createElement('span');
          badge.setAttribute('data-xplus', 'author-badge');
          badge.style.display = 'inline-flex';
          badge.style.alignItems = 'center';
          badge.style.alignSelf = 'center';
          badge.style.height = '19px';
          badge.style.padding = '0 6px';
          badge.style.marginLeft = '5px';
          badge.style.marginRight = '1px';
          badge.style.borderRadius = '9999px';
          badge.style.fontFamily = FONT_STACK;
          badge.style.fontSize = '12px';
          badge.style.lineHeight = '16px';
          badge.style.fontWeight = '500';
          badge.style.fontVariantNumeric = 'tabular-nums';
          badge.style.whiteSpace = 'nowrap';
          badge.style.flexShrink = '0';
          badge.style.cursor = 'default';
          badge.addEventListener('click', (e) => e.stopPropagation());
          anchor.after(badge);
        } else if (anchor.nextElementSibling !== badge) {
          anchor.after(badge);
        }

        badge.setAttribute('data-xplus-tid', meta.tweetId);
        if (badge.getAttribute('data-xplus-sig') !== sig) {
          badge.setAttribute('data-xplus-sig', sig);
          badge.textContent = label;
          badge.setAttribute('title', tooltip);

          if (info.isNewAccount) {
            badge.style.color = isLight ? 'rgb(180, 100, 0)' : 'rgb(255, 173, 31)';
            badge.style.backgroundColor = isLight ? 'rgba(245, 158, 11, 0.12)' : 'rgba(255, 173, 31, 0.14)';
            badge.style.border = isLight ? '1px solid rgba(245, 158, 11, 0.34)' : '1px solid rgba(255, 173, 31, 0.30)';
          } else {
            badge.style.color = baseColor;
            badge.style.backgroundColor = isLight ? 'rgba(83, 100, 113, 0.08)' : 'rgba(113, 118, 123, 0.14)';
            badge.style.border = isLight ? '1px solid rgba(83, 100, 113, 0.22)' : '1px solid rgba(113, 118, 123, 0.26)';
          }
        }
      },

      cleanup(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('[data-xplus="author-badge"]').forEach((el) => el.remove());
        root.querySelectorAll('[data-xplus-handle-row="1"]').forEach((el) => {
          el.style.display = '';
          el.style.flexDirection = '';
          el.style.alignItems = '';
          el.style.flexWrap = '';
          el.removeAttribute('data-xplus-handle-row');
        });
      }
    };
  }

  const exported = Object.freeze({
    createAuthorBadgeModule,
    computeAuthorBadge,
    findHandleSlotAnchor,
    NEW_ACCOUNT_DAYS
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.authorBadgeModule = exported;

  if (root.__XPlusNS.kernel) {
    root.__XPlusNS.kernel.registerModule(createAuthorBadgeModule());
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
