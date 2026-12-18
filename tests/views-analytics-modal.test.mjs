import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const constants = require('../src/shared/constants.js');
const i18n = require('../src/shared/i18n.js');
const eventsMod = require('../src/content/core/events.js');
const loggerMod = require('../src/content/core/logger.js');
const storeMod = require('../src/content/core/store.js');
const extractorMod = require('../src/content/core/extractor.js');
const snifferMod = require('../src/content/core/sniffer.js');
const dom = require('../src/content/core/dom.js');
const { createKernel } = require('../src/content/core/kernel.js');
const { createViewsModule } = require('../src/content/modules/views.js');

/**
 * Lightweight mock DOM element supporting event listeners, querySelector, and React Fiber props.
 */
function createMockEl(tag, attrs = {}, text = '') {
  const listeners = new Map();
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
    getAttribute(k) {
      return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
    },
    setAttribute(k, v) {
      this.attrs[k] = String(v);
    },
    removeAttribute(k) {
      delete this.attrs[k];
    },
    hasAttribute(k) {
      return Object.prototype.hasOwnProperty.call(this.attrs, k);
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      const fns = listeners.get(evt.type) || [];
      for (const fn of fns) fn(evt);
      return !evt.defaultPrevented;
    },
    getBoundingClientRect() {
      return { width: 18.75, height: 18.75, left: 100, top: 100, bottom: 120 };
    },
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
        if (matchesSel(c, sel)) return c;
        c = c.parentElement;
      }
      return null;
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      const out = [];
      const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
      const walk = (el) => {
        for (const child of el.children) {
          if (parts.some((p) => matchesSel(child, p))) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }
  };
  return node;
}

function matchesSel(el, sel) {
  if (!el) return false;
  if (sel === 'article') return el.tagName === 'ARTICLE';
  if (sel === 'time') return el.tagName === 'TIME';
  if (sel === 'svg') return el.tagName === 'SVG';
  if (sel === '[data-xplus]') return el.hasAttribute('data-xplus');
  if (sel === '[data-xplus-views]') return el.hasAttribute('data-xplus-views');
  if (sel === '[data-xplus-views-text]') return el.hasAttribute('data-xplus-views-text');
  if (sel === 'a[href*="/status/"]') {
    return el.tagName === 'A' && String(el.getAttribute('href') || '').includes('/status/');
  }
  if (sel === 'a[href*="/status/"]:not([data-xplus-views])') {
    return (
      el.tagName === 'A' &&
      String(el.getAttribute('href') || '').includes('/status/') &&
      !el.hasAttribute('data-xplus-views')
    );
  }
  if (sel === 'a[href$="/analytics"]:not([data-xplus-views])') {
    return (
      el.tagName === 'A' &&
      String(el.getAttribute('href') || '').endsWith('/analytics') &&
      !el.hasAttribute('data-xplus-views')
    );
  }
  const attrEq = sel.match(/^\[([a-zA-Z0-9_-]+)="([^"]+)"\]$/);
  if (attrEq) return el.getAttribute(attrEq[1]) === attrEq[2];
  return false;
}

function makeClickEvent(overrides = {}) {
  const evt = {
    type: 'click',
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {
      this.propagationStopped = true;
    },
    ...overrides
  };
  return evt;
}

function makeTimelineArticle(handle, tweetId) {
  const article = createMockEl('article', { 'data-testid': 'tweet' });
  const userRow = createMockEl('div', { 'data-testid': 'User-Name' });
  const timeLink = createMockEl('a', { href: `/${handle}/status/${tweetId}` });
  timeLink.appendChild(createMockEl('time', { datetime: '2026-12-18T08:00:00.000Z' }, '2h'));
  userRow.appendChild(timeLink);

  const bar = createMockEl('div', { role: 'group' });
  const replySlot = createMockEl('div');
  const replyBtn = createMockEl('button', { 'data-testid': 'reply' });
  replyBtn.appendChild(createMockEl('svg'));
  replySlot.appendChild(replyBtn);

  const retweetSlot = createMockEl('div');
  const retweetBtn = createMockEl('button', { 'data-testid': 'retweet' });
  retweetSlot.appendChild(retweetBtn);

  const likeSlot = createMockEl('div');
  const likeBtn = createMockEl('button', { 'data-testid': 'like' });
  likeSlot.appendChild(likeBtn);

  bar.appendChild(replySlot);
  bar.appendChild(retweetSlot);
  bar.appendChild(likeSlot);

  article.appendChild(userRow);
  article.appendChild(bar);

  return {
    article,
    timeLink,
    slots: { bar, replySlot, retweetSlot, likeSlot, replyBtn, retweetBtn, likeBtn, userNameRow: userRow }
  };
}

test('sniffer.isRouterHistory accepts React Router v4/v5/v6 shapes and rejects window.history & non-routers', () => {
  const prevWin = globalThis.window;
  const fakeWinHistory = { pushState() {}, replaceState() {}, push() {}, replace() {}, goBack() {} };
  globalThis.window = { history: fakeWinHistory };

  try {
    // React Router v4/v5 history
    assert.equal(
      snifferMod.isRouterHistory({
        push() {},
        replace() {},
        goBack() {},
        listen() {},
        location: { pathname: '/home', search: '', hash: '' }
      }),
      true
    );

    // React Router v6 navigator
    assert.equal(
      snifferMod.isRouterHistory({
        push() {},
        replace() {},
        go() {},
        createHref() {}
      }),
      true
    );

    // Reject native window.history, arrays, plain objects, primitives
    assert.equal(snifferMod.isRouterHistory(fakeWinHistory), false);
    assert.equal(snifferMod.isRouterHistory([]), false);
    assert.equal(snifferMod.isRouterHistory({ push() {} }), false);
    assert.equal(snifferMod.isRouterHistory(null), false);
    assert.equal(snifferMod.isRouterHistory('router'), false);
  } finally {
    globalThis.window = prevWin;
  }
});

test('sniffer.findReactRouterHistory locates router via Fiber return walk (v5 Context, v6 Navigator) and #react-root BFS', () => {
  const prevDoc = globalThis.document;
  try {
    // 1. Walk UP from native <a href="/status/..."> inside article through RouterContext.Provider
    const v5History = {
      push() {},
      replace() {},
      goBack() {},
      location: { pathname: '/DPIT_HQ', search: '', hash: '' }
    };
    const { article, timeLink } = makeTimelineArticle('DPIT_HQ', '2133852396715708843');
    timeLink.__reactFiber$abc = {
      return: {
        memoizedProps: { value: { history: v5History, location: v5History.location } },
        return: null
      }
    };
    assert.equal(snifferMod.findReactRouterHistory(article), v5History);

    // 2. Walk UP from article itself through React Router v6 NavigationContext.Provider
    const v6Navigator = { push() {}, replace() {}, go() {}, createHref() {} };
    const plainArticle = createMockEl('article', { 'data-testid': 'tweet' });
    plainArticle.__reactFiber$xyz = {
      return: {
        memoizedProps: { value: { navigator: v6Navigator } },
        return: null
      }
    };
    assert.equal(snifferMod.findReactRouterHistory(plainArticle), v6Navigator);

    // 3. Fallback BFS down from #react-root when anchorEl has no fiber
    const rootHistory = {
      push() {},
      replace() {},
      listen() {},
      location: { pathname: '/home', search: '', hash: '' }
    };
    globalThis.document = {
      getElementById(id) {
        if (id !== 'react-root') return null;
        return {
          __reactContainer$root: {
            _internalRoot: {
              current: {
                child: {
                  sibling: {
                    memoizedProps: { history: rootHistory }
                  }
                }
              }
            }
          }
        };
      }
    };
    assert.equal(snifferMod.findReactRouterHistory(createMockEl('div')), rootHistory);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('sniffer.navigateSpa calls React Router history.push with previousPath, caches router, and handles noop & stale cache', () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;

  const pushed = [];
  const winLoc = { origin: 'https://x.com', pathname: '/DPIT_HQ', search: '', hash: '' };
  const routerHistory = {
    location: { pathname: '/DPIT_HQ', search: '', hash: '' },
    push(path, state) {
      pushed.push({ path, state });
      this.location = { pathname: path, search: '', hash: '', state };
      winLoc.pathname = path;
    },
    replace() {},
    goBack() {},
    listen() {}
  };

  globalThis.window = { location: winLoc };
  globalThis.document = { getElementById: () => null };

  const { article, timeLink } = makeTimelineArticle('DPIT_HQ', '2133852396715708843');
  timeLink.__reactFiber$live = {
    return: {
      memoizedProps: { history: routerHistory },
      return: null
    }
  };

  const sniffer = snifferMod.createSniffer(() => {});

  try {
    const res1 = sniffer.navigateSpa('/DPIT_HQ/status/2133852396715708843/analytics', { anchorEl: article });
    assert.deepEqual(res1, { ok: true, method: 'react-router' });
    assert.equal(pushed.length, 1);
    assert.equal(pushed[0].path, '/DPIT_HQ/status/2133852396715708843/analytics');
    assert.deepEqual(pushed[0].state, { previousPath: '/DPIT_HQ' });

    // Clicking the same already-open analytics path is a clean noop (no duplicate push)
    const resNoop = sniffer.navigateSpa('/DPIT_HQ/status/2133852396715708843/analytics', { anchorEl: article });
    assert.deepEqual(resNoop, { ok: true, method: 'noop' });
    assert.equal(pushed.length, 1);

    // Cached router works even without re-passing anchorEl
    winLoc.pathname = '/home';
    routerHistory.location = { pathname: '/home', search: '', hash: '' };
    const res2 = sniffer.navigateSpa('/other/status/1234567890123456789/analytics');
    assert.deepEqual(res2, { ok: true, method: 'react-router' });
    assert.equal(pushed.length, 2);
    assert.deepEqual(pushed[1].state, { previousPath: '/home' });

    // disconnect() clears cached router; stale/broken cached router is bypassed gracefully
    sniffer.disconnect();
    winLoc.pathname = '/DPIT_HQ';
    const brokenRouter = {
      location: { pathname: '/DPIT_HQ', search: '', hash: '' },
      push() {
        throw new Error('detached');
      },
      replace() {},
      goBack() {}
    };
    const brokenArticle = createMockEl('article', { 'data-testid': 'tweet' });
    brokenArticle.__reactFiber$bad = {
      memoizedProps: { history: brokenRouter },
      return: null
    };
    const resBroken = sniffer.navigateSpa('/DPIT_HQ/status/2133852396715708843/analytics', {
      anchorEl: brokenArticle
    });
    assert.deepEqual(resBroken, { ok: false, method: 'none' });
  } finally {
    sniffer.disconnect();
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});

test('sniffer.navigateSpa falls back to pushState + popstate when React Router fiber is absent', () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;

  const pushCalls = [];
  const dispatched = [];
  const winLoc = { origin: 'https://x.com', pathname: '/DPIT_HQ', search: '', hash: '' };

  globalThis.window = {
    location: winLoc,
    history: {
      pushState(state, title, url) {
        pushCalls.push({ state, title, url });
        winLoc.pathname = url;
      }
    },
    dispatchEvent(ev) {
      dispatched.push(ev);
      return true;
    }
  };
  globalThis.document = { getElementById: () => null };

  const sniffer = snifferMod.createSniffer(() => {});
  try {
    const res = sniffer.navigateSpa('/DPIT_HQ/status/2133852396715708843/analytics', {
      anchorEl: createMockEl('article')
    });
    assert.deepEqual(res, { ok: true, method: 'popstate-fallback' });
    assert.equal(pushCalls.length, 1);
    assert.equal(pushCalls[0].url, '/DPIT_HQ/status/2133852396715708843/analytics');
    assert.deepEqual(pushCalls[0].state.state, { previousPath: '/DPIT_HQ' });
    assert.equal(dispatched.length, 1);
    assert.equal(dispatched[0].type, 'popstate');
  } finally {
    sniffer.disconnect();
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});

test('views module intercepts plain left-clicks for SPA modal, preserves modifier clicks, handles recycled DOM, and degrades safely', () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;

  globalThis.window = {
    location: { origin: 'https://x.com', pathname: '/DPIT_HQ', search: '', hash: '' },
    getComputedStyle: () => ({ flexGrow: '1', color: 'rgb(113, 118, 123)' })
  };
  globalThis.document = {
    createElement: (tag) => createMockEl(tag),
    createElementNS: (_ns, tag) => createMockEl(tag),
    body: createMockEl('body')
  };

  try {
    const viewsMod = createViewsModule();
    const { article, slots } = makeTimelineArticle('DPIT_HQ', '2133852396715708843');
    const navCalls = [];
    let navResult = { ok: true, method: 'react-router' };
    const navigateSpa = (href, opts) => {
      navCalls.push({ href, opts });
      if (navResult instanceof Error) throw navResult;
      return navResult;
    };

    const config = constants.sanitizeConfig({ showViews: true });
    const translator = i18n.createTranslator('en');

    viewsMod.render({
      article,
      meta: { handle: 'DPIT_HQ', tweetId: '2133852396715708843' },
      rec: { id: '2133852396715708843', views: 5432, likes: 100 },
      slots,
      baseColor: 'rgb(113, 118, 123)',
      isFocalDetail: false,
      config,
      dom,
      i18n: translator,
      navigateSpa
    });

    const link = article.querySelector('[data-xplus-views]');
    assert.ok(link);
    assert.equal(link.getAttribute('href'), '/DPIT_HQ/status/2133852396715708843/analytics');

    // 1. Plain primary left-click: stops propagation, calls navigateSpa with article anchor, prevents default reload
    const leftClick = makeClickEvent({ button: 0 });
    link.dispatchEvent(leftClick);
    assert.equal(leftClick.propagationStopped, true);
    assert.equal(leftClick.defaultPrevented, true);
    assert.equal(navCalls.length, 1);
    assert.equal(navCalls[0].href, '/DPIT_HQ/status/2133852396715708843/analytics');
    assert.equal(navCalls[0].opts.anchorEl, article);

    // 2. Modifier clicks (Cmd/Ctrl/Shift/Alt) & middle-click preserve native new-tab behavior
    for (const mod of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      const ev = makeClickEvent(mod);
      link.dispatchEvent(ev);
      assert.equal(ev.propagationStopped, true);
      assert.equal(ev.defaultPrevented, false);
    }
    assert.equal(navCalls.length, 1);

    // 3. Virtual-scroll DOM recycling: re-render same slot for a different tweet; click uses NEW href
    viewsMod.render({
      article,
      meta: { handle: 'elonmusk', tweetId: '2133999999999999999' },
      rec: { id: '2133999999999999999', views: 987654, likes: 12000 },
      slots,
      baseColor: 'rgb(113, 118, 123)',
      isFocalDetail: false,
      config,
      dom,
      i18n: translator,
      navigateSpa
    });
    assert.equal(link.getAttribute('href'), '/elonmusk/status/2133999999999999999/analytics');
    const recycledClick = makeClickEvent({ button: 0 });
    link.dispatchEvent(recycledClick);
    assert.equal(recycledClick.defaultPrevented, true);
    assert.equal(navCalls.length, 2);
    assert.equal(navCalls[1].href, '/elonmusk/status/2133999999999999999/analytics');

    // 4. Graceful degradation: if navigateSpa returns ok:false or throws, do NOT preventDefault
    navResult = { ok: false, method: 'none' };
    const fallbackClick = makeClickEvent({ button: 0 });
    link.dispatchEvent(fallbackClick);
    assert.equal(fallbackClick.propagationStopped, true);
    assert.equal(fallbackClick.defaultPrevented, false);

    navResult = new Error('router crash');
    const crashClick = makeClickEvent({ button: 0 });
    link.dispatchEvent(crashClick);
    assert.equal(crashClick.propagationStopped, true);
    assert.equal(crashClick.defaultPrevented, false);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});

test('kernel injects navigateSpa into module ctx and records SPA navigation in diagnostic logs', () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;

  const winLoc = { origin: 'https://x.com', pathname: '/DPIT_HQ', search: '', hash: '' };
  const routerHistory = {
    location: { pathname: '/DPIT_HQ', search: '', hash: '' },
    push(path, state) {
      this.location = { pathname: path, search: '', hash: '', state };
      winLoc.pathname = path;
    },
    replace() {},
    goBack() {}
  };

  const { article, timeLink } = makeTimelineArticle('DPIT_HQ', '2133852396715708843');
  timeLink.__reactFiber$k = {
    return: {
      memoizedProps: { value: { history: routerHistory } },
      return: null
    }
  };

  globalThis.window = {
    location: winLoc,
    getComputedStyle: () => ({ flexGrow: '1', color: 'rgb(113, 118, 123)', backgroundColor: 'rgb(0, 0, 0)' }),
    addEventListener() {}
  };
  globalThis.document = {
    documentElement: createMockEl('html'),
    body: createMockEl('body'),
    createElement: (tag) => createMockEl(tag),
    createElementNS: (_ns, tag) => createMockEl(tag),
    getElementById: () => null,
    querySelectorAll(sel) {
      if (sel === 'article[data-testid="tweet"]') return [article];
      return [];
    }
  };

  try {
    const kernel = createKernel({
      constants,
      i18n,
      events: eventsMod,
      logger: loggerMod,
      store: storeMod,
      extractor: extractorMod,
      sniffer: snifferMod,
      dom
    });

    kernel.publicApi.store.tweets.upsert('2133852396715708843', {
      views: 4200,
      likes: 88,
      bookmarks: 12
    });
    kernel.registerModule(createViewsModule());
    kernel.renderTimeline();

    const link = article.querySelector('[data-xplus-views]');
    assert.ok(link);

    const ev = makeClickEvent({ button: 0 });
    link.dispatchEvent(ev);

    assert.equal(ev.defaultPrevented, true);
    assert.equal(winLoc.pathname, '/DPIT_HQ/status/2133852396715708843/analytics');
    assert.deepEqual(routerHistory.location.state, { previousPath: '/DPIT_HQ' });

    const routeLog = kernel.publicApi.logs
      .get(20)
      .find((entry) => entry.tag === 'route' && entry.msg === 'SPA navigate');
    assert.ok(routeLog);
    assert.equal(routeLog.data.ok, true);
    assert.equal(routeLog.data.method, 'react-router');
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});
