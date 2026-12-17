import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createEventBus } = require('../src/content/core/events.js');
const { createLRUMap, createStore } = require('../src/content/core/store.js');

test('LRUMap enforces capacity and evicts least-recently-used key', () => {
  const lru = createLRUMap(3);
  lru.upsert('1', { views: 10 }, 100);
  lru.upsert('2', { views: 20 }, 101);
  lru.upsert('3', { views: 30 }, 102);

  // Touch '1' via get() so '2' becomes the oldest
  assert.equal(lru.get('1').views, 10);
  // peek('2') must NOT refresh LRU recency
  assert.equal(lru.peek('2').views, 20);

  lru.upsert('4', { views: 40 }, 103);
  assert.equal(lru.size, 3);
  assert.equal(lru.has('2'), false);
  assert.equal(lru.has('1'), true);
  assert.equal(lru.has('3'), true);
  assert.equal(lru.has('4'), true);
});

test('LRUMap upsert preserves valid falsy values (0 and false) and timestamps', () => {
  const lru = createLRUMap(10);
  const first = lru.upsert('100', {
    views: 0,
    bookmarks: 0,
    bookmarked: false,
    possiblySensitive: false,
    source: ''
  }, 1000);

  assert.equal(first.isNew, true);
  assert.equal(first.prev, null);
  assert.equal(first.record.views, 0);
  assert.equal(first.record.bookmarks, 0);
  assert.equal(first.record.bookmarked, false);
  assert.equal(first.record.possiblySensitive, false);
  assert.equal(first.record.source, undefined);
  assert.equal(first.record.firstSeenAt, 1000);
  assert.equal(first.record.lastUpdatedAt, 1000);

  const second = lru.upsert('100', { views: 55, source: undefined }, 2000);
  assert.equal(second.isNew, false);
  assert.equal(second.prev.views, 0);
  assert.equal(second.record.views, 55);
  assert.equal(second.record.bookmarks, 0);
  assert.equal(second.record.firstSeenAt, 1000);
  assert.equal(second.record.lastUpdatedAt, 2000);
});

test('EventBus isolates listener errors and supports once/off', () => {
  const bus = createEventBus();
  const seen = [];

  bus.on('ping', () => {
    throw new Error('boom');
  });
  const unsub = bus.on('ping', (v) => seen.push(`on:${v}`));
  bus.once('ping', (v) => seen.push(`once:${v}`));

  bus.emit('ping', 1);
  bus.emit('ping', 2);
  unsub();
  bus.emit('ping', 3);

  assert.deepEqual(seen, ['on:1', 'once:1', 'on:2']);
});

test('Store links tweet authorId to user entity and exposes stats', () => {
  const store = createStore();
  store.users.upsert('999000111222', { screenName: 'DPIT_HQ', followers: 471 });
  store.tweets.upsert('2110095176618356901', { views: 1200, authorId: '999000111222' });

  const author = store.getAuthorForTweet('2110095176618356901');
  assert.equal(author.screenName, 'DPIT_HQ');
  assert.equal(author.followers, 471);
  assert.deepEqual(store.getStats(), { tweetCount: 1, userCount: 1 });
});
