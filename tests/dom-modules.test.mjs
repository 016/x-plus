import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const dom = require('../src/content/core/dom.js');
const { isTargetApiUrl } = require('../src/content/core/sniffer.js');
const constants = require('../src/shared/constants.js');
const i18n = require('../src/shared/i18n.js');
const events = require('../src/content/core/events.js');
const loggerMod = require('../src/content/core/logger.js');
const storeMod = require('../src/content/core/store.js');
const extractor = require('../src/content/core/extractor.js');
const sniffer = require('../src/content/core/sniffer.js');
const { createKernel } = require('../src/content/core/kernel.js');

/**
 * Minimal DOM tree mock for verifying embedded-card / quote / tweetText isolation in pure Node.
 */
function makeEl(tag, attrs = {}, children = []) {
  const el = {
    tagName: tag.toUpperCase(),
    attrs: { ...attrs },
    children: [],
    parentElement: null,
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
    },
    hasAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs, name);
    },
    closest(selector) {
      let cur = this;
      while (cur) {
        if (selector === 'article' && cur.tagName === 'ARTICLE') return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      const results = [];
      const walk = (node) => {
        for (const child of node.children) {
          if (matches(child, selector)) results.push(child);
          walk(child);
        }
      };
      walk(this);
      return results;
    }
  };
  for (const child of children) {
    child.parentElement = el;
    el.children.push(child);
  }
  return el;
}

function matches(el, selector) {
  if (selector === 'time') return el.tagName === 'TIME';
  if (selector === 'a[href*="/status/"]') {
    return el.tagName === 'A' && typeof el.attrs.href === 'string' && el.attrs.href.includes('/status/');
  }
  return false;
}

test('formatCount and calculateEngagement handle normal and edge numbers', () => {
  assert.equal(dom.formatCount(0), '0');
  assert.equal(dom.formatCount(999), '999');
  assert.equal(dom.formatCount(1200), '1.2K');
  assert.equal(dom.formatCount(1500000), '1.5M');
  assert.equal(dom.formatCount(-5), '');
  assert.equal(dom.formatFullCount(12345), '12,345');

  const eng = dom.calculateEngagement({
    views: 1000,
    likes: 20,
    replies: 5,
    retweets: 3,
    quotes: 2,
    bookmarks: 10
  });
  assert.equal(eng.total, 40);
  assert.equal(eng.rate, 4);

  assert.equal(dom.calculateEngagement({ views: 0, likes: 5 }).rate, null);
});

test('getTweetMeta ignores quoted card links and body tweetText links', () => {
  // Tweet with a body link to another tweet, a quoted tweet card, and the canonical header timestamp
  const article = makeEl('article', { 'data-testid': 'tweet' }, [
    makeEl('div', { 'data-testid': 'tweetText' }, [
      makeEl('a', { href: '/someone/status/1111111111111111111' })
    ]),
    makeEl('div', { role: 'link', tabindex: '0' }, [
      makeEl('a', { href: '/quotedUser/status/2222222222222222222' }, [makeEl('time')])
    ]),
    makeEl('div', { 'data-testid': 'User-Name' }, [
      makeEl('a', { href: '/DPIT_HQ/status/2133437282753409361' }, [makeEl('time')])
    ])
  ]);

  const meta = dom.getTweetMeta(article);
  assert.equal(meta.handle, 'DPIT_HQ');
  assert.equal(meta.tweetId, '2133437282753409361');
  assert.ok(meta.timeLink);
});

test('getTweetMeta returns null for Ad card that only contains an embedded quote link', () => {
  const adArticle = makeEl('article', { 'data-testid': 'tweet' }, [
    makeEl('div', { 'data-testid': 'tweetText' }, [
      makeEl('a', { href: '/brand/status/3333333333333333333' })
    ]),
    makeEl('div', { role: 'link', tabindex: '0' }, [
      makeEl('a', { href: '/quoted/status/4444444444444444444' }, [makeEl('time')])
    ])
  ]);

  assert.equal(dom.getTweetMeta(adArticle), null);
});

test('isTargetApiUrl matches X API endpoints and ignores static assets', () => {
  assert.equal(isTargetApiUrl('https://x.com/i/api/graphql/abc123/HomeTimeline'), true);
  assert.equal(isTargetApiUrl('/i/api/2/notifications/all.json'), true);
  assert.equal(isTargetApiUrl('https://abs.twimg.com/responsive-web/client-web/main.js'), false);
  assert.equal(isTargetApiUrl('https://pbs.twimg.com/media/xyz.jpg'), false);
});

test('kernel registers, lists, and unregisters pluggable modules cleanly', () => {
  const kernel = createKernel({
    constants,
    i18n,
    events,
    logger: loggerMod,
    store: storeMod,
    extractor,
    sniffer,
    dom
  });

  assert.equal(kernel.registerModule({ id: 'mod-b', order: 20, render() {} }), true);
  assert.equal(kernel.registerModule({ id: 'mod-a', order: 10, render() {} }), true);
  assert.equal(kernel.registerModule({ id: 'bad' }), false);

  assert.deepEqual(kernel.publicApi.getModules(), ['mod-b', 'mod-a']);
  assert.equal(kernel.publicApi.getStatus().version, constants.VERSION);

  assert.equal(kernel.unregisterModule('mod-b'), true);
  assert.deepEqual(kernel.publicApi.getModules(), ['mod-a']);
});

test('ring-buffer logger enforces capacity and formats readable lines', () => {
  const log = loggerMod.createLogger({ limit: 10, verbose: false });
  for (let i = 1; i <= 15; i++) {
    log.info('test', `msg-${i}`, { i });
  }
  assert.equal(log.size, 10);
  const entries = log.getEntries();
  assert.equal(entries[0].msg, 'msg-6');
  assert.equal(entries[9].msg, 'msg-15');

  const text = log.formatText(2);
  assert.ok(text.includes('[INFO] [test] msg-14'));
  assert.ok(text.includes('[INFO] [test] msg-15'));
  assert.ok(!text.includes('msg-13'));
});

test('kernel exportReport produces clean Markdown and JSON diagnostic reports', () => {
  const kernel = createKernel({
    constants,
    i18n,
    events,
    logger: loggerMod,
    store: storeMod,
    extractor,
    sniffer,
    dom
  });

  kernel.initEarly();
  kernel.registerModule({ id: 'views', order: 10, render() {} });

  const md = kernel.publicApi.exportReport('markdown');
  assert.ok(md.includes(`# XPlus Diagnostic Report (v${constants.VERSION})`));
  assert.ok(md.includes('## Field Coverage'));
  assert.ok(md.includes('## Recent Logs'));
  assert.ok(md.includes(`Init early v${constants.VERSION}`));

  const parsed = JSON.parse(kernel.publicApi.exportReport('json'));
  assert.equal(parsed.version, constants.VERSION);
  assert.deepEqual(parsed.status.modules, ['views']);
  assert.ok(Array.isArray(parsed.recentLogs));
  assert.ok(parsed.recentLogs.length >= 1);
});
