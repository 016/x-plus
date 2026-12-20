(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STATUS_HREF_RE = /\/([A-Za-z0-9_]+)\/status\/(\d+)/;
  const STATUS_SUBROUTE_RE = /\/status\/\d+\/(?:photo|video|analytics|quotes|retweets|likes|hidden|history)(?:\/|$|\?)/i;
  const AD_LABELS = new Set(['ad', 'promoted', '广告', '推广', '廣告', '推廣']);

  const compactFmt = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1
  });
  const fullFmt = new Intl.NumberFormat('en-US');

  /**
   * Format numbers like X native counters (e.g. 950 -> "950", 1250 -> "1.3K").
   * @param {number} n
   * @returns {string}
   */
  function formatCount(n) {
    if (!Number.isFinite(n) || n < 0) return '';
    return n < 1000 ? String(Math.trunc(n)) : compactFmt.format(n);
  }

  function formatFullCount(n) {
    if (!Number.isFinite(n) || n < 0) return '';
    return fullFmt.format(Math.trunc(n));
  }

  /**
   * Compute total engagements & engagement rate (%) from a normalized tweet record.
   * Formula: (likes + replies + retweets + quotes + bookmarks) / views * 100
   * @param {Record<string, any> | undefined} rec
   */
  function calculateEngagement(rec) {
    if (!rec || typeof rec !== 'object') {
      return { total: 0, rate: null };
    }
    const total =
      (rec.likes || 0) +
      (rec.replies || 0) +
      (rec.retweets || 0) +
      (rec.quotes || 0) +
      (rec.bookmarks || 0);
    const rate = typeof rec.views === 'number' && rec.views > 0
      ? (total / rec.views) * 100
      : null;
    return { total, rate };
  }

  /**
   * Check whether a node lives inside an embedded Quote Tweet, card, ad container,
   * or tweet body text — prevents misreading quoted/linked tweet IDs as the outer tweet ID.
   * @param {Element} el
   * @param {Element} article
   */
  function isInsideEmbeddedContainer(el, article) {
    let curr = el ? el.parentElement : null;
    while (curr && curr !== article) {
      const tag = curr.tagName ? curr.tagName.toUpperCase() : '';
      if (tag !== 'A' && curr.getAttribute('role') === 'link') {
        return true;
      }
      const tid = curr.getAttribute('data-testid');
      if (
        tid === 'card.wrapper' ||
        tid === 'placementTracking' ||
        tid === 'quoteTweet' ||
        tid === 'tweetText' ||
        tid === 'tweetPhoto'
      ) {
        return true;
      }
      curr = curr.parentElement;
    }
    return false;
  }

  /**
   * Detect whether a tweet article is a promoted Ad card (DOM fallback for unlinked Ads).
   * Note: Do NOT match `[data-testid="placementTracking"]` because X wraps regular organic
   * video players in `placementTracking` as well. Organic tweets always carry a header `<time>`
   * permalink, whereas Promoted Ad cards omit `<time>` and show a standalone `Ad`/`广告` label.
   * @param {Element} article
   */
  function isAdArticle(article) {
    if (!article || typeof article.querySelector !== 'function') return false;

    // Organic posts (including organic video posts) have a header status <time> link
    const statusLinks = article.querySelectorAll('a[href*="/status/"]');
    for (const link of statusLinks) {
      if (typeof link.closest === 'function' && link.closest('article') !== article) continue;
      if (isInsideEmbeddedContainer(link, article)) continue;
      if (link.querySelector('time')) return false;
    }

    const spans = article.querySelectorAll('span');
    let checked = 0;
    for (const span of spans) {
      if (++checked > 60) break;
      if (isInsideEmbeddedContainer(span, article)) continue;
      if (span.children && span.children.length > 0) continue;
      const text = (span.textContent || '').trim().toLowerCase();
      if (text && AD_LABELS.has(text)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Extract canonical handle, tweetId, and timestamp anchor for the outer tweet article.
   * Prioritizes canonical <time> permalinks and focal URL tweet IDs on /status/:id pages,
   * while skipping embedded Quote Tweets and sub-route links (/photo/, /analytics, /quotes).
   * @param {Element} article
   */
  function getTweetMeta(article) {
    if (!article || typeof article.querySelectorAll !== 'function') return null;

    const pathMatch =
      typeof window !== 'undefined' && window.location && typeof window.location.pathname === 'string'
        ? window.location.pathname.match(/\/status\/(\d+)/)
        : null;
    const urlFocalId = pathMatch ? pathMatch[1] : null;

    const candidates = article.querySelectorAll('a[href*="/status/"]');
    let best = null;

    for (const link of candidates) {
      if (typeof link.closest === 'function' && link.closest('article') !== article) continue;
      if (link.hasAttribute('data-xplus-views') || (typeof link.closest === 'function' && link.closest('[data-xplus]'))) {
        continue;
      }
      if (isInsideEmbeddedContainer(link, article)) continue;

      const href = link.getAttribute('href') || '';
      const m = href.match(STATUS_HREF_RE);
      if (!m) continue;

      const timeEl = link.querySelector('time');
      const isSubRoute = STATUS_SUBROUTE_RE.test(href);
      let score = 0;
      if (timeEl) score += 100;
      if (!isSubRoute) score += 40;
      if (urlFocalId && m[2] === urlFocalId) score += 20;
      if (link.getAttribute('tabindex') === '-1') score += 10;

      if (!best || score > best.score) {
        best = {
          score,
          handle: m[1],
          tweetId: m[2],
          timeLink: timeEl && !isSubRoute ? link : null,
          timeEl: timeEl && !isSubRoute ? timeEl : null
        };
      }
    }

    if (!best) return null;
    return {
      handle: best.handle,
      tweetId: best.tweetId,
      timeLink: best.timeLink,
      timeEl: best.timeEl
    };
  }

  /**
   * Locate the action bar via LCA of reply & like buttons (resilient to 0-engagement posts
   * missing role="group"), plus common mount anchors reserved for v0.2/v0.3 modules.
   * @param {Element} article
   */
  function findActionSlots(article) {
    if (!article || typeof article.querySelector !== 'function') return null;

    const replyBtn = article.querySelector('[data-testid="reply"]');
    const likeBtn = article.querySelector('[data-testid="like"], [data-testid="unlike"]');
    if (!replyBtn || !likeBtn) return null;

    const replyAncestors = new Set();
    let p = replyBtn.parentElement;
    while (p && p !== article) {
      replyAncestors.add(p);
      p = p.parentElement;
    }

    let bar = likeBtn.parentElement;
    while (bar && bar !== article && !replyAncestors.has(bar)) {
      bar = bar.parentElement;
    }
    if (!bar || bar === article) return null;

    let replySlot = replyBtn;
    while (replySlot && replySlot.parentElement !== bar) {
      replySlot = replySlot.parentElement;
    }
    let likeSlot = likeBtn;
    while (likeSlot && likeSlot.parentElement !== bar) {
      likeSlot = likeSlot.parentElement;
    }
    if (!replySlot || !likeSlot) return null;

    const retweetBtn = article.querySelector('[data-testid="retweet"], [data-testid="unretweet"]');
    let retweetSlot = retweetBtn;
    while (retweetSlot && retweetSlot.parentElement && retweetSlot.parentElement !== bar) {
      retweetSlot = retweetSlot.parentElement;
    }
    if (retweetSlot && retweetSlot.parentElement !== bar) retweetSlot = null;

    const bookmarkBtn = article.querySelector('[data-testid="bookmark"], [data-testid="removeBookmark"]');
    const userNameRow = article.querySelector('[data-testid="User-Name"]');
    const tweetTextEl = article.querySelector('[data-testid="tweetText"]');

    return {
      bar,
      replySlot,
      retweetSlot: retweetSlot || null,
      likeSlot,
      replyBtn,
      retweetBtn: retweetBtn || null,
      likeBtn,
      bookmarkBtn: bookmarkBtn || null,
      userNameRow: userNameRow || null,
      tweetTextEl: tweetTextEl || null
    };
  }

  function parseRgbColor(bg) {
    if (!bg || typeof bg !== 'string') return null;
    const m = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)/i);
    if (!m) return null;
    const alpha = m[4] !== undefined ? Number(m[4]) : 1;
    if (Number.isFinite(alpha) && alpha === 0) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }

  function detectTheme() {
    if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
      return 'lights-out';
    }
    const candidates = [
      typeof document !== 'undefined' ? document.body : null,
      typeof document !== 'undefined' ? document.documentElement : null
    ];
    for (const el of candidates) {
      if (!el) continue;
      const bg = window.getComputedStyle(el).backgroundColor;
      if (bg === 'rgb(255, 255, 255)') return 'light';
      if (bg === 'rgb(21, 32, 43)') return 'dim';
      const rgb = parseRgbColor(bg);
      if (!rgb) continue;
      const [r, g, b] = rgb;
      if (r > 200 && g > 200 && b > 200) return 'light';
      if (b > r + 8 && r >= 15 && r <= 45 && g >= 20 && g <= 55) return 'dim';
      return 'lights-out';
    }
    return 'lights-out';
  }

  /**
   * Sample X's native muted action-bar gray from reply button inner nodes or button itself
   * (avoiding inherited bright white or active like pink).
   * @param {Element} replyBtn
   */
  function getMutedColor(replyBtn) {
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function' && replyBtn) {
      const probes = [
        typeof replyBtn.querySelector === 'function' ? replyBtn.querySelector('[dir]') : null,
        typeof replyBtn.querySelector === 'function' ? replyBtn.querySelector('svg') : null,
        replyBtn
      ];
      for (const probe of probes) {
        if (!probe) continue;
        const color = window.getComputedStyle(probe).color;
        if (
          color &&
          color !== 'rgb(231, 233, 234)' &&
          color !== 'rgb(255, 255, 255)' &&
          color !== 'rgb(15, 20, 25)' &&
          color !== 'rgb(0, 0, 0)' &&
          color !== 'rgb(249, 24, 128)'
        ) {
          return color;
        }
      }
    }
    const theme = detectTheme();
    if (theme === 'light') return 'rgb(83, 100, 113)';
    if (theme === 'dim') return 'rgb(139, 152, 165)';
    return 'rgb(113, 118, 123)';
  }

  /**
   * Detect whether this article is the focal (main) tweet on a /status/<id> detail page.
   * @param {Element} article
   * @param {{ tweetId: string, timeLink?: Element | null }} meta
   * @param {{ replyBtn: Element, userNameRow?: Element | null }} slots
   */
  function isFocalDetailTweet(article, meta, slots) {
    if (typeof window === 'undefined' || !meta || !window.location) return false;
    const pathname = window.location.pathname || '';
    const exactStatusRe = new RegExp(`/status/${meta.tweetId}(?:$|/|\\?)`);
    if (!exactStatusRe.test(pathname)) return false;

    const svg = slots && slots.replyBtn ? slots.replyBtn.querySelector('svg') : null;
    const svgWidth = svg && typeof svg.getBoundingClientRect === 'function'
      ? svg.getBoundingClientRect().width
      : 0;
    if (svgWidth > 20) return true;

    if (article.querySelector('a[href$="/analytics"]:not([data-xplus-views])')) {
      return true;
    }

    // On focal detail pages, X moves the timestamp strip below the tweet body (outside User-Name)
    const userRow = (slots && slots.userNameRow) || article.querySelector('[data-testid="User-Name"]');
    if (meta.timeLink && (!userRow || !userRow.contains(meta.timeLink))) {
      return true;
    }

    return false;
  }

  /**
   * Locate the focal tweet's bottom metadata strip (`12-16 06:59 · 13.4M Views`) and native Views anchor.
   * Returns null when the timestamp lives inside the header User-Name row (timeline / reply cards).
   * @param {Element} article
   * @param {{ timeLink?: Element | null }} meta
   * @param {{ userNameRow?: Element | null }} [slots]
   */
  function findFocalMetaRow(article, meta, slots) {
    if (!article || !meta || !meta.timeLink) return null;
    const userRow = (slots && slots.userNameRow) || article.querySelector('[data-testid="User-Name"]');
    if (userRow && userRow.contains(meta.timeLink)) return null;

    let row = null;
    let viewsEl = null;
    let timeSlot = meta.timeLink;

    let curr = meta.timeLink.parentElement;
    let depth = 0;
    while (curr && curr !== article && depth < 4) {
      if (
        typeof curr.querySelector === 'function' &&
        curr.querySelector('[data-testid="tweetText"], [data-testid="User-Name"], [data-testid="reply"], [role="group"]')
      ) {
        break;
      }

      const analyticsLink = typeof curr.querySelector === 'function'
        ? curr.querySelector('a[href$="/analytics"]:not([data-xplus-views])')
        : null;
      if (analyticsLink) {
        let vSlot = analyticsLink;
        while (vSlot && vSlot.parentElement && vSlot.parentElement !== curr) {
          vSlot = vSlot.parentElement;
        }
        row = curr;
        viewsEl = vSlot && vSlot.parentElement === curr ? vSlot : analyticsLink;
        const tChild = Array.from(curr.children || []).find(
          (c) => c === meta.timeLink || (typeof c.contains === 'function' && c.contains(meta.timeLink))
        );
        if (tChild) timeSlot = tChild;
        break;
      }

      const children = Array.from(curr.children || []).filter(
        (c) => !c.hasAttribute('data-xplus')
      );
      const tIdx = children.findIndex((c) => c === meta.timeLink || (typeof c.contains === 'function' && c.contains(meta.timeLink)));
      if (tIdx >= 0 && children.length > tIdx + 1) {
        let candidateViews = null;
        for (let i = tIdx + 1; i < children.length; i++) {
          const text = (children[i].textContent || '').replace(/[\s·•]+/g, '');
          if (text.length > 0 && /\d/.test(text)) {
            candidateViews = children[i];
          }
        }
        if (candidateViews) {
          row = curr;
          viewsEl = candidateViews;
          timeSlot = children[tIdx];
          break;
        }
      }

      curr = curr.parentElement;
      depth++;
    }

    if (!row) {
      const parent = meta.timeLink.parentElement;
      if (
        parent &&
        parent !== article &&
        !(typeof parent.querySelector === 'function' &&
          parent.querySelector('[data-testid="tweetText"], [data-testid="User-Name"], [data-testid="reply"], [role="group"]'))
      ) {
        row = parent;
      }
    }

    if (!row) return null;
    return {
      row,
      viewsEl,
      timeSlot,
      hasNativeViews: Boolean(viewsEl)
    };
  }

  /**
   * Check whether a native X action button (e.g. bookmark on focal detail pages)
   * already displays a native numeric count so XPlus avoids duplicating it.
   * @param {Element} btn
   */
  function hasNativeCountText(btn) {
    if (!btn || typeof btn.querySelector !== 'function') return false;
    const transition = btn.querySelector('[data-testid="app-text-transition-container"]');
    if (transition && /\d/.test((transition.textContent || '').trim())) {
      return true;
    }
    if (typeof btn.querySelectorAll === 'function') {
      const spans = btn.querySelectorAll('span');
      for (const s of spans) {
        if (s.hasAttribute('data-xplus')) continue;
        if (typeof s.closest === 'function' && s.closest('[data-xplus]')) continue;
        if (s.children && s.children.length > 0) continue;
        const txt = (s.textContent || '').trim();
        if (txt && /\d/.test(txt)) return true;
      }
    }
    return false;
  }

  /**
   * Trusted-Types-safe SVG element factory (zero innerHTML usage).
   * @param {string} pathD
   * @param {{ width?: string, height?: string }} [opts]
   */
  function createSvgIcon(pathD, opts = {}) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.width = opts.width || '18.75px';
    svg.style.height = opts.height || '18.75px';
    svg.style.fill = 'currentColor';
    svg.style.flexShrink = '0';

    const g = document.createElementNS(SVG_NS, 'g');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', pathD);
    g.appendChild(path);
    svg.appendChild(g);
    return svg;
  }

  const exported = Object.freeze({
    formatCount,
    formatFullCount,
    calculateEngagement,
    isInsideEmbeddedContainer,
    isAdArticle,
    getTweetMeta,
    findActionSlots,
    detectTheme,
    getMutedColor,
    isFocalDetailTweet,
    findFocalMetaRow,
    hasNativeCountText,
    createSvgIcon
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.dom = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
