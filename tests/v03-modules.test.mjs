import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const constants = require('../src/shared/constants.js');
const i18n = require('../src/shared/i18n.js');
const events = require('../src/content/core/events.js');
const loggerMod = require('../src/content/core/logger.js');
const storeMod = require('../src/content/core/store.js');
const extractor = require('../src/content/core/extractor.js');
const sniffer = require('../src/content/core/sniffer.js');
const dom = require('../src/content/core/dom.js');
const { createKernel } = require('../src/content/core/kernel.js');
const { computeAuthorBadge } = require('../src/content/modules/author-badge.js');
const { resolveMediaItems, guessExtension } = require('../src/content/modules/media-download.js');

test('computeAuthorBadge flags accounts <= 180 days old and summarizes veteran authors', () => {
  const now = Date.UTC(2026, 11, 17);
  const newAcc = computeAuthorBadge(
    { followers: 120, statusesCount: 15, createdAtMs: now - 45 * 86400000 },
    now
  );
  assert.equal(newAcc.isNewAccount, true);
  assert.equal(newAcc.ageDays, 45);
  assert.equal(newAcc.shortYear, '26');
  assert.equal(newAcc.followers, 120);

  const vetAcc = computeAuthorBadge(
    { followers: 471, statusesCount: 628, createdAtMs: Date.UTC(2013, 5, 11) },
    now
  );
  assert.equal(vetAcc.isNewAccount, false);
  assert.equal(vetAcc.createdYear, 2013);
  assert.equal(vetAcc.statusesCount, 628);

  assert.equal(computeAuthorBadge(undefined).followers, null);
});

test('resolveMediaItems builds clean filenames and detects extensions from path or format param', () => {
  assert.equal(guessExtension('https://pbs.twimg.com/media/abc?format=png&name=orig', 'jpg'), 'png');
  assert.equal(guessExtension('https://video.twimg.com/ext_tw_video/1/pu/vid/hd.mp4?tag=12', 'mp4'), 'mp4');

  const single = resolveMediaItems(
    {
      id: '2133148342142312698',
      media: [{ type: 'photo', origUrl: 'https://pbs.twimg.com/media/abc.jpg?name=orig' }]
    },
    { handle: 'DPIT_HQ', tweetId: '2133148342142312698' }
  );
  assert.equal(single.length, 1);
  assert.equal(single[0].filename, 'DPIT_HQ_2133148342142312698.jpg');
  assert.equal(single[0].kind, 'photo');

  const multi = resolveMediaItems(
    {
      id: '999',
      media: [
        { type: 'photo', origUrl: 'https://pbs.twimg.com/media/1.png?name=orig' },
        { type: 'video', bestMp4: 'https://video.twimg.com/v.mp4' }
      ]
    },
    { handle: 'tester', tweetId: '999' }
  );
  assert.deepEqual(
    multi.map((m) => m.filename),
    ['tester_999_1.png', 'tester_999_2.mp4']
  );
});

test('dom.isAdArticle detects Ad badges while ignoring organic video tweets and body "Ad" text', () => {
  function makeNode(tag, attrs = {}, text = '', children = []) {
    const el = {
      tagName: tag.toUpperCase(),
      attrs,
      textContent: text,
      children: [],
      parentElement: null,
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
      hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
      closest(sel) {
        let cur = this;
        while (cur) {
          if (sel === 'article' && cur.tagName === 'ARTICLE') return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const res = [];
        const walk = (n) => {
          for (const c of n.children) {
            if (sel === 'span' && c.tagName === 'SPAN') res.push(c);
            if (sel === 'time' && c.tagName === 'TIME') res.push(c);
            if (sel === 'a[href*="/status/"]' && c.tagName === 'A' && String(c.attrs.href || '').includes('/status/')) res.push(c);
            walk(c);
          }
        };
        walk(this);
        return res;
      }
    };
    for (const c of children) {
      c.parentElement = el;
      el.children.push(c);
    }
    return el;
  }

  const adCard = makeNode('article', { 'data-testid': 'tweet' }, '', [
    makeNode('div', {}, '', [makeNode('span', {}, 'Ad')])
  ]);
  assert.equal(dom.isAdArticle(adCard), true);

  const zhAdCard = makeNode('article', { 'data-testid': 'tweet' }, '', [
    makeNode('div', {}, '', [makeNode('span', {}, '广告')])
  ]);
  assert.equal(dom.isAdArticle(zhAdCard), true);

  // Organic video post containing placementTracking + header <time> must NOT be flagged as Ad
  const organicVideoCard = makeNode('article', { 'data-testid': 'tweet' }, '', [
    makeNode('div', { 'data-testid': 'User-Name' }, '', [
      makeNode('a', { href: '/DPIT_HQ/status/2133148342142312698' }, '', [
        makeNode('time', { datetime: '2026-12-16T10:00:00.000Z' }, 'Dec 16')
      ])
    ]),
    makeNode('div', { 'data-testid': 'placementTracking' }, '', [
      makeNode('div', { 'data-testid': 'videoPlayer' }, '', [makeNode('span', {}, 'Ad')])
    ])
  ]);
  assert.equal(dom.isAdArticle(organicVideoCard), false);

  // Normal post mentioning "Ad" inside tweetText must NOT be flagged as Ad
  const normalCard = makeNode('article', { 'data-testid': 'tweet' }, '', [
    makeNode('div', { 'data-testid': 'tweetText' }, '', [makeNode('span', {}, 'Ad')])
  ]);
  assert.equal(dom.isAdArticle(normalCard), false);
});

test('kernel.exportDataset exports BOM-prefixed RFC-4180 CSV with formula defense and clean JSON', () => {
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

  kernel.publicApi.store.users.upsert('1001', {
    screenName: 'DPIT_HQ',
    name: '=DP "IT"',
    followers: 500,
    createdAtMs: Date.UTC(2013, 5, 11)
  });

  kernel.publicApi.store.tweets.upsert('2133148342142312698', {
    authorId: '1001',
    createdAtMs: Date.UTC(2026, 11, 16, 10, 0, 0),
    views: 5000,
    likes: 50,
    replies: 5,
    retweets: 10,
    quotes: 5,
    bookmarks: 20,
    noteFullText: '=HYPERLINK("bad"), line1\nline2',
    media: [{ origUrl: 'https://pbs.twimg.com/media/a.jpg?name=orig' }]
  });

  const csvPkg = kernel.publicApi.exportDataset('csv');
  assert.equal(csvPkg.count, 1);
  assert.match(csvPkg.filename, /^xplus-tweets-\d{8}-\d{6}-\d{3}\.csv$/);
  assert.ok(csvPkg.content.startsWith('\uFEFFtweetId,author,'));
  // Formula-neutralized and properly quoted
  assert.ok(csvPkg.content.includes('"\'=DP ""IT"""'));
  assert.ok(csvPkg.content.includes('"\'=HYPERLINK(""bad""), line1\nline2"'));
  assert.ok(csvPkg.content.includes('https://x.com/DPIT_HQ/status/2133148342142312698'));

  const jsonPkg = kernel.publicApi.exportDataset('json');
  assert.equal(jsonPkg.count, 1);
  assert.match(jsonPkg.filename, /^xplus-tweets-\d{8}-\d{6}-\d{3}\.json$/);
  const parsed = JSON.parse(jsonPkg.content);
  assert.equal(parsed.version, constants.VERSION);
  assert.equal(parsed.tweets[0].breakoutMult, 10);
  assert.equal(parsed.tweets[0].saveRatioPct, 40);
  assert.equal(parsed.tweets[0].erPct, 1.8);
});
