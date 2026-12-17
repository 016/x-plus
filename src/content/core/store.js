(() => {
  'use strict';

  /**
   * Bounded LRU entity map to prevent unbounded memory growth during long X sessions.
   * Preserves valid falsy values (0, false) while skipping undefined/null/empty strings.
   * @param {number} [limit=3000]
   */
  function createLRUMap(limit = 3000) {
    const maxEntries = Math.max(1, Number(limit) || 3000);
    const map = new Map();

    function get(key) {
      const k = String(key);
      if (!map.has(k)) return undefined;
      const val = map.get(k);
      map.delete(k);
      map.set(k, val);
      return val;
    }

    function peek(key) {
      return map.get(String(key));
    }

    function has(key) {
      return map.has(String(key));
    }

    function upsert(id, patch, nowMs = Date.now()) {
      const k = String(id);
      const existed = map.has(k);
      const prev = existed ? { ...map.get(k) } : null;
      const target = existed ? map.get(k) : { id: k, firstSeenAt: nowMs };

      if (patch && typeof patch === 'object') {
        for (const [field, value] of Object.entries(patch)) {
          if (value !== undefined && value !== null && value !== '') {
            target[field] = value;
          }
        }
      }
      target.lastUpdatedAt = nowMs;

      if (existed) map.delete(k);
      map.set(k, target);

      while (map.size > maxEntries) {
        const oldestKey = map.keys().next().value;
        map.delete(oldestKey);
      }

      return { record: target, prev, isNew: !existed };
    }

    function remove(key) {
      return map.delete(String(key));
    }

    function clear() {
      map.clear();
    }

    function entries() {
      return map.entries();
    }

    function values() {
      return map.values();
    }

    return {
      get,
      peek,
      has,
      upsert,
      delete: remove,
      clear,
      entries,
      values,
      get size() {
        return map.size;
      },
      get limit() {
        return maxEntries;
      }
    };
  }

  /**
   * Create the normalized XPlus entity store (tweets + users).
   * @param {{ tweetLimit?: number, userLimit?: number }} [opts]
   */
  function createStore(opts = {}) {
    const tweets = createLRUMap(opts.tweetLimit || 3000);
    const users = createLRUMap(opts.userLimit || 1500);

    function getAuthorForTweet(tweetOrId) {
      const tweet = typeof tweetOrId === 'string' ? tweets.peek(tweetOrId) : tweetOrId;
      if (!tweet || !tweet.authorId) return undefined;
      return users.peek(tweet.authorId);
    }

    function getStats() {
      return {
        tweetCount: tweets.size,
        userCount: users.size
      };
    }

    function clear() {
      tweets.clear();
      users.clear();
    }

    return {
      tweets,
      users,
      getAuthorForTweet,
      getStats,
      clear
    };
  }

  const exported = Object.freeze({ createLRUMap, createStore });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.store = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
