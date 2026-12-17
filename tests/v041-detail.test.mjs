import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const constants = require('../src/shared/constants.js');
const i18n = require('../src/shared/i18n.js');
const eventsMod = require('../src/content/core/events.js');
const storeMod = require('../src/content/core/store.js');
const extractorMod = require('../src/content/core/extractor.js');
const snifferMod = require('../src/content/core/sniffer.js');
const dom = require('../src/content/core/dom.js');
const trafficDBMod = require('../src/content/core/traffic-db.js');
const { createViewsModule } = require('../src/content/modules/views.js');
const { createBookmarksModule } = require('../src/content/modules/bookmarks.js');
const { createSignalsModule } = require('../src/content/modules/signals.js');
const { createHeaderMetaModule } = require('../src/content/modules/header-meta.js');
const { createAuthorBadgeModule } = require('../src/content/modules/author-badge.js');
const { createCopyMarkdownModule } = require('../src/content/modules/copy-markdown.js');
const { createMediaDownloadModule } = require('../src/content/modules/media-download.js');
const { createTrafficMonitorModule } = require('../src/content/modules/traffic-monitor.js');
const { findGrokTargets } = require('../src/content/modules/declutter.js');

/**
 * Lightweight zero-dependency DOM node mock supporting querySelector/All, after/before/appendChild/remove.
 */
function createMockNode(tag, attrs = {}, text = '') {
  const node = {
    tagName: tag.toUpperCase(),
    attrs: { ...attrs },
    style: {},
    className: '',
    children: [],
    parentElement: null,
    _text: text,
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this._text + this.children.map((c) => c.textContent).join('');
    },
    set textContent(v) {
      this._text = String(v ?? '');
      this.children = [];
    },
    get firstChild() { return this.children[0] || null; },
    get nextElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 ? this.parentElement.children[idx + 1] || null : null;
    },
    get previousElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx > 0 ? this.parentElement.children[idx - 1] || null : null;
    },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    removeAttribute(k) { delete this.attrs[k]; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
    addEventListener() {},
    getBoundingClientRect() { return { width: 22.5, height: 22.5, left: 100, top: 100, bottom: 120 }; },
    contains(other) {
      let c = other;
      while (c) {
        if (c === this) return true;
        c = c.parentElement;
      }
      return false;
    },
    appendChild(child) {
      if (child.parentElement) child.remove();
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) {
        this.children.splice(idx, 1);
        child.parentElement = null;
      }
      return child;
    },
    remove() {
      if (this.parentElement) this.parentElement.removeChild(this);
    },
    after(other) {
      if (!this.parentElement) return;
      if (other.parentElement) other.remove();
      const idx = this.parentElement.children.indexOf(this);
      other.parentElement = this.parentElement;
      this.parentElement.children.splice(idx + 1, 0, other);
    },
    before(other) {
      if (!this.parentElement) return;
      if (other.parentElement) other.remove();
      const idx = this.parentElement.children.indexOf(this);
      other.parentElement = this.parentElement;
      this.parentElement.children.splice(idx, 0, other);
    },
    closest(sel) {
      let c = this;
      while (c) {
        if (matchesSelector(c, sel)) return c;
        c = c.parentElement;
      }
      return null;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      const out = [];
      const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
      const walk = (el) => {
        for (const child of el.children) {
          if (parts.some((p) => matchesSelector(child, p))) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }
  };
  return node;
}

function matchesSelector(el, sel) {
  if (!el) return false;
  if (sel === 'article') return el.tagName === 'ARTICLE';
  if (sel === 'time') return el.tagName === 'TIME';
  if (sel === 'span') return el.tagName === 'SPAN';
  if (sel === 'svg') return el.tagName === 'SVG';
  if (sel === 'button') return el.tagName === 'BUTTON';
  if (sel === 'a') return el.tagName === 'A';
  if (sel === 'a[href]') return el.tagName === 'A' && el.hasAttribute('href');
  if (sel === 'div[dir]') return el.tagName === 'DIV' && el.hasAttribute('dir');
  if (sel === '[dir]') return el.hasAttribute('dir');
  if (sel === '[role="button"]') return el.getAttribute('role') === 'button';
  if (sel === '[role="link"]') return el.getAttribute('role') === 'link';
  if (sel === '[role="group"]') return el.getAttribute('role') === 'group';
  if (sel === '[data-xplus]') return el.hasAttribute('data-xplus');
  if (sel === '[data-xplus-views]') return el.hasAttribute('data-xplus-views');
  if (sel === 'a[href*="/status/"]') {
    return el.tagName === 'A' && String(el.getAttribute('href') || '').includes('/status/');
  }
  if (sel === 'a[href$="/analytics"]:not([data-xplus-views])') {
    return (
      el.tagName === 'A' &&
      String(el.getAttribute('href') || '').endsWith('/analytics') &&
      !el.hasAttribute('data-xplus-views')
    );
  }
  if (sel === 'a[href*="/i/grok"]') {
    return el.tagName === 'A' && String(el.getAttribute('href') || '').includes('/i/grok');
  }
  if (sel === 'button[aria-label*="grok" i]') {
    return el.tagName === 'BUTTON' && String(el.getAttribute('aria-label') || '').toLowerCase().includes('grok');
  }
  if (sel === '[data-testid*="grok" i]') {
    return String(el.getAttribute('data-testid') || '').toLowerCase().includes('grok');
  }
  const attrEq = sel.match(/^\[([a-zA-Z0-9_-]+)="([^"]+)"\]$/);
  if (attrEq) return el.getAttribute(attrEq[1]) === attrEq[2];
  return false;
}

function appendAll(parent, ...kids) {
  for (const k of kids) parent.appendChild(k);
  return parent;
}

test('extractor reverse-stack DFS prioritizes entries[0] focal tweet and skips React JSX elements', () => {
  const store = storeMod.createStore();
  const extractor = extractorMod.createExtractor(store, eventsMod.createEventBus());

  const noiseEntries = Array.from({ length: 40 }, (_, i) => ({
    entryId: `reply-${i}`,
    content: {
      __typename: 'Tweet',
      rest_id: String(2000000000000000100n + BigInt(i)),
      views: { count: String(100 + i) },
      legacy: { favorite_count: i, bookmark_count: 1, retweet_count: 0, quote_count: 0 }
    }
  }));

  const payload = {
    // React JSX noise that must be skipped cleanly via $$typeof / children / pendingProps
    reactNoise: {
      $$typeof: Symbol.for('react.element'),
      props: {
        tweet: { __typename: 'Tweet', rest_id: '9999999999999999999', views: { count: '1' } }
      }
    },
    children: [
      { __typename: 'Tweet', rest_id: '8888888888888888888', views: { count: '2' } }
    ],
    entries: [
      {
        entryId: 'tweet-focal',
        content: {
          itemContent: {
            tweet_results: {
              result: {
                __typename: 'Tweet',
                rest_id: '2133000000000000001',
                views: { count: '13400000' },
                legacy: { favorite_count: 130000, bookmark_count: 8400, retweet_count: 14000, quote_count: 1000 }
              }
            }
          }
        }
      },
      ...noiseEntries
    ]
  };

  // Tight budget proves entries[0] is visited FIRST before trailing 40 replies
  extractor.ingestPayload(payload, { maxBudget: 25 });
  const focal = store.tweets.peek('2133000000000000001');
  assert.ok(focal, 'Focal tweet at entries[0] must be extracted first');
  assert.equal(focal.views, 13400000);
  assert.equal(focal.bookmarks, 8400);
  assert.equal(store.tweets.peek('9999999999999999999'), undefined, '$$typeof React element must be skipped');
  assert.equal(store.tweets.peek('8888888888888888888'), undefined, 'children key must be skipped');
});

test('dom.getTweetMeta isolates focal tweet ID from earlier embedded Quote Tweet without tabindex', () => {
  const prevWin = globalThis.window;
  globalThis.window = { location: { pathname: '/elonmusk/status/2133000000000000001' } };
  try {
    const article = createMockNode('article', { 'data-testid': 'tweet' });

    // Embedded Quote Tweet card BEFORE focal tweet's bottom timestamp — has role="link" WITHOUT tabindex
    const quoteCard = createMockNode('div', { role: 'link' });
    const quoteTimeLink = createMockNode('a', { href: '/quotedUser/status/1111111111111111111' });
    quoteTimeLink.appendChild(createMockNode('time', { datetime: '2026-12-15T10:00:00.000Z' }, 'Dec 15'));
    quoteCard.appendChild(quoteTimeLink);

    // Focal tweet photo link (sub-route)
    const photoLink = createMockNode('a', { href: '/elonmusk/status/2133000000000000001/photo/1' });

    // Focal tweet bottom metadata row
    const metaRow = createMockNode('div');
    const focalTimeLink = createMockNode('a', { href: '/elonmusk/status/2133000000000000001' });
    focalTimeLink.appendChild(createMockNode('time', { datetime: '2026-12-16T06:59:00.000Z' }, '6:59 AM · Dec 16, 2026'));
    const dot = createMockNode('span', {}, '·');
    const viewsSpan = createMockNode('span', {}, '13.4M Views');
    appendAll(metaRow, focalTimeLink, dot, viewsSpan);

    appendAll(article, quoteCard, photoLink, metaRow);

    const meta = dom.getTweetMeta(article);
    assert.ok(meta);
    assert.equal(meta.handle, 'elonmusk');
    assert.equal(meta.tweetId, '2133000000000000001');
    assert.equal(meta.timeLink, focalTimeLink);

    const fm = dom.findFocalMetaRow(article, meta);
    assert.ok(fm);
    assert.equal(fm.row, metaRow);
    assert.equal(fm.viewsEl, viewsSpan);
    assert.equal(fm.hasNativeViews, true);
  } finally {
    globalThis.window = prevWin;
  }
});

test('dom.hasNativeCountText detects native focal bookmark count while ignoring XPlus badges', () => {
  const focalBm = createMockNode('button', { 'data-testid': 'bookmark' });
  const trans = createMockNode('span', { 'data-testid': 'app-text-transition-container' }, '8.4K');
  focalBm.appendChild(trans);
  assert.equal(dom.hasNativeCountText(focalBm), true);

  const timelineBm = createMockNode('button', { 'data-testid': 'bookmark' });
  const xplusBadge = createMockNode('span', { 'data-xplus': 'bm-count' }, '239');
  timelineBm.appendChild(xplusBadge);
  assert.equal(dom.hasNativeCountText(timelineBm), false);
});

test('declutter.findGrokTargets finds both focal-header Grok and action-bar Grok without touching Share or Caret', () => {
  const article = createMockNode('article', { 'data-testid': 'tweet' });
  const headerBar = createMockNode('div');
  const subscribeBtn = createMockNode('button', { 'aria-label': 'Subscribe' }, 'Subscribe');
  const headerGrokWrap = createMockNode('div');
  const headerGrokBtn = createMockNode('button', { 'aria-label': 'Grok actions' });
  headerGrokWrap.appendChild(headerGrokBtn);
  const caretBtn = createMockNode('button', { 'data-testid': 'caret' });
  appendAll(headerBar, subscribeBtn, headerGrokWrap, caretBtn);

  const actionBar = createMockNode('div', { role: 'group' });
  const barGrokWrap = createMockNode('div');
  const barGrokBtn = createMockNode('a', { href: '/i/grok?focus=1' });
  barGrokWrap.appendChild(barGrokBtn);
  actionBar.appendChild(barGrokWrap);

  // Embedded quote card Grok must NOT be matched
  const quoteCard = createMockNode('div', { role: 'link' });
  quoteCard.appendChild(createMockNode('button', { 'aria-label': 'Grok actions' }));

  appendAll(article, headerBar, quoteCard, actionBar);

  const targets = findGrokTargets(article, { bar: actionBar }, dom);
  assert.equal(targets.length, 2);
  assert.ok(targets.includes(barGrokWrap));
  assert.ok(targets.includes(headerGrokWrap));
  assert.equal(targets.includes(headerBar), false);
});

test('all focal detail modules mount cleanly in order without duplicating native Views or Bookmarks', () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  globalThis.window = {
    location: { pathname: '/elonmusk/status/2133000000000000001' },
    getComputedStyle: () => ({ color: 'rgb(113, 118, 123)', flexDirection: 'column', display: 'flex' })
  };
  globalThis.document = {
    createElement: (tag) => createMockNode(tag),
    createElementNS: (_ns, tag) => createMockNode(tag),
    body: createMockNode('body')
  };

  try {
    const article = createMockNode('article', { 'data-testid': 'tweet' });

    // 2-line focal User-Name
    const userRow = createMockNode('div', { 'data-testid': 'User-Name' });
    const nameLine = createMockNode('div');
    nameLine.appendChild(createMockNode('a', { href: '/elonmusk' }, 'Elon Musk'));
    const handleWrap = createMockNode('div');
    const handleLink = createMockNode('a', { href: '/elonmusk' }, '@elonmusk');
    handleWrap.appendChild(handleLink);
    appendAll(userRow, nameLine, handleWrap);

    // Bottom focal metadata row (`12-16 06:59 · 13.4M Views`)
    const metaRow = createMockNode('div');
    const timeLink = createMockNode('a', { href: '/elonmusk/status/2133000000000000001' });
    const timeEl = createMockNode('time', { datetime: '2026-12-16T06:59:00.000Z' }, '6:59 AM · Dec 16, 2026');
    timeLink.appendChild(timeEl);
    const dot = createMockNode('span', {}, '·');
    const nativeViews = createMockNode('span', {}, '13.4M Views');
    appendAll(metaRow, timeLink, dot, nativeViews);

    // Focal action bar with separate slots for reply, retweet, like, bookmark, share
    const bar = createMockNode('div', { role: 'group' });
    const mkSlot = (child) => appendAll(createMockNode('div'), child);
    const replyBtn = createMockNode('button', { 'data-testid': 'reply' });
    replyBtn.appendChild(createMockNode('svg'));
    const retweetBtn = createMockNode('button', { 'data-testid': 'retweet' });
    retweetBtn.appendChild(createMockNode('div', { dir: 'ltr' }, '15K'));
    const likeBtn = createMockNode('button', { 'data-testid': 'like' });
    likeBtn.appendChild(createMockNode('div', { dir: 'ltr' }, '130K'));
    const bookmarkBtn = createMockNode('button', { 'data-testid': 'bookmark' });
    bookmarkBtn.appendChild(createMockNode('span', { 'data-testid': 'app-text-transition-container' }, '8.4K'));
    const shareSlot = mkSlot(createMockNode('button', { 'aria-label': 'Share post' }));

    const replySlot = mkSlot(replyBtn);
    const retweetSlot = mkSlot(retweetBtn);
    const likeSlot = mkSlot(likeBtn);
    const bookmarkSlot = mkSlot(bookmarkBtn);
    appendAll(bar, replySlot, retweetSlot, likeSlot, bookmarkSlot, shareSlot);

    appendAll(article, userRow, metaRow, bar);

    const meta = dom.getTweetMeta(article);
    const slots = dom.findActionSlots(article);
    const isFocalDetail = dom.isFocalDetailTweet(article, meta, slots);
    assert.equal(isFocalDetail, true);
    const focalMeta = dom.findFocalMetaRow(article, meta, slots);

    const rec = {
      id: '2133000000000000001',
      views: 13400000,
      likes: 130000,
      replies: 7400,
      retweets: 14000,
      quotes: 1200,
      bookmarks: 50000, // 38% save ratio -> triggers high-save signal!
      createdAtMs: Date.parse('2026-12-16T06:59:00.000Z'),
      editCount: 1,
      media: [{ type: 'photo', origUrl: 'https://pbs.twimg.com/media/a.jpg?name=orig' }]
    };
    const author = {
      id: '44196397',
      screenName: 'elonmusk',
      name: 'Elon Musk',
      followers: 2000000, // 6.7x breakout!
      createdAtMs: Date.UTC(2009, 5, 2)
    };

    const nowMs = Date.now();
    const mockTrafficDB = {
      isLoadedSync: () => true,
      getRecordSync: () => ({
        samples: [
          [nowMs - 3600000, 13000000, 129000, 49500, 15000],
          [nowMs, 13400000, 130000, 50000, 15200]
        ]
      }),
      preloadIds() {}
    };

    const config = constants.sanitizeConfig({
      showViews: true,
      showBookmarks: true,
      showEngagementRate: true,
      showSignals: true,
      showQuoteSplit: true,
      showCopyMarkdown: true,
      showMediaDownload: true,
      showExactTime: true,
      replaceRelativeTime: true,
      showAuthorBadge: true,
      showFlags: true,
      enableTrafficMonitor: true
    });

    const ctx = {
      article,
      meta,
      rec,
      author,
      slots,
      baseColor: 'rgb(113, 118, 123)',
      theme: 'lights-out',
      isAd: false,
      isFocalDetail,
      focalMeta,
      config,
      store: storeMod.createStore(),
      trafficDB: mockTrafficDB,
      dom,
      i18n: i18n.createTranslator('en')
    };

    const ordered = [
      createViewsModule(),
      createBookmarksModule(),
      createHeaderMetaModule(),
      createAuthorBadgeModule(),
      createSignalsModule(),
      createCopyMarkdownModule(),
      createMediaDownloadModule(),
      createTrafficMonitorModule({ trafficDB: trafficDBMod })
    ].sort((a, b) => a.order - b.order);

    for (const m of ordered) m.render(ctx);

    // 1. No duplicate action-bar views slot; focal ER & +ΔViews mounted cleanly on metaRow
    assert.equal(article.querySelector('[data-xplus="views-slot"]'), null);
    assert.ok(metaRow.querySelector('[data-xplus="focal-er"]'));
    assert.ok(metaRow.querySelector('[data-xplus="delta-views"]'));
    assert.ok(metaRow.querySelector('[data-xplus="signals-strip"]'));
    assert.ok(metaRow.querySelector('[data-xplus="header-meta"]'));

    // Verify exact ordering inside metaRow: timeLink ... nativeViews -> delta-views -> focal-er -> signals-strip -> header-meta
    const rowTags = metaRow.children.map((c) => c.getAttribute('data-xplus') || c.tagName);
    const vIdx = rowTags.indexOf('SPAN'); // dot is index 1, nativeViews is index 2
    assert.ok(vIdx >= 1);
    assert.equal(metaRow.children[2], nativeViews);
    assert.equal(metaRow.children[3].getAttribute('data-xplus'), 'delta-views');
    assert.equal(metaRow.children[4].getAttribute('data-xplus'), 'focal-er');
    assert.equal(metaRow.children[5].getAttribute('data-xplus'), 'signals-strip');
    assert.equal(metaRow.children[6].getAttribute('data-xplus'), 'header-meta');

    // 2. Native bookmark count NOT duplicated, but tooltip + delta-bookmark attached
    assert.equal(bookmarkBtn.querySelector('[data-xplus="bm-count"]'), null);
    assert.ok(bookmarkBtn.getAttribute('title').includes('50,000'));
    assert.ok(bookmarkSlot.querySelector('[data-xplus="delta-bookmark"]'));

    // 3. Quote split & action-bar deltas mounted on focal bar
    assert.equal(retweetBtn.querySelector('[data-xplus="quote-split"]').textContent, '(1.2K)');
    assert.ok(retweetSlot.querySelector('[data-xplus="delta-repost"]'));
    assert.ok(likeSlot.querySelector('[data-xplus="delta-like"]'));

    // 4. Copy Markdown & Media Download sit at far right of bar AFTER Share (not inside bookmarkSlot)
    assert.equal(bookmarkSlot.querySelector('[data-xplus="copy-md"]'), null);
    assert.equal(bar.children[bar.children.length - 3], shareSlot);
    assert.equal(bar.children[bar.children.length - 2].getAttribute('data-xplus'), 'copy-md');
    assert.equal(bar.children[bar.children.length - 1].getAttribute('data-xplus'), 'media-dl');

    // 5. Author badge sits horizontally in @handle row
    assert.equal(handleWrap.style.flexDirection, 'row');
    assert.equal(handleLink.nextElementSibling.getAttribute('data-xplus'), 'author-badge');
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});

test('sniffer subscribes to Redux store and only re-ingests when entity references change', async () => {
  const prevDoc = globalThis.document;
  let listener = null;
  let tweetsEnt = { '1': { id_str: '1', views: { count: '10' } } };
  const usersEnt = { '10': { id_str: '10', followers_count: 500 } };

  const fakeReduxStore = {
    getState: () => ({
      entities: {
        tweets: { entities: tweetsEnt },
        users: { entities: usersEnt }
      }
    }),
    subscribe(fn) {
      listener = fn;
      return () => { listener = null; };
    }
  };

  globalThis.document = {
    getElementById(id) {
      if (id !== 'react-root') return null;
      return {
        __reactContainer$test: {
          memoizedProps: { store: fakeReduxStore }
        }
      };
    }
  };

  const payloads = [];
  const sniffer = snifferMod.createSniffer((p, src) => payloads.push({ p, src }));

  try {
    sniffer.scanReduxStore();
    assert.equal(payloads.length, 1);
    assert.equal(payloads[0].src, 'redux');
    assert.ok(typeof listener === 'function');

    // Trigger listener without changing entity refs -> should skip re-ingesting
    listener();
    await new Promise((r) => setTimeout(r, 220));
    assert.equal(payloads.length, 1);

    // Update tweets entity reference -> should ingest only changed tweets branch
    tweetsEnt = { ...tweetsEnt, '2': { id_str: '2', views: { count: '20' } } };
    listener();
    await new Promise((r) => setTimeout(r, 220));
    assert.equal(payloads.length, 2);
    assert.ok(payloads[1].p.tweets);
    assert.equal(payloads[1].p.users, undefined);
  } finally {
    sniffer.disconnect();
    globalThis.document = prevDoc;
  }
});

test('extractor & store support pre-2013 short User IDs (1-9 digits), UserWithVisibilityResults, and usersByHandle fallback', () => {
  const store = storeMod.createStore();
  const extractor = extractorMod.createExtractor(store, eventsMod.createEventBus());

  // 1. GraphQL focal tweet by @elonmusk (8-digit ID 44196397) + UserWithVisibilityResults for @jack (2-digit ID 12)
  extractor.ingestPayload({
    focal: {
      __typename: 'Tweet',
      rest_id: '2133000000000000099',
      views: { count: '13400000' },
      core: {
        user_results: {
          result: {
            __typename: 'User',
            rest_id: '44196397',
            core: { screen_name: 'elonmusk', name: 'Elon Musk', created_at: 'Tue Jun 02 20:12:29 +0000 2009' },
            relationship_counts: { followers: 230500000 }
          }
        }
      },
      legacy: {
        user_id_str: '44196397',
        favorite_count: 130000,
        bookmark_count: 8400,
        retweet_count: 14000,
        quote_count: 1000
      }
    },
    wrappedLegacyUser: {
      __typename: 'UserWithVisibilityResults',
      user: {
        __typename: 'User',
        rest_id: '12',
        legacy: {
          screen_name: 'jack',
          name: 'jack',
          followers_count: 6500000,
          created_at: 'Tue Mar 21 20:50:14 +0000 2006'
        }
      }
    },
    zeroFollowerNewUser: {
      __typename: 'User',
      rest_id: '987654321',
      legacy: {
        screen_name: 'OfficialLoganK',
        followers_count: 0
      }
    }
  });

  // 2. Redux entities.users.entities keyed by short 9-digit hintId (without nested id_str)
  extractor.ingestPayload({
    users: {
      '338366292': {
        screen_name: 'OfficialLoganK',
        followers_count: 185000,
        created_at: 'Tue Jul 19 14:00:00 +0000 2011'
      }
    }
  }, { source: 'redux' });

  const tweet = store.tweets.peek('2133000000000000099');
  assert.equal(tweet.authorId, '44196397');

  const elon = store.getAuthorForTweet(tweet, 'elonmusk');
  assert.ok(elon);
  assert.equal(elon.id, '44196397');
  assert.equal(elon.followers, 230500000);

  const jack = store.users.peek('12');
  assert.ok(jack);
  assert.equal(jack.followers, 6500000);

  const zeroUser = store.users.peek('987654321');
  assert.equal(zeroUser.followers, 0, 'Zero followers count must be preserved');

  const logan = store.users.peek('338366292');
  assert.ok(logan, '9-digit Redux hintId user must be extracted');
  assert.equal(logan.followers, 185000);

  // 3. Case-insensitive usersByHandle fallback works even when tweet lacks authorId
  const fallbackElon = store.getAuthorForTweet({ id: '2133000000000000100' }, 'ElonMusk');
  assert.ok(fallbackElon);
  assert.equal(fallbackElon.id, '44196397');
  assert.equal(fallbackElon.followers, 230500000);
});

test('authorBadge anchors cleanly beside plain-span @handle on focal User-Name without falling back to bottom timeLink', () => {
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: (tag) => createMockNode(tag)
  };
  try {
    const article = createMockNode('article', { 'data-testid': 'tweet' });
    const userRow = createMockNode('div', { 'data-testid': 'User-Name' });
    const nameLine = createMockNode('div');
    nameLine.appendChild(createMockNode('span', {}, 'Elon Musk'));
    const handleLine = createMockNode('div');
    const handleSpan = createMockNode('span', {}, '@elonmusk');
    handleLine.appendChild(handleSpan);
    appendAll(userRow, nameLine, handleLine);

    const bottomTimeLink = createMockNode('a', { href: '/elonmusk/status/2133000000000000001' });
    bottomTimeLink.appendChild(createMockNode('time', {}, '6:59 AM'));
    appendAll(article, userRow, bottomTimeLink);

    const mod = createAuthorBadgeModule();
    mod.render({
      article,
      meta: { handle: 'elonmusk', tweetId: '2133000000000000001', timeLink: bottomTimeLink },
      author: { followers: 230500000, createdAtMs: Date.UTC(2009, 5, 2), statusesCount: 50000 },
      slots: { userNameRow: userRow },
      baseColor: 'rgb(113, 118, 123)',
      theme: 'lights-out',
      isFocalDetail: true,
      config: constants.sanitizeConfig({ showAuthorBadge: true }),
      dom,
      i18n: i18n.createTranslator('en')
    });

    const badge = handleLine.querySelector('[data-xplus="author-badge"]');
    assert.ok(badge, 'Author badge must mount inside focal @handle line');
    assert.equal(handleSpan.nextElementSibling, badge);
    assert.equal(bottomTimeLink.nextElementSibling, null, 'Must never fall back to bottom focal timeLink');
  } finally {
    globalThis.document = prevDoc;
  }
});
