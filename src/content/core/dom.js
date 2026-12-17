(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STATUS_HREF_RE = /\/([A-Za-z0-9_]+)\/status\/(\d+)/;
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
      if (curr.getAttribute('role') === 'link' && curr.hasAttribute('tabindex')) {
        return true;
      }
      const tid = curr.getAttribute('data-testid');
      if (
        tid === 'card.wrapper' ||
        tid === 'placementTracking' ||
        tid === 'quoteTweet' ||
        tid === 'tweetText'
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
   * @param {Element} article
   */
  function getTweetMeta(article) {
    if (!article || typeof article.querySelectorAll !== 'function') return null;

    const candidates = article.querySelectorAll('a[href*="/status/"]');
    let bestLink = null;
    let timeEl = null;

    for (const link of candidates) {
      if (typeof link.closest === 'function' && link.closest('article') !== article) continue;
      if (isInsideEmbeddedContainer(link, article)) continue;
      const t = link.querySelector('time');
      if (t) {
        bestLink = link;
        timeEl = t;
        break;
      }
      if (!bestLink) bestLink = link;
    }

    if (!bestLink) return null;
    const href = bestLink.getAttribute('href') || '';
    const m = href.match(STATUS_HREF_RE);
    if (!m) return null;

    return {
      handle: m[1],
      tweetId: m[2],
      timeLink: timeEl ? bestLink : null,
      timeEl: timeEl || null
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

  function detectTheme() {
    if (typeof window === 'undefined' || !document.body) return 'lights-out';
    const bg = window.getComputedStyle(document.body).backgroundColor;
    if (bg === 'rgb(255, 255, 255)') return 'light';
    if (bg === 'rgb(21, 32, 43)') return 'dim';
    return 'lights-out';
  }

  /**
   * Sample X's native muted action-bar gray from reply button inner nodes
   * (avoiding inherited bright white or active like pink).
   * @param {Element} replyBtn
   */
  function getMutedColor(replyBtn) {
    if (typeof window !== 'undefined' && replyBtn) {
      const probe = replyBtn.querySelector('[dir]') || replyBtn.querySelector('svg');
      const color = probe ? window.getComputedStyle(probe).color : '';
      if (
        color &&
        color !== 'rgb(231, 233, 234)' &&
        color !== 'rgb(255, 255, 255)' &&
        color !== 'rgb(15, 20, 25)' &&
        color !== 'rgb(249, 24, 128)'
      ) {
        return color;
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
   * @param {{ tweetId: string }} meta
   * @param {{ replyBtn: Element }} slots
   */
  function isFocalDetailTweet(article, meta, slots) {
    if (typeof window === 'undefined' || !meta) return false;
    if (!window.location.pathname.includes('/status/' + meta.tweetId)) return false;

    const svg = slots && slots.replyBtn ? slots.replyBtn.querySelector('svg') : null;
    const svgWidth = svg && typeof svg.getBoundingClientRect === 'function'
      ? svg.getBoundingClientRect().width
      : 0;
    if (svgWidth > 20) return true;

    return Boolean(article.querySelector('a[href$="/analytics"]:not([data-xplus-views])'));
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
    createSvgIcon
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.dom = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
