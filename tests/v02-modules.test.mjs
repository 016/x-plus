import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { computeSignals, formatMultiplier } = require('../src/content/modules/signals.js');
const { formatTweetMarkdown } = require('../src/content/modules/copy-markdown.js');
const { formatExactTimestamp } = require('../src/content/modules/header-meta.js');

test('computeSignals accurately detects high-save and breakout tweets from real-world samples', () => {
  // @dong_fz: 12044 followers, 208266 views (17.3x), 334 likes, 137 bookmarks (41%)
  const s1 = computeSignals(
    { views: 208266, likes: 334, bookmarks: 137, quotes: 8 },
    { followers: 12044 }
  );
  assert.equal(s1.isHighSave, true);
  assert.equal(Math.round(s1.saveRatioPct), 41);
  assert.equal(s1.isBreakout, true);
  assert.equal(formatMultiplier(s1.breakoutMult), '17.3');
  assert.equal(s1.hasQuotes, true);

  // @Vivienyxxx: 27075 followers, 26101 views (<1x), 311 likes, 116 bookmarks (37%)
  const s2 = computeSignals(
    { views: 26101, likes: 311, bookmarks: 116, quotes: 8 },
    { followers: 27075 }
  );
  assert.equal(s2.isHighSave, true);
  assert.equal(s2.isBreakout, false);

  // @meilirensh35095: 9310 followers, 1199510 views (128.8x -> "129")
  const s3 = computeSignals(
    { views: 1199510, likes: 1212, bookmarks: 295, quotes: 8 },
    { followers: 9310 }
  );
  assert.equal(s3.isHighSave, false); // 24.3% < 30%
  assert.equal(s3.isBreakout, true);
  assert.equal(formatMultiplier(s3.breakoutMult), '129');
});

test('computeSignals suppresses tiny-sample noise', () => {
  // 1 like & 1 bookmark (100%) should NOT trigger high-save
  const tinySave = computeSignals({ views: 500, likes: 1, bookmarks: 1, quotes: 0 }, { followers: 50 });
  assert.equal(tinySave.isHighSave, false);
  assert.equal(tinySave.isBreakout, false);

  // 50 followers & 5000 views should NOT trigger breakout (< 100 followers guard)
  const tinyFollowers = computeSignals({ views: 5000, likes: 10, bookmarks: 1 }, { followers: 50 });
  assert.equal(tinyFollowers.isBreakout, false);

  assert.equal(formatMultiplier(5.0), '5');
  assert.equal(formatMultiplier(12.46), '12.5');
});

test('formatTweetMarkdown prefers noteFullText, includes quoted tweet and lossless media links', () => {
  const md = formatTweetMarkdown({
    meta: { handle: 'DPIT_HQ', tweetId: '2133148342142312698' },
    rec: {
      id: '2133148342142312698',
      views: 4820,
      likes: 42,
      replies: 6,
      retweets: 8,
      quotes: 3,
      bookmarks: 19,
      createdAtMs: Date.UTC(2026, 11, 16, 10, 15, 0),
      fullText: 'Truncated preview...',
      noteFullText: 'Full untruncated long-form note text.\nLine 2 here.',
      media: [
        { type: 'photo', origUrl: 'https://pbs.twimg.com/media/abc.jpg?name=orig' },
        { type: 'video', bestMp4: 'https://video.twimg.com/hd.mp4' }
      ]
    },
    author: { name: 'DP', screenName: 'DPIT_HQ', followers: 471 },
    quotedRec: {
      id: '2133000000000000001',
      fullText: 'Original quoted post content.'
    },
    quotedAuthor: { screenName: 'quoted_user' },
    domText: 'DOM fallback text'
  });

  assert.ok(md.includes('### DP (@DPIT_HQ)'));
  assert.ok(md.includes('- **URL**: https://x.com/DPIT_HQ/status/2133148342142312698'));
  assert.ok(md.includes('- **Author Followers**: 471'));
  assert.ok(md.includes('4,820 Views'));
  assert.ok(md.includes('19 Bookmarks'));
  assert.ok(md.includes('ER 1.62%'));
  assert.ok(md.includes('Full untruncated long-form note text.\nLine 2 here.'));
  assert.ok(!md.includes('Truncated preview...'));
  assert.ok(md.includes('> **Quoted @quoted_user** (https://x.com/quoted_user/status/2133000000000000001)'));
  assert.ok(md.includes('> Original quoted post content.'));
  assert.ok(md.includes('- ![Image 1](https://pbs.twimg.com/media/abc.jpg?name=orig)'));
  assert.ok(md.includes('- [Video 2 (MP4 HD)](https://video.twimg.com/hd.mp4)'));
});

test('formatTweetMarkdown falls back gracefully to DOM text when record is minimal', () => {
  const md = formatTweetMarkdown({
    meta: { handle: 'someone', tweetId: '1234567890123' },
    rec: undefined,
    author: undefined,
    domText: 'Plain DOM text fallback'
  });
  assert.ok(md.includes('### @someone'));
  assert.ok(md.includes('Plain DOM text fallback'));
});

test('formatExactTimestamp omits current year and preserves past years', () => {
  const ts2026 = new Date(2026, 11, 16, 18, 5, 9).getTime();
  const sameYear = formatExactTimestamp(ts2026, 2026);
  assert.equal(sameYear.short, '12-16 18:05');
  assert.equal(sameYear.full, '2026-12-16 18:05:09');

  const diffYear = formatExactTimestamp(ts2026, 2027);
  assert.equal(diffYear.short, '2026-12-16 18:05');
});
