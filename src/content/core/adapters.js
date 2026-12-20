(() => {
  'use strict';

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const ns = root.__XPlusNS || {};

  const STATUS_EXACT_RE = /^\/([A-Za-z0-9_]+)\/status\/(\d+)\/?$/;
  const STATUS_PATH_RE = /\/([A-Za-z0-9_]+)\/status\/(\d+)/;
  const AD_LABELS = new Set(['ad', 'promoted', '广告', '推广', '廣告', '推廣']);
  const BOOKMARK_ARIA_RE = /bookmark|书签|書籤|收藏/i;
  const BOOKMARKED_ARIA_RE = /remove\s+bookmark|bookmarked|取消书签|移除书签|取消收藏|已收藏/i;
  const UNBOOKMARKED_ARIA_RE = /^\s*(?:add\s+)?bookmark|添加书签|加入书签|书签|收藏/i;
  const SHARE_ARIA_RE = /share|分享/i;
  const REPLY_ARIA_RE = /\breply\b|\breplies\b|回复|回覆/i;
  const GROK_ACTION_ARIA_RE = /explain this post|grok|解释此帖|分析此帖|解釋此貼/i;
  const GROK_GLOBAL_ARIA_RE = /grok/i;
  const GROK_SELECTOR = 'button[aria-label*="grok" i], a[href*="/i/grok"], [data-testid*="grok" i]';

  function setImportantStyle(el, cssProp, camelProp, val) {
    if (!el || !el.style) return;
    if (typeof el.style.setProperty === 'function') {
      el.style.setProperty(cssProp, val, 'important');
    } else {
      el.style[camelProp] = val;
    }
  }

  function clearStyleProp(el, cssProp, camelProp) {
    if (!el || !el.style) return;
    if (typeof el.style.removeProperty === 'function') {
      el.style.removeProperty(cssProp);
    } else {
      el.style[camelProp] = '';
    }
  }

  function getDom(domOverride) {
    return domOverride || ns.dom || (typeof module !== 'undefined' && module.exports ? require('./dom.js') : null);
  }

  function hasClass(el, cls) {
    if (!el) return false;
    if (el.classList && typeof el.classList.contains === 'function') {
      return el.classList.contains(cls);
    }
    const cn = typeof el.className === 'string' ? el.className : (el.getAttribute ? el.getAttribute('class') || '' : '');
    return cn.split(/\s+/).includes(cls);
  }

  function belongsToArticle(el, article) {
    if (!el || !article) return false;
    if (typeof el.closest === 'function') {
      return el.closest('article') === article;
    }
    let curr = el;
    while (curr) {
      if (curr.tagName && curr.tagName.toUpperCase() === 'ARTICLE') {
        return curr === article;
      }
      curr = curr.parentElement;
    }
    return false;
  }

  function isXPlusOwned(el) {
    if (!el) return false;
    if (typeof el.hasAttribute === 'function' && (el.hasAttribute('data-xplus') || el.hasAttribute('data-xplus-views'))) {
      return true;
    }
    if (typeof el.closest === 'function' && el.closest('[data-xplus]')) {
      return true;
    }
    return false;
  }

  function hasSvgIcon(el, fragment) {
    if (!el || typeof el.querySelectorAll !== 'function') return false;
    const needle = String(fragment || '').toLowerCase();
    const uses = el.querySelectorAll('use');
    for (const u of uses) {
      const href = (u.getAttribute('href') || u.getAttribute('xlink:href') || '').toLowerCase();
      if (href && href.includes(needle)) return true;
    }
    return false;
  }

  /**
   * Collect visible native text inside an element while ignoring any `[data-xplus]` subtrees.
   * Supports both real browser DOM (`childNodes`) and lightweight unit-test mock nodes (`_text` + `children`).
   */
  function getNativeTextExcludingXPlus(el) {
    if (!el) return '';
    if (typeof el.hasAttribute === 'function' && el.hasAttribute('data-xplus')) return '';

    // Real DOM with childNodes (includes text nodes)
    if (el.childNodes && el.childNodes.length > 0) {
      let out = '';
      for (const child of el.childNodes) {
        if (child.nodeType === 3) {
          out += child.nodeValue || '';
        } else if (child.nodeType === 1) {
          out += getNativeTextExcludingXPlus(child);
        }
      }
      return out;
    }

    // Mock DOM fallback (`_text` + `children`)
    let out = typeof el._text === 'string' ? el._text : '';
    const children = el.children || [];
    if (children.length === 0 && !out && typeof el.textContent === 'string') {
      return el.textContent;
    }
    for (const child of children) {
      out += getNativeTextExcludingXPlus(child);
    }
    return out;
  }

  function hasNativeCountTextUnified(btn) {
    if (!btn) return false;
    if (typeof btn.querySelector === 'function') {
      const transition = btn.querySelector('[data-testid="app-text-transition-container"]');
      if (transition && /\d/.test(getNativeTextExcludingXPlus(transition).trim())) {
        return true;
      }
    }
    const txt = getNativeTextExcludingXPlus(btn).trim();
    return Boolean(txt && /\d/.test(txt));
  }

  function findClassicHandleSlotAnchor(article, meta, slots) {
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

  function climbSinglePurposeWrapper(candidate, stopBoundaries, forbiddenSelector) {
    let target = candidate;
    let curr = candidate.parentElement;
    let steps = 0;
    const stopSet = new Set(stopBoundaries.filter(Boolean));
    while (curr && !stopSet.has(curr) && steps < 4) {
      const siblingInteractive = curr.querySelectorAll
        ? curr.querySelectorAll('button, a, [role="button"], [role="link"]').length
        : 2;
      const hasForbidden =
        forbiddenSelector &&
        typeof curr.querySelector === 'function' &&
        Boolean(curr.querySelector(forbiddenSelector));
      if (siblingInteractive <= 1 && !hasForbidden) {
        target = curr;
        curr = curr.parentElement;
        steps++;
      } else {
        break;
      }
    }
    return target;
  }

  function createClassicAdapter(domOverride) {
    const dom = getDom(domOverride);

    return {
      mode: 'classic',

      matchesArticle(article) {
        return Boolean(
          article &&
          typeof article.getAttribute === 'function' &&
          article.getAttribute('data-testid') === 'tweet'
        );
      },

      getTweetMeta(article) {
        return dom.getTweetMeta(article);
      },

      findActionSlots(article) {
        const slots = dom.findActionSlots(article);
        if (!slots) return null;
        let rightGroup = null;
        if (slots.bookmarkBtn && slots.bar) {
          let group = slots.bookmarkBtn;
          while (group && group.parentElement && group.parentElement !== slots.bar) {
            group = group.parentElement;
          }
          if (group && group !== slots.bookmarkBtn && group.parentElement === slots.bar) {
            rightGroup = group;
          }
        }
        return {
          ...slots,
          rightGroup,
          shareBtn: null
        };
      },

      isFocalDetailTweet(article, meta, slots) {
        return dom.isFocalDetailTweet(article, meta, slots);
      },

      findFocalMetaRow(article, meta, slots) {
        return dom.findFocalMetaRow(article, meta, slots);
      },

      findHandleSlotAnchor(article, meta, slots) {
        return findClassicHandleSlotAnchor(article, meta, slots);
      },

      isAdArticle(article) {
        return dom.isAdArticle(article);
      },

      isBookmarked(bmBtn) {
        if (!bmBtn || typeof bmBtn.getAttribute !== 'function') return null;
        const tid = bmBtn.getAttribute('data-testid');
        if (tid === 'removeBookmark') return true;
        if (tid === 'bookmark') return false;
        return null;
      },

      hasNativeCountText(btn) {
        return dom.hasNativeCountText(btn);
      },

      findGrokTargets(article, slots) {
        const isSafe = (candidate) => {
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
        };

        const forbidden = '[data-testid="bookmark"], [data-testid="removeBookmark"], [data-testid="caret"], [data-xplus]';
        const targets = [];
        const seen = new Set();

        if (slots && slots.bar && typeof slots.bar.querySelector === 'function') {
          const barCandidate = slots.bar.querySelector(GROK_SELECTOR);
          if (isSafe(barCandidate)) {
            const wrapped = climbSinglePurposeWrapper(barCandidate, [slots.bar, article], forbidden);
            seen.add(wrapped);
            targets.push(wrapped);
          }
        }

        if (article && typeof article.querySelectorAll === 'function') {
          for (const candidate of article.querySelectorAll(GROK_SELECTOR)) {
            if (!isSafe(candidate)) continue;
            if (slots && slots.bar && typeof slots.bar.contains === 'function' && slots.bar.contains(candidate)) {
              continue;
            }
            if (dom.isInsideEmbeddedContainer(candidate, article)) continue;
            const wrapped = climbSinglePurposeWrapper(candidate, [article], forbidden);
            if (!seen.has(wrapped)) {
              seen.add(wrapped);
              targets.push(wrapped);
            }
          }
        }
        return targets;
      },

      getMutedColor(replyBtn) {
        return dom.getMutedColor(replyBtn);
      }
    };
  }

  function createNextXDSAdapter(domOverride) {
    const dom = getDom(domOverride);

    function getOwnEngagementButtons(container, article) {
      if (!container || typeof container.querySelectorAll !== 'function') return [];
      const btns = [];
      for (const btn of container.querySelectorAll('button.x-engagement-button')) {
        if (isXPlusOwned(btn)) continue;
        if (!belongsToArticle(btn, article)) continue;
        btns.push(btn);
      }
      return btns;
    }

    function findTimeElChild(timeLink) {
      if (!timeLink) return null;
      if (typeof timeLink.querySelector === 'function') {
        const nativeTime = timeLink.querySelector('time');
        if (nativeTime) return nativeTime;
      }
      const nativeChildren = Array.from(timeLink.children || []).filter(
        (c) => !c.hasAttribute || !c.hasAttribute('data-xplus')
      );
      if (nativeChildren.length === 1) {
        const childText = getNativeTextExcludingXPlus(nativeChildren[0]).trim();
        const linkText = getNativeTextExcludingXPlus(timeLink).trim();
        if (childText && childText === linkText) {
          return nativeChildren[0];
        }
      }
      return null;
    }

    function findCanonicalTimeLink(article) {
      if (!article || typeof article.querySelectorAll !== 'function') return null;
      const links = article.querySelectorAll('a[href*="/status/"]');
      for (const a of links) {
        if (!belongsToArticle(a, article)) continue;
        if (isXPlusOwned(a)) continue;
        const href = (a.getAttribute('href') || '').replace(/\?.*$/, '');
        if (!STATUS_EXACT_RE.test(href)) continue;
        const text = getNativeTextExcludingXPlus(a).trim();
        if (text.length > 0) return a;
      }
      return null;
    }

    function isAdArticleNext(article) {
      if (!article || typeof article.querySelectorAll !== 'function') return false;

      // Guard: Organic x-web posts have a canonical /handle/status/id timestamp link
      if (findCanonicalTimeLink(article)) return false;

      // Also skip if wrapped in a valid tweet [data-href="/handle/status/id"] without Ad badge
      const nodes = article.querySelectorAll('span, div');
      let checked = 0;
      for (const el of nodes) {
        if (++checked > 80) break;
        if (!belongsToArticle(el, article)) continue;
        if (isXPlusOwned(el)) continue;
        if (el.children && el.children.length > 0) continue;
        const text = (el.textContent || '').trim().toLowerCase();
        if (text && AD_LABELS.has(text)) {
          return true;
        }
      }
      return false;
    }

    return {
      mode: 'next',

      matchesArticle(article) {
        if (!article || typeof article.getAttribute !== 'function') return false;
        if (article.getAttribute('data-testid') === 'tweet') return false;
        // Skip nested quoted tweet <article> elements
        if (article.parentElement && typeof article.parentElement.closest === 'function') {
          if (article.parentElement.closest('article')) return false;
        }
        if (getOwnEngagementButtons(article, article).length > 0) return true;
        return isAdArticleNext(article);
      },

      getTweetMeta(article) {
        if (!article || typeof article.querySelectorAll !== 'function') return null;

        const pathname =
          typeof window !== 'undefined' && window.location && typeof window.location.pathname === 'string'
            ? window.location.pathname
            : '';
        const urlMatch = pathname.match(STATUS_PATH_RE);
        const focalIdInUrl = urlMatch ? urlMatch[2] : null;

        const wrapper = typeof article.closest === 'function'
          ? article.closest('[data-href*="/status/"]')
          : null;
        const wrapperHref = wrapper ? (wrapper.getAttribute('data-href') || '') : '';
        const wm = wrapperHref.match(/^\/([A-Za-z0-9_]+)\/status\/(\d+)/);

        const timeLink = findCanonicalTimeLink(article);

        let handle = wm ? wm[1] : null;
        let tweetId = wm ? wm[2] : null;

        if (!tweetId && timeLink) {
          const tm = (timeLink.getAttribute('href') || '').match(STATUS_PATH_RE);
          if (tm) {
            handle = tm[1];
            tweetId = tm[2];
          }
        }
        if (!tweetId) return null;

        const hasNativeAnalytics = Boolean(
          typeof article.querySelectorAll === 'function' &&
          Array.from(article.querySelectorAll('a[href*="/analytics"]')).some(
            (a) => belongsToArticle(a, article) && !isXPlusOwned(a)
          )
        );
        const isFocalDetail = Boolean(
          focalIdInUrl &&
          focalIdInUrl === tweetId &&
          (!wrapper || hasNativeAnalytics)
        );

        return {
          handle,
          tweetId,
          timeLink,
          timeEl: findTimeElChild(timeLink),
          isFocalDetail
        };
      },

      findActionSlots(article) {
        if (!article || typeof article.querySelectorAll !== 'function') return null;

        const ownButtons = getOwnEngagementButtons(article, article);
        if (ownButtons.length === 0) return null;

        const replyBtn =
          ownButtons.find((b) => hasSvgIcon(b, '#icon-reply') || hasSvgIcon(b, 'icon-reply')) ||
          ownButtons.find((b) => REPLY_ARIA_RE.test(b.getAttribute('aria-label') || '')) ||
          null;
        if (!replyBtn) return null;

        // Locate direct flex-1 replySlot and the action bar container
        let replySlot = replyBtn.parentElement;
        let bar = replySlot ? replySlot.parentElement : null;
        let climb = 0;
        while (bar && bar !== article && climb < 3) {
          const nativeChildren = Array.from(bar.children || []).filter(
            (c) => !c.hasAttribute || !c.hasAttribute('data-xplus')
          );
          if (nativeChildren.length >= 3) break;
          replySlot = bar;
          bar = bar.parentElement;
          climb++;
        }
        if (!replySlot || !bar || bar === article) return null;

        // Filter out any already-injected [data-xplus] siblings so re-renders stay aligned
        const nativeSlots = Array.from(bar.children || []).filter(
          (c) => !c.hasAttribute || !c.hasAttribute('data-xplus')
        );
        const replyIdx = nativeSlots.indexOf(replySlot);
        const baseIdx = replyIdx >= 0 ? replyIdx : 0;

        const repostSlot = nativeSlots[baseIdx + 1] || null;
        const likeSlot = nativeSlots[baseIdx + 2] || null;
        const rightGroup = nativeSlots[nativeSlots.length - 1] || null;

        const repostBtn = repostSlot ? getOwnEngagementButtons(repostSlot, article)[0] || null : null;
        const likeBtn = likeSlot ? getOwnEngagementButtons(likeSlot, article)[0] || null : null;

        const shareBtn =
          ownButtons.find((b) => hasSvgIcon(b, 'share')) ||
          ownButtons.find((b) => SHARE_ARIA_RE.test(b.getAttribute('aria-label') || '')) ||
          null;

        const isGrokBtn = (b) => {
          if (!b) return false;
          if (hasSvgIcon(b, 'grok')) return true;
          const aria = b.getAttribute('aria-label') || '';
          if (GROK_ACTION_ARIA_RE.test(aria)) return true;
          const tid = b.getAttribute('data-testid') || '';
          return /grok/i.test(tid);
        };

        let bookmarkBtn =
          ownButtons.find((b) => hasSvgIcon(b, 'bookmark')) ||
          ownButtons.find((b) => BOOKMARK_ARIA_RE.test(b.getAttribute('aria-label') || '')) ||
          null;

        // Focal detail 4+1 layout fallback: 4th native flex-1 slot is Bookmark
        if (!bookmarkBtn && nativeSlots.length >= baseIdx + 5) {
          const fourthBtn = getOwnEngagementButtons(nativeSlots[baseIdx + 3], article)[0] || null;
          if (fourthBtn && fourthBtn !== shareBtn && !isGrokBtn(fourthBtn)) {
            bookmarkBtn = fourthBtn;
          }
        }

        // List rightGroup fallback: button in rightGroup that is neither Grok nor Share
        if (!bookmarkBtn && rightGroup && rightGroup !== likeSlot) {
          const rightBtns = getOwnEngagementButtons(rightGroup, article);
          const nonShareNonGrok = rightBtns.filter((b) => b !== shareBtn && !isGrokBtn(b));
          bookmarkBtn = nonShareNonGrok[nonShareNonGrok.length - 1] || null;
        }

        return {
          bar,
          replySlot,
          retweetSlot: repostSlot,
          likeSlot,
          rightGroup: rightGroup && rightGroup !== likeSlot ? rightGroup : null,
          replyBtn,
          retweetBtn: repostBtn,
          likeBtn,
          bookmarkBtn,
          shareBtn,
          userNameRow: null,
          tweetTextEl: null
        };
      },

      isFocalDetailTweet(article, meta, slots) {
        if (meta && typeof meta.isFocalDetail === 'boolean') {
          return meta.isFocalDetail;
        }
        return dom.isFocalDetailTweet(article, meta, slots);
      },

      findFocalMetaRow(article, meta, slots) {
        if (!article || !meta || !meta.timeLink) return null;

        let analyticsLink = null;
        if (typeof article.querySelectorAll === 'function') {
          for (const a of article.querySelectorAll('a[href*="/analytics"]')) {
            if (!belongsToArticle(a, article) || isXPlusOwned(a)) continue;
            analyticsLink = a;
            break;
          }
        }

        if (analyticsLink) {
          const timeAncestors = new Set();
          let p = meta.timeLink.parentElement;
          while (p && p !== article) {
            timeAncestors.add(p);
            p = p.parentElement;
          }
          let lca = analyticsLink.parentElement;
          while (lca && lca !== article && !timeAncestors.has(lca)) {
            lca = lca.parentElement;
          }
          if (
            lca &&
            lca !== article &&
            !(slots && slots.bar && typeof lca.contains === 'function' && lca.contains(slots.bar))
          ) {
            let viewsEl = analyticsLink;
            while (viewsEl && viewsEl.parentElement && viewsEl.parentElement !== lca) {
              viewsEl = viewsEl.parentElement;
            }
            let timeSlot = meta.timeLink;
            while (timeSlot && timeSlot.parentElement && timeSlot.parentElement !== lca) {
              timeSlot = timeSlot.parentElement;
            }
            return {
              row: lca,
              viewsEl: viewsEl && viewsEl.parentElement === lca ? viewsEl : analyticsLink,
              timeSlot: timeSlot && timeSlot.parentElement === lca ? timeSlot : meta.timeLink,
              hasNativeViews: true
            };
          }
        }

        // Fallback to parent strip of timeLink (e.g. focal tweet with views not yet rendered)
        const timeParent = meta.timeLink.parentElement;
        if (
          timeParent &&
          timeParent !== article &&
          !(slots && slots.bar && typeof timeParent.contains === 'function' && timeParent.contains(slots.bar))
        ) {
          const grandParent = timeParent.parentElement;
          if (
            grandParent &&
            grandParent !== article &&
            !(slots && slots.bar && typeof grandParent.contains === 'function' && grandParent.contains(slots.bar)) &&
            hasClass(timeParent, 'inline-flex')
          ) {
            return {
              row: grandParent,
              viewsEl: null,
              timeSlot: timeParent,
              hasNativeViews: false
            };
          }
          return {
            row: timeParent,
            viewsEl: null,
            timeSlot: meta.timeLink,
            hasNativeViews: false
          };
        }

        return null;
      },

      findHandleSlotAnchor(article, meta) {
        if (!article || typeof article.querySelectorAll !== 'function') return null;

        const targetHandle = meta && meta.handle ? meta.handle.toLowerCase() : null;
        let fallbackLink = null;

        for (const a of article.querySelectorAll('a[href]')) {
          if (!belongsToArticle(a, article) || isXPlusOwned(a)) continue;
          if (meta && a === meta.timeLink) continue;
          const text = getNativeTextExcludingXPlus(a).trim();
          if (!text.startsWith('@')) continue;

          const cleanTextHandle = text.slice(1).toLowerCase();
          const hrefPath = (a.getAttribute('href') || '').replace(/\?.*$/, '').replace(/\/$/, '').toLowerCase();

          if (targetHandle && (cleanTextHandle === targetHandle || hrefPath === `/${targetHandle}`)) {
            return a;
          }
          if (!fallbackLink) fallbackLink = a;
        }

        if (fallbackLink) return fallbackLink;

        // Fallback: plain <span> starting with @
        let fallbackSpan = null;
        for (const span of article.querySelectorAll('span')) {
          if (!belongsToArticle(span, article) || isXPlusOwned(span)) continue;
          if (span.children && span.children.length > 0) continue;
          const text = (span.textContent || '').trim();
          if (!text.startsWith('@')) continue;
          if (targetHandle && text.slice(1).toLowerCase() === targetHandle) {
            return span;
          }
          if (!fallbackSpan) fallbackSpan = span;
        }

        return fallbackSpan;
      },

      isAdArticle(article) {
        return isAdArticleNext(article);
      },

      isBookmarked(bmBtn) {
        if (!bmBtn || typeof bmBtn.getAttribute !== 'function') return null;
        const pressed = bmBtn.getAttribute('aria-pressed');
        if (pressed === 'true') return true;
        if (pressed === 'false') return false;

        const label = bmBtn.getAttribute('aria-label') || '';
        if (label) {
          if (BOOKMARKED_ARIA_RE.test(label)) return true;
          if (UNBOOKMARKED_ARIA_RE.test(label)) return false;
        }

        if (hasSvgIcon(bmBtn, 'bookmark-fill') || hasSvgIcon(bmBtn, 'bookmark-active')) {
          return true;
        }
        return null;
      },

      hasNativeCountText(btn) {
        return hasNativeCountTextUnified(btn);
      },

      /**
       * Find the innermost native text container holding the numeric counter inside an x-web
       * engagement button (e.g. `<span>1.6K</span>` inside repost/like/bookmark buttons).
       */
      findNativeCountEl(btn) {
        if (!btn || typeof btn.querySelectorAll !== 'function') return null;
        const candidates = btn.querySelectorAll('span, div');
        let best = null;
        let bestDepth = -1;

        for (const el of candidates) {
          if (isXPlusOwned(el)) continue;
          const tag = el.tagName ? el.tagName.toUpperCase() : '';
          if (tag === 'SVG' || tag === 'USE' || tag === 'PATH') continue;
          if (typeof el.querySelector === 'function' && el.querySelector('svg')) continue;
          const txt = getNativeTextExcludingXPlus(el).trim();
          if (!txt || !/\d/.test(txt)) continue;

          // Prefer deepest element whose own native text contains digits (leaf counter span)
          let depth = 0;
          let curr = el;
          while (curr && curr !== btn && depth < 12) {
            curr = curr.parentElement;
            depth++;
          }
          if (depth >= bestDepth) {
            bestDepth = depth;
            best = el;
          }
        }
        return best;
      },

      /**
       * Ensure an x-web innermost count element renders its native text + inline XPlus badges
       * (`(527)`, `+1.4K`, `+17.6K`) on a single centered flex line without getting clipped by
       * any inner rolling-number `overflow-hidden` wrapper inside the button.
       */
      ensureInlineCountContainer(countEl, hostBtn) {
        if (!countEl) return null;
        if (countEl.getAttribute('data-xplus-count-flex') !== '1') {
          countEl.setAttribute('data-xplus-count-flex', '1');
          countEl.style.display = 'inline-flex';
          countEl.style.alignItems = 'center';
          countEl.style.whiteSpace = 'nowrap';
        }
        if (
          hostBtn &&
          typeof window !== 'undefined' &&
          typeof window.getComputedStyle === 'function'
        ) {
          let curr = countEl;
          let guard = 0;
          while (curr && curr !== hostBtn && guard < 4) {
            const cs = window.getComputedStyle(curr);
            if (cs && (cs.overflow === 'hidden' || cs.overflowX === 'hidden' || cs.overflow === 'clip' || cs.overflowX === 'clip')) {
              curr.setAttribute('data-xplus-overflow-tuned', '1');
              setImportantStyle(curr, 'overflow', 'overflow', 'visible');
            }
            curr = curr.parentElement;
            guard++;
          }
        }
        return countEl;
      },

      /**
       * Ensure a unified vertically-centered `[data-xplus="bm-group"]` container inside `bmBtn`
       * so bookmark count (`1.7K`) and growth delta (`+1.6K`) share the exact same midline.
       */
      ensureBookmarkGroup(bmBtn, opts = {}) {
        if (!bmBtn || typeof document === 'undefined') return null;
        const isFocalDetail = Boolean(opts.isFocalDetail);

        let group = bmBtn.querySelector('[data-xplus="bm-group"]');
        if (!group) {
          group = document.createElement('span');
          group.setAttribute('data-xplus', 'bm-group');
          group.style.display = 'inline-flex';
          group.style.alignItems = 'center';
          group.style.gap = '3px';
          group.style.lineHeight = '1';
          group.style.height = '100%';
          group.style.whiteSpace = 'nowrap';
          group.style.verticalAlign = 'middle';

          // Compensate for icon-only button hit-box padding or Tailwind flex gap so visual spacing
          // between the bookmark icon and count matches Reply/Repost/Like (~4px).
          let marginLeft = '2px';
          const svg = typeof bmBtn.querySelector === 'function' ? bmBtn.querySelector('svg') : null;
          if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
            const btnStyle = window.getComputedStyle(bmBtn);
            const colGap = parseFloat(btnStyle && (btnStyle.columnGap || btnStyle.gap)) || 0;
            const svgWrap = svg && svg.parentElement && svg.parentElement !== bmBtn ? svg.parentElement : null;
            const wrapRect = svgWrap && typeof svgWrap.getBoundingClientRect === 'function'
              ? svgWrap.getBoundingClientRect()
              : null;
            const wrapStyle = svgWrap ? window.getComputedStyle(svgWrap) : null;
            const wrapPr = parseFloat(wrapStyle && wrapStyle.paddingRight) || 0;
            if (wrapRect && wrapRect.width >= 28) {
              marginLeft = '-4px';
            } else if (wrapPr >= 4) {
              marginLeft = '-2px';
            } else if (colGap >= 4) {
              marginLeft = '0px';
            }
          }
          group.style.marginLeft = marginLeft;

          // Mount directly after the SVG (or its immediate wrapper inside bmBtn)
          let iconAnchor = svg;
          while (iconAnchor && iconAnchor.parentElement && iconAnchor.parentElement !== bmBtn) {
            iconAnchor = iconAnchor.parentElement;
          }
          if (iconAnchor && iconAnchor.parentElement === bmBtn) {
            iconAnchor.after(group);
          } else {
            bmBtn.appendChild(group);
          }
        }

        bmBtn.setAttribute('data-xplus-bm-tuned', '1');
        setImportantStyle(bmBtn, 'display', 'display', 'inline-flex');
        setImportantStyle(bmBtn, 'align-items', 'alignItems', 'center');
        setImportantStyle(bmBtn, 'width', 'width', 'auto');
        setImportantStyle(bmBtn, 'min-width', 'minWidth', 'auto');
        bmBtn.style.marginRight = isFocalDetail ? '' : '4px';

        return group;
      },

      cleanupBookmarkGroupIfEmpty(bmBtn) {
        if (!bmBtn || typeof bmBtn.querySelector !== 'function') return;
        const group = bmBtn.querySelector('[data-xplus="bm-group"]');
        if (group && (!group.children || group.children.length === 0)) {
          group.remove();
        }
        if (!bmBtn.querySelector('[data-xplus="bm-group"]') && !bmBtn.querySelector('[data-xplus="bm-count"]')) {
          if (bmBtn.getAttribute('data-xplus-bm-tuned') === '1') {
            clearStyleProp(bmBtn, 'display', 'display');
            clearStyleProp(bmBtn, 'align-items', 'alignItems');
            clearStyleProp(bmBtn, 'width', 'width');
            clearStyleProp(bmBtn, 'min-width', 'minWidth');
            bmBtn.style.marginRight = '';
            bmBtn.removeAttribute('data-xplus-bm-tuned');
          }
        }
      },

      /**
       * Switch x-web list/reply action bars from equal slot width (`flex-1` / `min-w-0`)
       * to equal net gap (`flex: 0 0 auto !important` + `justify-content: space-between !important`)
       * so narrow Reply (`1K`) does not create a wide dead gap before Repost (`1.6K (527)`).
       */
      tuneActionBarLayout(slots, extraSlot, opts = {}) {
        if (!slots || !slots.bar) return;
        slots.bar.setAttribute('data-xplus-next-bar-tuned', '1');
        setImportantStyle(slots.bar, 'display', 'display', 'flex');
        setImportantStyle(slots.bar, 'align-items', 'alignItems', 'center');
        setImportantStyle(slots.bar, 'justify-content', 'justifyContent', 'space-between');
        setImportantStyle(slots.bar, 'column-gap', 'columnGap', '2px');

        const leftSlots = [slots.replySlot, slots.retweetSlot, slots.likeSlot, extraSlot].filter(Boolean);
        for (const s of leftSlots) {
          s.setAttribute('data-xplus-next-slot-tuned', '1');
          setImportantStyle(s, 'flex', 'flex', '0 0 auto');
          setImportantStyle(s, 'width', 'width', 'auto');
          setImportantStyle(s, 'min-width', 'minWidth', 'auto');
          setImportantStyle(s, 'padding-right', 'paddingRight', '0px');
          setImportantStyle(s, 'display', 'display', 'inline-flex');
          setImportantStyle(s, 'align-items', 'alignItems', 'center');
        }

        // Tighten native engagement button horizontal padding on dense timelines
        // while keeping the leftmost button flush-left aligned.
        if (slots.replyBtn) {
          slots.replyBtn.setAttribute('data-xplus-next-btn-tuned', '1');
          setImportantStyle(slots.replyBtn, 'padding-left', 'paddingLeft', opts.viewsOnLeft ? '4px' : '0px');
          setImportantStyle(slots.replyBtn, 'padding-right', 'paddingRight', '4px');
        }
        for (const btn of [slots.retweetBtn, slots.likeBtn]) {
          if (!btn) continue;
          btn.setAttribute('data-xplus-next-btn-tuned', '1');
          setImportantStyle(btn, 'padding-left', 'paddingLeft', '4px');
          setImportantStyle(btn, 'padding-right', 'paddingRight', '4px');
        }
      },

      findGrokTargets(article, slots) {
        if (!article || typeof article.querySelectorAll !== 'function') return [];

        const protectedBtns = new Set(
          slots
            ? [slots.replyBtn, slots.retweetBtn, slots.likeBtn, slots.bookmarkBtn, slots.shareBtn].filter(Boolean)
            : []
        );

        const targets = [];
        const seen = new Set();

        const addGrokCandidate = (el) => {
          const wrapped = climbSinglePurposeWrapper(
            el,
            [slots && slots.rightGroup, slots && slots.bar, article],
            '[data-xplus]'
          );
          // Safety: never hide a wrapper containing Bookmark or Share
          if (
            (slots && slots.bookmarkBtn && typeof wrapped.contains === 'function' && wrapped.contains(slots.bookmarkBtn)) ||
            (slots && slots.shareBtn && typeof wrapped.contains === 'function' && wrapped.contains(slots.shareBtn))
          ) {
            if (!seen.has(el)) {
              seen.add(el);
              targets.push(el);
            }
          } else if (!seen.has(wrapped)) {
            seen.add(wrapped);
            targets.push(wrapped);
          }
        };

        // Rule A: Semantic match ("Explain this post", "Grok", "解释此帖", icon-grok, or icon-only /i/grok link)
        const candidates = article.querySelectorAll('button, a, [role="button"]');
        for (const el of candidates) {
          if (!belongsToArticle(el, article) || isXPlusOwned(el)) continue;
          if (protectedBtns.has(el)) continue;

          const tag = el.tagName ? el.tagName.toUpperCase() : '';
          const aria = el.getAttribute('aria-label') || '';
          const href = el.getAttribute('href') || '';
          const tid = el.getAttribute('data-testid') || '';
          const inActionBar = Boolean(slots && slots.bar && typeof slots.bar.contains === 'function' && slots.bar.contains(el));
          const isIconOnlyLink = tag === 'A' && getNativeTextExcludingXPlus(el).trim().length === 0;
          const isGrokLink = href.includes('/i/grok') && (inActionBar || isIconOnlyLink);

          const isGrok =
            GROK_ACTION_ARIA_RE.test(aria) ||
            isGrokLink ||
            /grok/i.test(tid) ||
            hasSvgIcon(el, 'grok');

          if (isGrok) addGrokCandidate(el);
        }

        // Rule B: Language-agnostic structural fallback inside rightGroup —
        // button positioned before bookmarkBtn with inline <svg> (no <use>) and no bookmark/share icon
        if (slots && slots.rightGroup) {
          const rightBtns = getOwnEngagementButtons(slots.rightGroup, article);
          const bmIdx = slots.bookmarkBtn ? rightBtns.indexOf(slots.bookmarkBtn) : -1;
          if (bmIdx > 0) {
            for (let i = 0; i < bmIdx; i++) {
              const btn = rightBtns[i];
              if (protectedBtns.has(btn)) continue;
              if (hasSvgIcon(btn, 'bookmark') || hasSvgIcon(btn, 'share')) continue;
              const hasSvg = Boolean(typeof btn.querySelector === 'function' && btn.querySelector('svg'));
              const hasUse = Boolean(typeof btn.querySelector === 'function' && btn.querySelector('use'));
              if (hasSvg && !hasUse) {
                addGrokCandidate(btn);
              }
            }
          }
        }

        return targets;
      },

      getMutedColor(replyBtn) {
        return dom.getMutedColor(replyBtn);
      }
    };
  }

  /**
   * Locate global Grok entry points outside tweet articles (left nav `/i/grok`, top bar,
   * bottom-right floating Grok drawer/button). Used by declutter module when `hideGrokButton` is ON.
   * @param {Document | Element} doc
   */
  function findGlobalGrokTargets(doc) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return [];

    const targets = [];
    const seen = new Set();
    const candidates = doc.querySelectorAll('a[href*="/i/grok"], button[aria-label], a[aria-label], [data-testid*="grok" i]');

    const isForbiddenContainer = (el) => {
      if (!el || !el.tagName) return true;
      const tag = el.tagName.toUpperCase();
      return tag === 'NAV' || tag === 'MAIN' || tag === 'HEADER' || tag === 'ASIDE' || tag === 'BODY' || tag === 'HTML';
    };

    for (const el of candidates) {
      if (isXPlusOwned(el)) continue;
      if (typeof el.closest === 'function' && el.closest('article')) continue;

      const href = el.getAttribute('href') || '';
      const aria = el.getAttribute('aria-label') || '';
      const tid = el.getAttribute('data-testid') || '';

      const isNavGrok = /^\/i\/grok(?:$|[/?#])/.test(href) || /https?:\/\/(?:x|twitter)\.com\/i\/grok(?:$|[/?#])/.test(href);
      const isAriaGrok = GROK_GLOBAL_ARIA_RE.test(aria);
      const isTestIdGrok = /grok/i.test(tid);

      if (!isNavGrok && !isAriaGrok && !isTestIdGrok) continue;

      // Climb at most 2 single-purpose wrapper divs so sidebar/floating slot collapses cleanly
      let target = el;
      let curr = el.parentElement;
      let steps = 0;
      while (curr && !isForbiddenContainer(curr) && steps < 2) {
        const interactiveCount = curr.querySelectorAll
          ? curr.querySelectorAll('button, a, [role="button"], [role="link"]').length
          : 2;
        if (interactiveCount <= 1 && !(curr.querySelector && curr.querySelector('[data-xplus]'))) {
          target = curr;
          curr = curr.parentElement;
          steps++;
        } else {
          break;
        }
      }

      if (!seen.has(target)) {
        seen.add(target);
        targets.push(target);
      }
    }

    return targets;
  }

  function createDualAdapters(domOverride) {
    const classic = createClassicAdapter(domOverride);
    const next = createNextXDSAdapter(domOverride);

    function resolveAdapter(article) {
      if (!article) return null;
      if (classic.matchesArticle(article)) return classic;
      if (next.matchesArticle(article)) return next;
      return null;
    }

    /**
     * Dynamically scan both Classic RNW (`article[data-testid="tweet"]`) and
     * Next-Web XDS (`article:not([data-testid="tweet"])`) cards in DOM order.
     * Supports hot SPA route switching and mixed-engine pages seamlessly.
     * @param {Document | Element} doc
     */
    function queryAllArticles(doc) {
      const items = [];
      let classicCount = 0;
      let nextCount = 0;

      if (!doc || typeof doc.querySelectorAll !== 'function') {
        return { items, classicCount, nextCount, engine: 'none' };
      }

      let allArticles = Array.from(doc.querySelectorAll('article') || []);
      if (allArticles.length === 0) {
        allArticles = Array.from(doc.querySelectorAll('article[data-testid="tweet"]') || []);
      }
      for (const article of allArticles) {
        const adapter = resolveAdapter(article);
        if (!adapter) continue;
        if (adapter.mode === 'classic') classicCount++;
        else nextCount++;
        items.push({ article, adapter });
      }

      const engine =
        classicCount > 0 && nextCount > 0
          ? 'mixed'
          : nextCount > 0
            ? 'x-web'
            : classicCount > 0
              ? 'classic'
              : 'none';

      return { items, classicCount, nextCount, engine };
    }

    return Object.freeze({
      classic,
      next,
      resolveAdapter,
      queryAllArticles
    });
  }

  const defaultAdapters = createDualAdapters(ns.dom);

  const exported = Object.freeze({
    createClassicAdapter,
    createNextXDSAdapter,
    createDualAdapters,
    findGlobalGrokTargets,
    getNativeTextExcludingXPlus,
    hasNativeCountTextUnified,
    setImportantStyle,
    clearStyleProp,
    classic: defaultAdapters.classic,
    next: defaultAdapters.next,
    resolveAdapter: defaultAdapters.resolveAdapter,
    queryAllArticles: defaultAdapters.queryAllArticles
  });

  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.adapters = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
