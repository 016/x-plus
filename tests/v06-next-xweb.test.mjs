import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const constants = require('../src/shared/constants.js');
const i18n = require('../src/shared/i18n.js');
const eventsMod = require('../src/content/core/events.js');
const loggerMod = require('../src/content/core/logger.js');
const storeMod = require('../src/content/core/store.js');
const trafficDBMod = require('../src/content/core/traffic-db.js');
const extractorMod = require('../src/content/core/extractor.js');
const snifferMod = require('../src/content/core/sniffer.js');
const dom = require('../src/content/core/dom.js');
const adaptersMod = require('../src/content/core/adapters.js');
const { createKernel } = require('../src/content/core/kernel.js');
const { createViewsModule } = require('../src/content/modules/views.js');
const { createBookmarksModule } = require('../src/content/modules/bookmarks.js');
const { createSignalsModule } = require('../src/content/modules/signals.js');
const { createHeaderMetaModule } = require('../src/content/modules/header-meta.js');
const { createAuthorBadgeModule } = require('../src/content/modules/author-badge.js');
const { createCopyMarkdownModule, formatTweetMarkdown } = require('../src/content/modules/copy-markdown.js');
const { createMediaDownloadModule, resolveMediaItems } = require('../src/content/modules/media-download.js');
const { createDeclutterModule } = require('../src/content/modules/declutter.js');
const { createTrafficMonitorModule } = require('../src/content/modules/traffic-monitor.js');

/**
 * Rich mock DOM node supporting tag, className, attributes, listeners, closest, and querySelectorAll.
 */
function createMockEl(tag, attrs = {}, text = '') {
  const listeners = new Map();
  const initialClass = attrs.class || '';
  const cleanAttrs = { ...attrs };
  delete cleanAttrs.class;

  const node = {
    tagName: tag.toUpperCase(),
    attrs: cleanAttrs,
    style: {},
    className: initialClass,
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
    getAttribute(k) {
      if (k === 'class') return this.className || null;
      return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
    },
    setAttribute(k, v) {
      if (k === 'class') {
        this.className = String(v);
        return;
      }
      this.attrs[k] = String(v);
    },
    removeAttribute(k) {
      if (k === 'class') {
        this.className = '';
        return;
      }
      delete this.attrs[k];
    },
    hasAttribute(k) {
      if (k === 'class') return Boolean(this.className);
      return Object.prototype.hasOwnProperty.call(this.attrs, k);
    },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    dispatchEvent(ev) {
      const fns = listeners.get(ev.type) || [];
      for (const fn of fns) fn(ev);
      return !ev.defaultPrevented;
    },
    getBoundingClientRect() {
      return { width: 20, height: 20, left: 100, top: 100, bottom: 120 };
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
    prepend(child) {
      if (child.parentElement) child.remove();
      child.parentElement = this;
      this.children.unshift(child);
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

function matchesSingle(el, sel) {
  let s = sel.trim();
  const notMatch = s.match(/:not\(([^)]+)\)/);
  if (notMatch) {
    if (matchesSingle(el, notMatch[1])) return false;
    s = s.replace(notMatch[0], '');
  }

  // Tag
  const tagMatch = s.match(/^([a-zA-Z0-9_-]+)/);
  if (tagMatch) {
    if (el.tagName !== tagMatch[1].toUpperCase()) return false;
    s = s.slice(tagMatch[0].length);
  }

  // Classes (.foo.bar)
  const clsMatches = [...s.matchAll(/\.([a-zA-Z0-9_-]+)/g)];
  if (clsMatches.length > 0) {
    const elClasses = (el.className || '').split(/\s+/).filter(Boolean);
    for (const cm of clsMatches) {
      if (!elClasses.includes(cm[1])) return false;
    }
    s = s.replace(/\.[a-zA-Z0-9_-]+/g, '');
  }

  // Attributes [k], [k="v"], [k*="v" i], [k$="v"]
  const attrMatches = [...s.matchAll(/\[([^\]=*$]+)(?:([*$]?=)"([^"]*)"(?:\s*([iI]))?)?\]/g)];
  for (const am of attrMatches) {
    const attr = am[1];
    const op = am[2];
    const val = am[3];
    const ci = Boolean(am[4]);
    const actual = el.getAttribute(attr);
    if (!op) {
      if (actual === null) return false;
    } else if (actual === null) {
      return false;
    } else if (op === '=') {
      if (ci ? actual.toLowerCase() !== val.toLowerCase() : actual !== val) return false;
    } else if (op === '*=') {
      if (ci ? !actual.toLowerCase().includes(val.toLowerCase()) : !actual.includes(val)) return false;
    } else if (op === '$=') {
      if (ci ? !actual.toLowerCase().endsWith(val.toLowerCase()) : !actual.endsWith(val)) return false;
    }
  }
  return true;
}

function matchesSelector(el, sel) {
  const parts = sel.split(',').map((p) => p.trim()).filter(Boolean);
  return parts.some((p) => matchesSingle(el, p));
}

function makeSpriteBtn(iconHref, ariaLabel, extraText = '') {
  const btn = createMockEl('button', {
    class: 'group x-engagement-button transition-colors text-secondary',
    'aria-label': ariaLabel
  });
  const svg = createMockEl('svg');
  if (iconHref) {
    const use = createMockEl('use', { href: iconHref });
    svg.appendChild(use);
  } else {
    svg.appendChild(createMockEl('path', { d: 'M12 21l-8-8' }));
  }
  btn.appendChild(svg);
  if (extraText) {
    btn.appendChild(createMockEl('span', {}, extraText));
  }
  return btn;
}

function buildNextListCard({
  handle = 'DPIT_HQ',
  tweetId = '2133852396715708843',
  liked = true,
  bookmarked = false,
  includeNestedQuote = false,
  timeHasSpan = false
} = {}) {
  const wrapper = createMockEl('div', { 'data-href': `/${handle}/status/${tweetId}` });
  const article = createMockEl('article');
  wrapper.appendChild(article);

  // Header row: flex max-w-full min-w-0 items-center gap-2
  const headerRow = createMockEl('div', { class: 'flex max-w-full min-w-0 items-center gap-2' });
  const nameLink = createMockEl('a', { href: `/${handle}` }, 'DPIT');
  const handleLink = createMockEl('a', { href: `/${handle}` }, `@${handle}`);
  const timeWrap = createMockEl('div', { class: 'inline-flex w-fit shrink-0 whitespace-nowrap' });
  const timeLink = createMockEl('a', { href: `/${handle}/status/${tweetId}` }, timeHasSpan ? '' : 'Oct 14');
  if (timeHasSpan) {
    timeLink.appendChild(createMockEl('span', {}, 'Oct 14'));
  }
  timeWrap.appendChild(timeLink);
  headerRow.appendChild(nameLink);
  headerRow.appendChild(handleLink);
  headerRow.appendChild(timeWrap);
  article.appendChild(headerRow);

  if (includeNestedQuote) {
    const quotedArt = createMockEl('article');
    quotedArt.appendChild(createMockEl('a', { href: '/quoted_user' }, '@quoted_user'));
    quotedArt.appendChild(createMockEl('a', { href: '/quoted_user/status/1111111111111111111' }, '2d'));
    quotedArt.appendChild(makeSpriteBtn('#icon-reply', 'Reply'));
    article.appendChild(quotedArt);
  }

  // Action bar: 3 flex-1 slots (Reply, Repost, Like) + right compact group (Grok, Bookmark, Share)
  const bar = createMockEl('div', { class: 'flex items-center justify-between' });

  const replySlot = createMockEl('div', { class: 'min-w-0 flex-1' });
  const replyBtn = makeSpriteBtn('#icon-reply', '3 Replies. Reply', '3');
  replySlot.appendChild(replyBtn);

  const repostSlot = createMockEl('div', { class: 'min-w-0 flex-1' });
  const repostBtn = makeSpriteBtn('#icon-repost', '12 Reposts. Repost', '12');
  repostSlot.appendChild(repostBtn);

  const likeSlot = createMockEl('div', { class: 'min-w-0 flex-1' });
  // Liked state drops <use> and uses inline <svg><path/></svg>
  const likeBtn = makeSpriteBtn(liked ? null : '#icon-heart', liked ? '15 Likes. Liked' : '15 Likes. Like', '15');
  likeSlot.appendChild(likeBtn);

  const rightGroup = createMockEl('div', { class: 'flex shrink-0 items-center' });
  const grokBtn = makeSpriteBtn('#icon-grok', 'Grok actions');
  // Bookmarked active state may drop <use> and rely on aria-label
  const bmBtn = makeSpriteBtn(
    bookmarked ? null : '#icon-bookmark',
    bookmarked ? 'Remove Bookmark' : 'Bookmark'
  );
  const shareBtn = makeSpriteBtn('#icon-share-ios', 'Share post');
  rightGroup.appendChild(grokBtn);
  rightGroup.appendChild(bmBtn);
  rightGroup.appendChild(shareBtn);

  bar.appendChild(replySlot);
  bar.appendChild(repostSlot);
  bar.appendChild(likeSlot);
  bar.appendChild(rightGroup);
  article.appendChild(bar);

  return {
    wrapper,
    article,
    headerRow,
    handleLink,
    timeLink,
    bar,
    replySlot,
    repostSlot,
    likeSlot,
    rightGroup,
    replyBtn,
    repostBtn,
    likeBtn,
    grokBtn,
    bmBtn,
    shareBtn
  };
}

function buildNextFocalCard({
  handle = 'DPIT_HQ',
  tweetId = '2133852396715708843',
  nativeBookmarksText = '4',
  nativeViewsText = '898 Views'
} = {}) {
  const article = createMockEl('article');

  const headerRow = createMockEl('div', { class: 'flex max-w-full min-w-0 items-center gap-2' });
  const handleLink = createMockEl('a', { href: `/${handle}` }, `@${handle}`);
  headerRow.appendChild(handleLink);
  article.appendChild(headerRow);

  // Focal metadata strip below tweet body
  const metaRow = createMockEl('div', { class: 'flex items-center gap-1 text-secondary' });
  const timeWrap = createMockEl('div', { class: 'inline-flex w-fit' });
  const timeLink = createMockEl('a', { href: `/${handle}/status/${tweetId}` }, '5:10 PM · Dec 18, 2026');
  timeWrap.appendChild(timeLink);
  const viewsWrap = createMockEl('div', { class: 'text-secondary flex shrink items-center' });
  const viewsLink = createMockEl('a', { href: `/${handle}/status/${tweetId}/analytics` }, nativeViewsText);
  viewsWrap.appendChild(viewsLink);
  metaRow.appendChild(timeWrap);
  metaRow.appendChild(viewsWrap);
  article.appendChild(metaRow);

  // Focal action bar: 4 flex-1 slots (Reply / Repost / Like / Bookmark) + 1 shrink-0 (Share)
  const bar = createMockEl('div', { class: 'flex items-center justify-between' });
  const replySlot = createMockEl('div', { class: 'min-w-0 flex-1' });
  const replyBtn = makeSpriteBtn('#icon-reply', 'Reply', '2');
  replySlot.appendChild(replyBtn);

  const repostSlot = createMockEl('div', { class: 'min-w-0 flex-1' });
  const repostBtn = makeSpriteBtn('#icon-repost', 'Repost', '6');
  repostSlot.appendChild(repostBtn);

  const likeSlot = createMockEl('div', { class: 'min-w-0 flex-1' });
  const likeBtn = makeSpriteBtn(null, '7 Likes. Liked', '7');
  likeSlot.appendChild(likeBtn);

  const bmSlot = createMockEl('div', { class: 'min-w-0 flex-1' });
  const bmBtn = makeSpriteBtn('#icon-bookmark', 'Bookmark', nativeBookmarksText);
  bmSlot.appendChild(bmBtn);

  const rightGroup = createMockEl('div', { class: 'flex shrink-0 items-center' });
  const shareBtn = makeSpriteBtn('#icon-share-ios', 'Share post');
  rightGroup.appendChild(shareBtn);

  bar.appendChild(replySlot);
  bar.appendChild(repostSlot);
  bar.appendChild(likeSlot);
  bar.appendChild(bmSlot);
  bar.appendChild(rightGroup);
  article.appendChild(bar);

  return { article, handleLink, metaRow, timeLink, viewsWrap, viewsLink, bar, replyBtn, repostBtn, likeBtn, bmBtn, rightGroup };
}

function buildClassicCard({ handle = 'classic_user', tweetId = '1999999999999999999' } = {}) {
  const article = createMockEl('article', { 'data-testid': 'tweet' });
  const userNameRow = createMockEl('div', { 'data-testid': 'User-Name' });
  const handleLink = createMockEl('a', { href: `/${handle}` }, `@${handle}`);
  const timeLink = createMockEl('a', { href: `/${handle}/status/${tweetId}` });
  const timeEl = createMockEl('time', { datetime: '2026-12-18T09:10:00.000Z' }, '2h');
  timeLink.appendChild(timeEl);
  userNameRow.appendChild(handleLink);
  userNameRow.appendChild(timeLink);
  article.appendChild(userNameRow);

  const bar = createMockEl('div', { role: 'group' });
  const replySlot = createMockEl('div');
  const replyBtn = createMockEl('button', { 'data-testid': 'reply' });
  replyBtn.appendChild(createMockEl('svg'));
  replySlot.appendChild(replyBtn);

  const rtSlot = createMockEl('div');
  const rtBtn = createMockEl('button', { 'data-testid': 'retweet' });
  rtSlot.appendChild(rtBtn);

  const likeSlot = createMockEl('div');
  const likeBtn = createMockEl('button', { 'data-testid': 'like' });
  likeSlot.appendChild(likeBtn);

  const rightGroup = createMockEl('div');
  const bmBtn = createMockEl('button', { 'data-testid': 'bookmark' });
  rightGroup.appendChild(bmBtn);

  bar.appendChild(replySlot);
  bar.appendChild(rtSlot);
  bar.appendChild(likeSlot);
  bar.appendChild(rightGroup);
  article.appendChild(bar);

  return { article, bar, replyBtn, rtBtn, likeBtn, bmBtn };
}

test('extractor.ingestRelaySource unpacks Relay __ref/__refs for Users, Tweets, NoteTweet, media_entities2, and quotes', () => {
  const events = eventsMod.createEventBus();
  const store = storeMod.createStore();
  const extractor = extractorMod.createExtractor(store, events);
  const ingestedTweets = [];
  events.on('tweet:ingested', (e) => ingestedTweets.push(e));

  const relaySource = {
    'VXNlcjo1NTU=': {
      __typename: 'User',
      rest_id: '555',
      core: { __ref: 'user_core_555' },
      relationship_counts: { __ref: 'user_rel_555' },
      tweet_counts: { __ref: 'user_tc_555' },
      verification: { __ref: 'user_ver_555' }
    },
    user_core_555: {
      screen_name: 'DPIT_HQ',
      name: 'DPIT Studio',
      created_at_ms: Date.now() - 30 * 86400000 // 30 days ago (new account)
    },
    user_rel_555: { followers: 472, following: 120 },
    user_tc_555: { tweets: 89 },
    user_ver_555: { is_blue_verified: true, verified_type: 'Business' },

    'VHdlZXQ6MjEzMzg1MjM5NjcxNTcwODg0Mw==': {
      __typename: 'Tweet',
      rest_id: '2133852396715708843',
      views: { __ref: 'tw_views_1' },
      counts: { __ref: 'tw_counts_1' },
      details: { __ref: 'tw_details_1' },
      perspective: { __ref: 'tw_persp_1' },
      legacy: { __ref: 'tw_legacy_1' },
      edit_control: { __ref: 'tw_edit_1' },
      core: { __ref: 'tw_core_1' },
      note_tweet: { __ref: 'tw_note_1' },
      media_entities2: { __refs: ['media_photo_1', 'media_video_1'] },
      quoted_tweet_results: { __ref: 'tw_qt_wrap_1' }
    },
    tw_views_1: { count: '8980' },
    tw_counts_1: {
      favorite_count: 150,
      reply_count: 12,
      retweet_count: 25,
      quote_count: 7,
      bookmark_count: 68
    },
    tw_details_1: {
      full_text: 'Truncated preview...',
      created_at_ms: 1797585000000
    },
    tw_persp_1: { bookmarked: true, favorited: true, retweeted: false },
    tw_legacy_1: { lang: 'zh', possibly_sensitive: true },
    tw_edit_1: { edit_tweet_ids: ['2133852396715708843', '2133852396715708844'] },
    tw_core_1: { user_results: { __ref: 'tw_ur_1' } },
    tw_ur_1: { result: { __ref: 'VXNlcjo1NTU=' } },
    tw_note_1: { note_tweet_results: { __ref: 'tw_nr_1' } },
    tw_nr_1: { result: { __ref: 'tw_nres_1' } },
    tw_nres_1: { text: 'Full untruncated long-form Gemini Helium essay without clicking Show more!' },
    media_photo_1: {
      type: 'photo',
      media_url_https: 'https://pbs.twimg.com/media/HeliumShot.jpg',
      original_info: { __ref: 'orig_1' }
    },
    orig_1: { width: 1920, height: 1080 },
    media_video_1: {
      type: 'video',
      media_url_https: 'https://pbs.twimg.com/ext_tw_video_thumb/demo.jpg',
      video_info: { __ref: 'vid_info_1' }
    },
    vid_info_1: {
      duration_millis: 45000,
      variants: { __refs: ['var_low', 'var_hd', 'var_hls'] }
    },
    var_low: { content_type: 'video/mp4', bitrate: 832000, url: 'https://video.twimg.com/low.mp4' },
    var_hd: { content_type: 'video/mp4', bitrate: 2176000, url: 'https://video.twimg.com/hd.mp4' },
    var_hls: { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/master.m3u8' },
    tw_qt_wrap_1: { result: { __ref: 'VHdlZXQ6MTExMTExMTExMTExMTExMTExMQ==' } },
    'VHdlZXQ6MTExMTExMTExMTExMTExMTExMQ==': {
      __typename: 'Tweet',
      rest_id: '1111111111111111111',
      details: { __ref: 'qt_details' }
    },
    qt_details: { full_text: 'Quoted context from Relay' }
  };

  const hits = extractor.ingestRelaySource(relaySource, { source: 'relay' });
  assert.equal(hits.users, 1);
  assert.equal(hits.tweets, 2);
  assert.equal(ingestedTweets.length, 2);
  assert.equal(ingestedTweets[0].source, 'relay');

  const user = store.users.peek('555');
  assert.equal(user.screenName, 'DPIT_HQ');
  assert.equal(user.followers, 472);
  assert.equal(user.following, 120);
  assert.equal(user.statusesCount, 89);
  assert.equal(user.isBlueVerified, true);
  assert.ok(typeof user.createdAtMs === 'number');

  const tw = store.tweets.peek('2133852396715708843');
  assert.equal(tw.views, 8980);
  assert.equal(tw.likes, 150);
  assert.equal(tw.replies, 12);
  assert.equal(tw.retweets, 25);
  assert.equal(tw.quotes, 7);
  assert.equal(tw.bookmarks, 68);
  assert.equal(tw.bookmarked, true);
  assert.equal(tw.createdAtMs, 1797585000000);
  assert.equal(tw.lang, 'zh');
  assert.equal(tw.possiblySensitive, true);
  assert.equal(tw.editCount, 1);
  assert.equal(tw.authorId, '555');
  assert.equal(tw.quotedTweetId, '1111111111111111111');
  assert.equal(tw.noteFullText, 'Full untruncated long-form Gemini Helium essay without clicking Show more!');
  assert.equal(tw.media.length, 2);
  assert.equal(tw.media[0].origUrl, 'https://pbs.twimg.com/media/HeliumShot.jpg?name=orig');
  assert.equal(tw.media[0].width, 1920);
  assert.equal(tw.media[1].bestMp4, 'https://video.twimg.com/hd.mp4');
  assert.equal(tw.media[1].durationMs, 45000);

  // Verify formatTweetMarkdown + resolveMediaItems work seamlessly on Relay-extracted data
  const md = formatTweetMarkdown({
    meta: { handle: 'DPIT_HQ', tweetId: tw.id },
    rec: tw,
    author: user,
    quotedRec: store.tweets.peek(tw.quotedTweetId)
  });
  assert.match(md, /Gemini Helium essay/);
  assert.match(md, /Quoted context from Relay/);
  assert.match(md, /HeliumShot\.jpg\?name=orig/);
  assert.match(md, /https:\/\/video\.twimg\.com\/hd\.mp4/);

  const dlItems = resolveMediaItems(tw, { handle: 'DPIT_HQ', tweetId: tw.id });
  assert.equal(dlItems.length, 2);
  assert.equal(dlItems[0].filename, 'DPIT_HQ_2133852396715708843_1.jpg');
  assert.equal(dlItems[1].filename, 'DPIT_HQ_2133852396715708843_2.mp4');
});

test('extractor.ingestPayload parses raw api.x.com/graphql/ JSON with new x-web schema fields', () => {
  const store = storeMod.createStore();
  const extractor = extractorMod.createExtractor(store);

  const rawApiPayload = {
    data: {
      tweet_result: {
        result: {
          __typename: 'Tweet',
          rest_id: '2133852396715709999',
          views: { count: '4321' },
          counts: {
            favorite_count: 42,
            reply_count: 5,
            retweet_count: 9,
            quote_count: 2,
            bookmark_count: 19
          },
          details: {
            full_text: 'Hello from api.x.com graphql!',
            created_at_ms: 1797585111000
          },
          perspective: { bookmarked: false },
          core: {
            user_results: {
              result: {
                __typename: 'User',
                rest_id: '8888',
                core: { screen_name: 'ziyouzhixu', name: 'Ziyou', created_at_ms: 1700000000000 },
                relationship_counts: { followers: 1200, following: 300 },
                tweet_counts: { tweets: 512 },
                verification: { is_blue_verified: true }
              }
            }
          },
          media_entities2: [
            {
              type: 'photo',
              media_url_https: 'https://pbs.twimg.com/media/ApiXPhoto.png',
              original_info: { width: 800, height: 600 }
            }
          ]
        }
      }
    }
  };

  const hits = extractor.ingestPayload(rawApiPayload, { source: 'network' });
  assert.equal(hits.tweets, 1);
  assert.equal(hits.users, 1);

  const tw = store.tweets.peek('2133852396715709999');
  assert.equal(tw.views, 4321);
  assert.equal(tw.bookmarks, 19);
  assert.equal(tw.likes, 42);
  assert.equal(tw.quotes, 2);
  assert.equal(tw.createdAtMs, 1797585111000);
  assert.equal(tw.fullText, 'Hello from api.x.com graphql!');
  assert.equal(tw.media[0].origUrl, 'https://pbs.twimg.com/media/ApiXPhoto.png?name=orig');

  const u = store.users.peek('8888');
  assert.equal(u.screenName, 'ziyouzhixu');
  assert.equal(u.followers, 1200);
  assert.equal(u.statusesCount, 512);
  assert.equal(u.createdAtMs, 1700000000000);
  assert.equal(u.isBlueVerified, true);
});

test('sniffer detects api.x.com URLs, locates Relay Env via Fiber, throttles store.notify, and restores cleanly', async () => {
  assert.equal(snifferMod.isTargetApiUrl('https://api.x.com/graphql/abc123/UserTweets'), true);
  assert.equal(snifferMod.isTargetApiUrl('https://api.twitter.com/graphql/xyz/TweetDetail'), true);
  assert.equal(snifferMod.isTargetApiUrl('https://abs.twimg.com/responsive-web/client.js'), false);

  let currentSnapshot = {
    'VHdlZXQ6MjEzMzg1MjM5NjcxNTcwODg0Mw==': {
      __typename: 'Tweet',
      rest_id: '2133852396715708843',
      views: { count: '100' }
    }
  };

  let origCalls = 0;
  const relayStore = {
    getSource: () => ({ toJSON: () => currentSnapshot }),
    notify() {
      origCalls++;
      return 'notified';
    }
  };
  const relayEnv = { getStore: () => relayStore };

  // Build mock article carrying a Fiber chain whose context holds relayEnv
  const articleEl = createMockEl('article');
  articleEl['__reactFiber$xyz'] = {
    memoizedProps: {},
    return: {
      dependencies: {
        firstContext: { memoizedValue: { environment: relayEnv }, next: null }
      },
      return: null
    }
  };

  const prevDocument = globalThis.document;
  globalThis.document = {
    body: { firstElementChild: null },
    querySelector: (sel) => (sel === 'article' ? articleEl : null)
  };

  try {
    assert.equal(snifferMod.findRelayEnv(), relayEnv);

    const received = [];
    const sniffer = snifferMod.createSniffer((payload, source) => {
      received.push({ source, keys: Object.keys(payload) });
    });

    assert.equal(sniffer.scanRelayStore({ force: true }), true);
    assert.equal(sniffer.isRelayHooked(), true);
    assert.equal(received.length, 1);
    assert.equal(received[0].source, 'relay');

    // Burst 3 notify calls inside 150ms window -> should coalesce into 1 sync
    currentSnapshot = {
      ...currentSnapshot,
      'VHdlZXQ6MjEzMzg1MjM5NjcxNTcwOTAwMA==': {
        __typename: 'Tweet',
        rest_id: '2133852396715709000',
        views: { count: '500' }
      }
    };
    assert.equal(relayStore.notify(), 'notified');
    assert.equal(relayStore.notify(), 'notified');
    assert.equal(relayStore.notify(), 'notified');
    assert.equal(origCalls, 3);

    await new Promise((r) => setTimeout(r, 200));
    assert.equal(received.length, 2);
    assert.equal(received[1].keys.length, 2);

    sniffer.disconnect();
    assert.equal(sniffer.isRelayHooked(), false);
    assert.equal(relayStore.__xplusHooked, undefined);
  } finally {
    globalThis.document = prevDocument;
  }
});

test('NextXDSAdapter handles active Liked/Bookmarked states, nested quotes, re-render stability, Ads, and Grok', () => {
  const prevWindow = globalThis.window;
  globalThis.window = {
    location: { pathname: '/DPIT_HQ', href: 'https://x.com/DPIT_HQ' },
    getComputedStyle: () => ({ color: 'rgb(113, 118, 123)', backgroundColor: 'rgb(0, 0, 0)' })
  };

  try {
    const card = buildNextListCard({
      handle: 'DPIT_HQ',
      tweetId: '2133852396715708843',
      liked: true,
      bookmarked: true,
      includeNestedQuote: true
    });

    const { next } = adaptersMod.createDualAdapters(dom);
    assert.equal(next.matchesArticle(card.article), true);

    const meta = next.getTweetMeta(card.article);
    assert.equal(meta.handle, 'DPIT_HQ');
    assert.equal(meta.tweetId, '2133852396715708843');
    assert.equal(meta.timeLink, card.timeLink);
    assert.equal(meta.timeEl, null);
    assert.equal(meta.isFocalDetail, false);

    // Action slots work even when Liked and Bookmarked drop <use>
    const slots1 = next.findActionSlots(card.article);
    assert.equal(slots1.replyBtn, card.replyBtn);
    assert.equal(slots1.retweetBtn, card.repostBtn);
    assert.equal(slots1.likeBtn, card.likeBtn);
    assert.equal(slots1.bookmarkBtn, card.bmBtn);
    assert.equal(slots1.rightGroup, card.rightGroup);
    assert.equal(next.isBookmarked(card.bmBtn), true);

    // Simulate views-slot already injected after likeSlot -> re-running findActionSlots must still align
    const injectedSlot = createMockEl('div', { 'data-xplus': 'views-slot' });
    card.likeSlot.after(injectedSlot);
    const slots2 = next.findActionSlots(card.article);
    assert.equal(slots2.likeSlot, card.likeSlot);
    assert.equal(slots2.rightGroup, card.rightGroup);
    assert.equal(slots2.bookmarkBtn, card.bmBtn);

    // Author handle anchor skips nested quoted @quoted_user and hits outer @DPIT_HQ
    assert.equal(next.findHandleSlotAnchor(card.article, meta), card.handleLink);

    // Grok target hits only Grok button, never Bookmark or Share
    const grokTargets = next.findGrokTargets(card.article, slots2);
    assert.equal(grokTargets.length, 1);
    assert.equal(grokTargets[0], card.grokBtn);

    // Organic Next-Web post (no <time> tag) is NOT misclassified as Ad even with "Ad" text in body
    card.article.appendChild(createMockEl('span', {}, 'Ad'));
    assert.equal(next.isAdArticle(card.article), false);

    // Real Next-Web Promoted Ad card (no canonical /status/<id> timeLink + "Ad" label)
    const adArticle = createMockEl('article');
    adArticle.appendChild(createMockEl('span', {}, '@CMEGroup'));
    adArticle.appendChild(createMockEl('span', {}, 'Ad'));
    assert.equal(next.isAdArticle(adArticle), true);
    assert.equal(next.matchesArticle(adArticle), true);
    assert.equal(next.getTweetMeta(adArticle), null);
  } finally {
    globalThis.window = prevWindow;
  }
});

test('all modules render cleanly on Next-Web list card (3 layouts, React-safe exact time, safe analytics click, traffic)', () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;

  const card = buildNextListCard({
    handle: 'DPIT_HQ',
    tweetId: '2133852396715708843',
    liked: true,
    bookmarked: false
  });

  globalThis.window = {
    location: { pathname: '/DPIT_HQ', href: 'https://x.com/DPIT_HQ', origin: 'https://x.com' },
    getComputedStyle: () => ({ color: 'rgb(113, 118, 123)', backgroundColor: 'rgb(0, 0, 0)', fontSize: '15px', lineHeight: '20px' }),
    history: { pushState() {}, replaceState() {} },
    dispatchEvent() {},
    addEventListener() {}
  };
  globalThis.document = {
    documentElement: createMockEl('html'),
    body: createMockEl('body'),
    createElement: (tag) => createMockEl(tag),
    createElementNS: (_ns, tag) => createMockEl(tag),
    querySelectorAll: () => []
  };

  try {
    const store = storeMod.createStore();
    const { next } = adaptersMod.createDualAdapters(dom);
    const meta = next.getTweetMeta(card.article);
    const slots = next.findActionSlots(card.article);

    const rec = {
      id: '2133852396715708843',
      views: 8980,
      likes: 150,
      replies: 12,
      retweets: 25,
      quotes: 7,
      bookmarks: 68,
      bookmarked: false,
      createdAtMs: new Date(2026, 11, 18, 17, 10, 0).getTime(),
      editCount: 1,
      possiblySensitive: true,
      noteFullText: 'Long note text',
      media: [{ type: 'photo', origUrl: 'https://pbs.twimg.com/media/X.jpg?name=orig' }]
    };
    const author = {
      id: '555',
      screenName: 'DPIT_HQ',
      followers: 472,
      createdAtMs: Date.now() - 40 * 86400000,
      statusesCount: 42
    };
    store.tweets.upsert(rec.id, rec);
    store.users.upsert(author.id, author);

    const nowMs = Date.now();
    const fakeTrafficDB = {
      isLoadedSync: () => true,
      getRecordSync: () => ({
        id: rec.id,
        samples: [
          [nowMs - 3600000, 6000, 100, 40, 20],
          [nowMs - 120000, 8980, 150, 68, 32]
        ]
      }),
      preloadIds() {}
    };

    const config = constants.sanitizeConfig({
      showViews: true,
      viewsLayout: 'equal',
      showBookmarks: true,
      showEngagementRate: true,
      showSignals: true,
      showQuoteSplit: true,
      showCopyMarkdown: true,
      showMediaDownload: true,
      showExactTime: true,
      replaceRelativeTime: true,
      showAuthorBadge: true,
      showSource: true,
      showFlags: true,
      hideGrokButton: true,
      enableTrafficMonitor: true
    });

    const spyNavCalls = [];
    const ctx = {
      article: card.article,
      adapter: next,
      frontendMode: 'next',
      meta,
      rec,
      author,
      slots,
      baseColor: 'rgb(113, 118, 123)',
      theme: 'lights-out',
      isAd: false,
      isFocalDetail: false,
      focalMeta: null,
      config,
      store,
      trafficDB: fakeTrafficDB,
      dom,
      i18n: i18n.createTranslator('zh'),
      navigateSpa(href, opts) {
        spyNavCalls.push({ href, opts });
        return snifferMod.navigateSpa(href, opts);
      }
    };

    const viewsMod = createViewsModule();
    const bmMod = createBookmarksModule();
    const sigMod = createSignalsModule();
    const hmMod = createHeaderMetaModule();
    const abMod = createAuthorBadgeModule();
    const cmMod = createCopyMarkdownModule();
    const mdMod = createMediaDownloadModule();
    const decMod = createDeclutterModule();
    const tmMod = createTrafficMonitorModule({ trafficDB: trafficDBMod });

    for (const m of [decMod, viewsMod, bmMod, hmMod, abMod, sigMod, cmMod, mdMod, tmMod]) {
      m.render(ctx);
    }

    // 1. Views slot & left slots use equal-net-gap layout (flex: 0 0 auto + space-between)
    // and plain left-click invokes SPA navigation without full page reload.
    const viewsSlot = card.article.querySelector('[data-xplus="views-slot"]');
    assert.ok(viewsSlot);
    assert.equal(viewsSlot.style.flex, '0 0 auto');
    assert.equal(viewsSlot.style.minWidth, 'auto');
    assert.equal(viewsSlot.style.paddingRight, '0px');
    assert.equal(card.replySlot.style.flex, '0 0 auto');
    assert.equal(card.replySlot.style.minWidth, 'auto');
    assert.equal(card.replySlot.style.paddingRight, '0px');
    assert.equal(card.repostSlot.style.flex, '0 0 auto');
    assert.equal(card.likeSlot.style.flex, '0 0 auto');
    assert.equal(card.bar.style.justifyContent, 'space-between');
    assert.equal(card.bar.style.columnGap, '2px');
    assert.equal(card.replyBtn.style.paddingLeft, '0px');
    assert.equal(card.repostBtn.style.paddingLeft, '4px');
    assert.equal(card.likeSlot.nextElementSibling, viewsSlot);
    const viewsLink = viewsSlot.querySelector('[data-xplus-views]');
    assert.match(viewsLink.className, /x-engagement-button/);

    let defaultPrevented = false;
    viewsLink.dispatchEvent({
      type: 'click',
      button: 0,
      defaultPrevented: false,
      stopPropagation() {},
      preventDefault() { defaultPrevented = true; }
    });
    assert.equal(spyNavCalls.length, 1);
    assert.equal(defaultPrevented, true, 'Plain left-click should open analytics via SPA without hard reload');

    // Modifier Cmd+Click preserves native browser new-tab behavior
    let modPrevented = false;
    viewsLink.dispatchEvent({
      type: 'click',
      button: 0,
      metaKey: true,
      defaultPrevented: false,
      stopPropagation() {},
      preventDefault() { modPrevented = true; }
    });
    assert.equal(modPrevented, false);

    // Verify viewsLayout = 'left' and 'right'
    viewsMod.render({ ...ctx, config: { ...config, viewsLayout: 'left' } });
    assert.equal(card.replySlot.previousElementSibling, viewsSlot);
    assert.equal(viewsSlot.style.flex, '0 0 auto');
    assert.equal(viewsLink.style.paddingLeft, '0px');
    assert.equal(card.replyBtn.style.paddingLeft, '4px');

    viewsMod.render({ ...ctx, config: { ...config, viewsLayout: 'right' } });
    assert.equal(card.likeSlot.nextElementSibling, viewsSlot);
    assert.equal(viewsSlot.style.flex, '0 0 auto');
    assert.equal(viewsSlot.style.marginRight, '8px');

    // 2. Bookmarks & delta-bookmark unified inside [data-xplus="bm-group"] with bmBtn inline-flex/auto width
    const bmGroup = card.bmBtn.querySelector('[data-xplus="bm-group"]');
    assert.ok(bmGroup);
    assert.equal(bmGroup.style.display, 'inline-flex');
    assert.equal(bmGroup.style.alignItems, 'center');
    assert.equal(card.bmBtn.style.display, 'inline-flex');
    assert.equal(card.bmBtn.style.width, 'auto');
    const bmBadge = bmGroup.querySelector('[data-xplus="bm-count"]');
    assert.equal(bmBadge.textContent, '68');
    assert.equal(bmBadge.style.lineHeight, '1');
    const bmDelta = bmGroup.querySelector('[data-xplus="delta-bookmark"]');
    assert.equal(bmDelta.textContent, '+28');
    assert.equal(bmBadge.nextElementSibling, bmDelta);
    assert.equal(bmDelta.style.top, '');
    assert.equal(bmDelta.style.lineHeight, '1');
    assert.equal(bmDelta.style.marginLeft, '0px');

    // 3. React-safe exact time replacement on bare text node timeLink (font-size: 0 + child span)
    assert.equal(card.timeLink.getAttribute('data-xplus-time-font-zero'), '1');
    assert.equal(card.timeLink.style.fontSize, '0');
    const exactSpan = card.timeLink.querySelector('[data-xplus="exact-time"]');
    assert.ok(exactSpan);
    assert.equal(exactSpan.textContent, '12-18 17:10');
    assert.equal(card.timeLink._text, 'Oct 14', 'Must never mutate React-owned text node');

    // Restoring replaceRelativeTime cleans up font-size:0 cleanly
    hmMod.render({ ...ctx, config: { ...config, replaceRelativeTime: false } });
    assert.equal(card.timeLink.getAttribute('data-xplus-time-font-zero'), null);
    assert.equal(card.timeLink.style.fontSize, '');
    assert.equal(card.timeLink.querySelector('[data-xplus="exact-time"]'), null);

    // 4. Author badge directly follows @handle
    const authorBadge = card.article.querySelector('[data-xplus="author-badge"]');
    assert.ok(authorBadge);
    assert.equal(card.handleLink.nextElementSibling, authorBadge);
    assert.match(authorBadge.textContent, /472/);

    // 5. Signals strip + tight quote split inside innermost repost count span directly followed by delta-repost
    assert.ok(card.article.querySelector('[data-xplus="signals-strip"]'));
    const rtCountSpan = card.repostBtn.children.find((c) => c.tagName === 'SPAN');
    const qBadge = rtCountSpan.querySelector('[data-xplus="quote-split"]');
    assert.ok(qBadge);
    assert.match(qBadge.textContent, /7/);
    assert.equal(qBadge.style.marginLeft, '2px');
    const rtDelta = rtCountSpan.querySelector('[data-xplus="delta-repost"]');
    assert.ok(rtDelta);
    assert.equal(rtDelta.textContent, '+12');
    assert.equal(qBadge.nextElementSibling, rtDelta);
    assert.equal(rtDelta.style.marginLeft, '3px');

    // 6. Copy MD & Media DL mounted in rightGroup with tightened padding
    const copyBtn = card.rightGroup.querySelector('[data-xplus="copy-md"]');
    const dlBtn = card.rightGroup.querySelector('[data-xplus="media-dl"]');
    assert.ok(copyBtn);
    assert.ok(dlBtn);
    assert.match(copyBtn.className, /x-engagement-button/);
    assert.equal(copyBtn.style.padding, '0 5px');
    assert.equal(dlBtn.style.padding, '0 5px');
    assert.equal(copyBtn.nextElementSibling, dlBtn);

    // 7. Grok hidden without hiding Bookmark/Share
    assert.equal(card.grokBtn.style.display, 'none');
    assert.notEqual(card.bmBtn.style.display, 'none');
    assert.notEqual(card.shareBtn.style.display, 'none');

    // 8. Traffic deltas mounted cleanly inside count spans / views-slot / bm-group with zero vertical drop
    const viewsDelta = card.article.querySelector('[data-xplus="delta-views"]');
    assert.equal(viewsDelta.textContent, '+3K');
    assert.equal(viewsDelta.style.top, '');
    assert.equal(viewsDelta.style.lineHeight, '1');
    const likeCountSpan = card.likeBtn.children.find((c) => c.tagName === 'SPAN');
    const likeDelta = likeCountSpan.querySelector('[data-xplus="delta-like"]');
    assert.equal(likeDelta.textContent, '+50');
    assert.equal(likeDelta.tagName, 'SPAN');
    assert.equal(likeDelta.getAttribute('role'), 'button');
    assert.equal(likeDelta.style.marginLeft, '3px');
    assert.equal(likeDelta.style.top, '');
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

test('Next-Web focal detail card deduplicates native Views and native Bookmark count while adding ER% and +N deltas', () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;

  const focal = buildNextFocalCard({
    handle: 'DPIT_HQ',
    tweetId: '2133852396715708843',
    nativeBookmarksText: '4',
    nativeViewsText: '898 Views'
  });

  globalThis.window = {
    location: { pathname: '/DPIT_HQ/status/2133852396715708843', href: 'https://x.com/DPIT_HQ/status/2133852396715708843' },
    getComputedStyle: () => ({ color: 'rgb(113, 118, 123)', backgroundColor: 'rgb(0, 0, 0)' })
  };
  globalThis.document = {
    documentElement: createMockEl('html'),
    body: createMockEl('body'),
    createElement: (tag) => createMockEl(tag),
    createElementNS: (_ns, tag) => createMockEl(tag),
    querySelectorAll: () => []
  };

  try {
    const { next } = adaptersMod.createDualAdapters(dom);
    const meta = next.getTweetMeta(focal.article);
    assert.equal(meta.isFocalDetail, true);

    const slots = next.findActionSlots(focal.article);
    const focalMeta = next.findFocalMetaRow(focal.article, meta, slots);
    assert.equal(focalMeta.row, focal.metaRow);
    assert.equal(focalMeta.viewsEl, focal.viewsWrap);
    assert.equal(focalMeta.hasNativeViews, true);
    assert.equal(next.hasNativeCountText(focal.bmBtn), true);

    const rec = { id: meta.tweetId, views: 898, likes: 15, replies: 2, retweets: 4, quotes: 2, bookmarks: 4 };
    const nowMs = Date.now();
    const fakeTrafficDB = {
      isLoadedSync: () => true,
      getRecordSync: () => ({
        id: meta.tweetId,
        samples: [
          [nowMs - 3600000, 500, 10, 2, 3],
          [nowMs - 120000, 898, 15, 4, 6]
        ]
      }),
      preloadIds() {}
    };

    const ctx = {
      article: focal.article,
      adapter: next,
      frontendMode: 'next',
      meta,
      rec,
      author: { id: '555', screenName: 'DPIT_HQ', followers: 100 },
      slots,
      baseColor: 'rgb(113, 118, 123)',
      theme: 'lights-out',
      isAd: false,
      isFocalDetail: true,
      focalMeta,
      config: constants.sanitizeConfig({
        showViews: true,
        showBookmarks: true,
        showEngagementRate: true,
        enableTrafficMonitor: true
      }),
      store: storeMod.createStore(),
      trafficDB: fakeTrafficDB,
      dom,
      i18n: i18n.createTranslator('en')
    };

    createViewsModule().render(ctx);
    createBookmarksModule().render(ctx);
    createTrafficMonitorModule({ trafficDB: trafficDBMod }).render(ctx);

    // No duplicate views slot or duplicate bm-count
    assert.equal(focal.article.querySelector('[data-xplus="views-slot"]'), null);
    assert.equal(focal.article.querySelector('[data-xplus="focal-views"]'), null);
    assert.equal(focal.bmBtn.querySelector('[data-xplus="bm-count"]'), null);

    // Inline ER% + traffic deltas still attached cleanly
    assert.ok(focal.article.querySelector('[data-xplus="focal-er"]'));
    assert.equal(focal.article.querySelector('[data-xplus="delta-views"]').textContent, '+398');
    assert.equal(focal.article.querySelector('[data-xplus="delta-bookmark"]').textContent, '+2');
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

test('kernel renders mixed Classic + Next-Web cards simultaneously, reports engine status, and exports dataset', () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;

  const classicCard = buildClassicCard({ handle: 'classic_user', tweetId: '1999999999999999999' });
  const nextCard = buildNextListCard({ handle: 'DPIT_HQ', tweetId: '2133852396715708843' });

  const relayStore = {
    getSource: () => ({
      toJSON: () => ({
        'VXNlcjo1NTU=': {
          __typename: 'User',
          rest_id: '555',
          core: { __ref: 'c555' },
          relationship_counts: { __ref: 'r555' }
        },
        c555: { screen_name: 'DPIT_HQ', name: 'DPIT', created_at_ms: 1700000000000 },
        r555: { followers: 472, following: 50 },
        'VHdlZXQ6MjEzMzg1MjM5NjcxNTcwODg0Mw==': {
          __typename: 'Tweet',
          rest_id: '2133852396715708843',
          views: { __ref: 'v1' },
          counts: { __ref: 'cnt1' },
          details: { __ref: 'det1' },
          core: { __ref: 'core1' }
        },
        v1: { count: '2400' },
        cnt1: { favorite_count: 50, reply_count: 4, retweet_count: 10, quote_count: 2, bookmark_count: 18 },
        det1: { full_text: 'Relay tweet body', created_at_ms: 1797585000000 },
        core1: { user_results: { __ref: 'ur1' } },
        ur1: { result: { __ref: 'VXNlcjo1NTU=' } }
      })
    }),
    notify() {}
  };
  nextCard.article['__reactFiber$mix'] = {
    memoizedProps: { environment: { getStore: () => relayStore } },
    return: null
  };

  globalThis.window = {
    location: { pathname: '/DPIT_HQ', search: '', href: 'https://x.com/DPIT_HQ', origin: 'https://x.com' },
    getComputedStyle: () => ({ color: 'rgb(113, 118, 123)', backgroundColor: 'rgb(0, 0, 0)', flexGrow: '1' }),
    addEventListener() {}
  };
  globalThis.document = {
    documentElement: createMockEl('html'),
    body: createMockEl('body'),
    createElement: (tag) => createMockEl(tag),
    createElementNS: (_ns, tag) => createMockEl(tag),
    getElementById: () => null,
    querySelector: (sel) => (sel === 'article' ? nextCard.article : null),
    querySelectorAll(sel) {
      if (sel === 'article') return [classicCard.article, nextCard.article];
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
      dom,
      adapters: adaptersMod
    });

    kernel.publicApi.store.tweets.upsert('1999999999999999999', {
      views: 1500,
      likes: 20,
      bookmarks: 5
    });
    kernel.registerModule(createViewsModule());
    kernel.registerModule(createBookmarksModule());

    const rendered = kernel.renderTimeline();
    assert.equal(rendered, 2);

    // Both Classic and Next-Web cards received Views and Bookmarks
    assert.equal(classicCard.article.querySelector('[data-xplus-views-text]').textContent, '1.5K');
    assert.equal(nextCard.article.querySelector('[data-xplus-views-text]').textContent, '2.4K');
    assert.equal(nextCard.bmBtn.querySelector('[data-xplus="bm-count"]').textContent, '18');

    const status = kernel.publicApi.getStatus();
    assert.equal(status.frontendEngine, 'mixed');
    assert.equal(status.classicTweets, 1);
    assert.equal(status.nextTweets, 1);
    assert.equal(status.visibleTweets, 2);
    assert.equal(status.relayHooked, true);

    const mdReport = kernel.publicApi.exportReport('markdown');
    assert.match(mdReport, /Engine.*`mixed`/);
    assert.match(mdReport, /relayHooked=`true`/);
    assert.match(mdReport, /2133852396715708843/);

    const csv = kernel.publicApi.exportDataset('csv');
    assert.equal(csv.count, 2);
    assert.match(csv.content, /Relay tweet body/);

    kernel.publicApi.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

test('x-web Grok hiding matches "Explain this post", language-agnostic inline-SVG fallback, and global Grok entrances', () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;

  const pageRoot = createMockEl('div');
  const nav = createMockEl('nav');
  const navGrokWrap = createMockEl('div');
  const navGrokLink = createMockEl('a', { href: '/i/grok', 'aria-label': 'Grok' });
  navGrokWrap.appendChild(navGrokLink);
  nav.appendChild(navGrokWrap);

  const floatingWrap = createMockEl('div');
  const floatingGrokBtn = createMockEl('button', { 'aria-label': 'Open Grok drawer' });
  floatingWrap.appendChild(floatingGrokBtn);

  // Card 1: English x-web Grok ("Explain this post", inline <svg> without <use>, no data-testid)
  const cardEn = buildNextListCard({ handle: 'OfficialLoganK', tweetId: '2133852396715709101' });
  cardEn.grokBtn.remove();
  const explainBtn = makeSpriteBtn(null, 'Explain this post');
  cardEn.bmBtn.before(explainBtn);

  // Card 2: Unknown locale Grok (e.g. Japanese, no "Grok" or "Explain" in aria-label, inline SVG before bmBtn)
  const cardJp = buildNextListCard({ handle: 'OfficialLoganK', tweetId: '2133852396715709102' });
  cardJp.grokBtn.remove();
  const jpGrokBtn = makeSpriteBtn(null, 'この投稿を説明');
  cardJp.bmBtn.before(jpGrokBtn);
  // Ensure an /i/grok link inside tweet body is NEVER hidden by global Grok rule
  const bodyGrokLink = createMockEl('a', { href: '/i/grok' }, 'https://x.com/i/grok');
  cardJp.article.appendChild(bodyGrokLink);

  pageRoot.appendChild(nav);
  pageRoot.appendChild(cardEn.wrapper);
  pageRoot.appendChild(cardJp.wrapper);
  pageRoot.appendChild(floatingWrap);

  globalThis.window = {
    location: { pathname: '/OfficialLoganK', href: 'https://x.com/OfficialLoganK' },
    getComputedStyle: () => ({ color: 'rgb(113, 118, 123)', backgroundColor: 'rgb(0, 0, 0)' })
  };
  globalThis.document = pageRoot;

  try {
    const { next } = adaptersMod.createDualAdapters(dom);
    const slotsEn = next.findActionSlots(cardEn.article);
    assert.equal(slotsEn.bookmarkBtn, cardEn.bmBtn);
    const grokEn = next.findGrokTargets(cardEn.article, slotsEn);
    assert.equal(grokEn.length, 1);
    assert.equal(grokEn[0], explainBtn);

    const slotsJp = next.findActionSlots(cardJp.article);
    assert.equal(slotsJp.bookmarkBtn, cardJp.bmBtn);
    const grokJp = next.findGrokTargets(cardJp.article, slotsJp);
    assert.equal(grokJp.length, 1);
    assert.equal(grokJp[0], jpGrokBtn);

    const decMod = createDeclutterModule();
    const cfgOn = constants.sanitizeConfig({ enabled: true, hideGrokButton: true });
    const cfgOff = constants.sanitizeConfig({ enabled: true, hideGrokButton: false });

    // Render global + per-card declutter with hideGrokButton ON
    decMod.renderGlobal({ document: pageRoot, config: cfgOn });
    decMod.render({
      article: cardEn.article,
      adapter: next,
      slots: slotsEn,
      isAd: false,
      baseColor: 'rgb(113, 118, 123)',
      theme: 'lights-out',
      config: cfgOn,
      dom,
      i18n: i18n.createTranslator('en')
    });
    decMod.render({
      article: cardJp.article,
      adapter: next,
      slots: slotsJp,
      isAd: false,
      baseColor: 'rgb(113, 118, 123)',
      theme: 'lights-out',
      config: cfgOn,
      dom,
      i18n: i18n.createTranslator('en')
    });

    assert.equal(explainBtn.style.display, 'none');
    assert.equal(jpGrokBtn.style.display, 'none');
    assert.equal(navGrokWrap.style.display, 'none');
    assert.equal(floatingWrap.style.display, 'none');
    assert.notEqual(bodyGrokLink.style.display, 'none', 'Must NOT hide /i/grok link inside tweet body');
    assert.notEqual(cardEn.bmBtn.style.display, 'none');
    assert.notEqual(cardJp.bmBtn.style.display, 'none');

    // Toggling OFF restores global + card Grok cleanly
    decMod.renderGlobal({ document: pageRoot, config: cfgOff });
    decMod.render({
      article: cardEn.article,
      adapter: next,
      slots: slotsEn,
      isAd: false,
      baseColor: 'rgb(113, 118, 123)',
      theme: 'lights-out',
      config: cfgOff,
      dom,
      i18n: i18n.createTranslator('en')
    });
    assert.equal(explainBtn.style.display, '');
    assert.equal(navGrokWrap.style.display, '');
    assert.equal(floatingWrap.style.display, '');
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

test('sniffer discovers x-web TanStack Router via Fiber Context, opens in-place modal, and resets cache across engine switch', async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;

  const navigated = [];
  const historyPushed = [];
  const tsrRouter = {
    navigate(opts) {
      navigated.push(opts);
      return Promise.resolve();
    },
    matchRoutes() {
      return [];
    },
    history: {
      push(p) {
        historyPushed.push(p);
      }
    }
  };

  assert.equal(snifferMod.isTanStackRouter(tsrRouter), true);
  assert.equal(snifferMod.isTanStackRouter({ navigate() {} }), false);

  const nextArticle = createMockEl('article');
  nextArticle['__reactFiber$tsr'] = {
    memoizedProps: {},
    return: {
      dependencies: {
        firstContext: { memoizedValue: tsrRouter, next: null }
      },
      return: null
    }
  };

  const classicPushed = [];
  const classicHistory = {
    location: { pathname: '/home', search: '', hash: '' },
    push(path, state) {
      classicPushed.push({ path, state });
      this.location = { pathname: path, search: '', hash: '' };
    },
    replace() {},
    createHref: (l) => l.pathname
  };
  const classicArticle = createMockEl('article', { 'data-testid': 'tweet' });
  classicArticle['__reactFiber$cls'] = {
    memoizedProps: { value: { history: classicHistory } },
    return: null
  };

  const winLoc = { origin: 'https://x.com', pathname: '/OfficialLoganK', search: '', hash: '' };
  globalThis.window = { location: winLoc };
  globalThis.document = {
    body: { firstElementChild: null },
    getElementById: () => null,
    querySelector: (sel) => (sel === 'article' ? nextArticle : null)
  };

  const sniffer = snifferMod.createSniffer(() => {});
  try {
    // Channel 1: x-web TanStack Router hit via Fiber Context
    const res1 = sniffer.navigateSpa('/OfficialLoganK/status/2133852396715708843/analytics', {
      anchorEl: nextArticle
    });
    assert.deepEqual(res1, { ok: true, method: 'tanstack-router' });
    assert.deepEqual(navigated, [{ to: '/OfficialLoganK/status/2133852396715708843/analytics' }]);

    // Architecture switch: resetRouterCache clears TSR so Classic history is discovered next
    sniffer.resetRouterCache();
    winLoc.pathname = '/home';
    globalThis.document.querySelector = (sel) => (sel === 'article' ? classicArticle : null);

    const res2 = sniffer.navigateSpa('/other/status/1234567890123456789/analytics', {
      anchorEl: classicArticle
    });
    assert.deepEqual(res2, { ok: true, method: 'react-router' });
    assert.equal(classicPushed.length, 1);
    assert.deepEqual(classicPushed[0].state, { previousPath: '/home' });

    // Rejected TSR navigate promise gracefully falls back to router.history.push
    sniffer.resetRouterCache();
    const rejectingTsr = {
      navigate: () => Promise.reject(new Error('route-guard')),
      matchRoutes: () => [],
      history: { push: (p) => historyPushed.push(p) }
    };
    nextArticle['__reactFiber$tsr'].return.dependencies.firstContext.memoizedValue = rejectingTsr;
    winLoc.pathname = '/OfficialLoganK';
    globalThis.document.querySelector = (sel) => (sel === 'article' ? nextArticle : null);

    const res3 = sniffer.navigateSpa('/OfficialLoganK/status/9999999999999999999/analytics', {
      anchorEl: nextArticle
    });
    assert.deepEqual(res3, { ok: true, method: 'tanstack-router' });
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(historyPushed, ['/OfficialLoganK/status/9999999999999999999/analytics']);
  } finally {
    sniffer.disconnect();
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});
