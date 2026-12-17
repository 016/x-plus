(() => {
  'use strict';

  const SKIP_KEYS = new Set([
    '_owner',
    '_store',
    'stateNode',
    'return',
    'alternate',
    'child',
    'sibling',
    'dependencies',
    'updateQueue',
    'memoizedState',
    'children',
    'pendingProps'
  ]);

  const PROMOTED_PROPAGATE_KEYS = new Set([
    'content',
    'itemContent',
    'tweet_results',
    'result',
    'tweet'
  ]);

  const SOURCE_ALIAS = Object.freeze({
    'Twitter Web App': 'Web',
    'X Web App': 'Web',
    'Twitter for iPhone': 'iPhone',
    'X for iPhone': 'iPhone',
    'Twitter for Android': 'Android',
    'X for Android': 'Android',
    'Twitter for iPad': 'iPad',
    'X for iPad': 'iPad',
    'Twitter for Mac': 'Mac',
    'Twitter Media Studio': 'Studio',
    'TweetDeck': 'X Pro',
    'X Pro': 'X Pro'
  });

  const TWEET_ID_RE = /^\d{10,25}$/;
  const USER_ID_RE = /^[1-9]\d{0,24}$/;
  const HINT_KEY_RE = /^[1-9]\d{0,24}$/;

  function toNonNegativeInt(val) {
    if (val === undefined || val === null || val === '') return undefined;
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) return undefined;
    return Math.trunc(num);
  }

  function parseTimestampMs(raw) {
    if (!raw || typeof raw !== 'string') return undefined;
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : undefined;
  }

  function parseSource(html) {
    if (!html || typeof html !== 'string') return undefined;
    const text = html.replace(/<[^>]*>/g, '').trim();
    if (!text) return undefined;
    return SOURCE_ALIAS[text] || text;
  }

  function extractMedia(mediaList) {
    if (!Array.isArray(mediaList) || mediaList.length === 0) return undefined;
    return mediaList.map((m) => {
      let bestMp4 = null;
      let maxBitrate = -1;
      const variants = (m && m.video_info && Array.isArray(m.video_info.variants))
        ? m.video_info.variants
        : [];
      for (const v of variants) {
        if (v && v.content_type === 'video/mp4' && v.url) {
          const bitrate = typeof v.bitrate === 'number' ? v.bitrate : 0;
          if (bitrate >= maxBitrate) {
            maxBitrate = bitrate;
            bestMp4 = v.url;
          }
        }
      }
      return {
        type: m && m.type ? m.type : undefined,
        origUrl: m && m.media_url_https ? `${m.media_url_https}?name=orig` : undefined,
        width: m && m.original_info ? m.original_info.width : undefined,
        height: m && m.original_info ? m.original_info.height : undefined,
        durationMs: m && m.video_info ? m.video_info.duration_millis : undefined,
        bestMp4: bestMp4 || undefined
      };
    });
  }

  function unwrapEntityResult(res) {
    if (!res || typeof res !== 'object') return null;
    if (res.__typename === 'TweetWithVisibilityResults' && res.tweet && typeof res.tweet === 'object') {
      return res.tweet;
    }
    if (res.__typename === 'UserWithVisibilityResults' && res.user && typeof res.user === 'object') {
      return res.user;
    }
    if (res.tweet && typeof res.tweet === 'object' && (res.tweet.rest_id || res.tweet.legacy)) {
      return res.tweet;
    }
    if (res.user && typeof res.user === 'object' && (res.user.rest_id || res.user.legacy || res.user.core)) {
      return res.user;
    }
    return res;
  }

  function validTweetIdOf(raw) {
    if (raw === undefined || raw === null) return null;
    const str = String(raw);
    return TWEET_ID_RE.test(str) ? str : null;
  }

  function validUserIdOf(raw) {
    if (raw === undefined || raw === null) return null;
    const str = String(raw);
    return USER_ID_RE.test(str) ? str : null;
  }

  /**
   * Create an entity extractor bound to a store and optional event bus.
   * Extracts normalized tweets and users from both GraphQL responses and Redux/React Fiber trees.
   * @param {ReturnType<import('./store').createStore>} store
   * @param {ReturnType<import('./events').createEventBus>} [events]
   */
  function createExtractor(store, events) {
    function ingestPayload(root, opts = {}) {
      if (!root || typeof root !== 'object') return { tweets: 0, users: 0 };

      const maxBudget = Number(opts.maxBudget) || 150000;
      const source = opts.source || 'network';
      const nowMs = opts.nowMs || Date.now();
      const globalWin = typeof window !== 'undefined' ? window : null;
      const NodeCtor = typeof Node !== 'undefined' ? Node : null;

      const seen = new WeakSet();
      const skipSelfExtract = new WeakSet();
      const stack = [{ node: root, hintId: null, isPromoted: false }];
      let visited = 0;
      let tweetHits = 0;
      let userHits = 0;

      while (stack.length > 0 && visited < maxBudget) {
        const frame = stack.pop();
        const node = frame.node;
        if (!node || typeof node !== 'object') continue;
        if (globalWin && node === globalWin) continue;
        if (NodeCtor && node instanceof NodeCtor) continue;
        if (typeof node.$$typeof === 'symbol') continue;
        if (seen.has(node)) continue;
        seen.add(node);
        visited++;

        try {
          const isPromotedFrame = Boolean(
            frame.isPromoted ||
            node.promotedMetadata ||
            node.promoted_metadata ||
            (typeof node.entryId === 'string' && node.entryId.startsWith('promoted-tweet-'))
          );

          // Unwrap TweetWithVisibilityResults / UserWithVisibilityResults transparently
          if (node.__typename === 'TweetWithVisibilityResults' && node.tweet && typeof node.tweet === 'object') {
            stack.push({ node: node.tweet, hintId: frame.hintId, isPromoted: isPromotedFrame });
            continue;
          }
          if (node.__typename === 'UserWithVisibilityResults' && node.user && typeof node.user === 'object') {
            stack.push({ node: node.user, hintId: frame.hintId, isPromoted: false });
            continue;
          }

          if (!skipSelfExtract.has(node)) {
            const hasLegacy = Boolean(node.legacy && typeof node.legacy === 'object');
            const L = hasLegacy ? node.legacy : node;
            const rawId = node.rest_id || node.id_str || L.id_str || frame.hintId;
            const validUserId = validUserIdOf(rawId);
            const validTweetId = validTweetIdOf(rawId);

            const isUser =
              node.__typename === 'User' ||
              L.followers_count !== undefined ||
              node.followers_count !== undefined ||
              (node.relationship_counts &&
                typeof node.relationship_counts === 'object' &&
                (node.relationship_counts.followers_count !== undefined ||
                  node.relationship_counts.followers !== undefined)) ||
              (node.core && typeof node.core === 'object' && node.core.screen_name !== undefined);

            if (isUser && validUserId) {
              if (hasLegacy) skipSelfExtract.add(node.legacy);
              const createdAt = (node.core && node.core.created_at) ?? L.created_at ?? node.created_at;
              const rawFollowers =
                L.followers_count ??
                node.followers_count ??
                (node.relationship_counts &&
                  (node.relationship_counts.followers_count ?? node.relationship_counts.followers));
              const rawFollowing =
                L.friends_count ??
                node.friends_count ??
                (node.relationship_counts &&
                  (node.relationship_counts.following_count ?? node.relationship_counts.following));
              const rawStatuses =
                L.statuses_count ??
                node.statuses_count ??
                (node.profile_stats && node.profile_stats.statuses_count);
              const userPatch = {
                screenName: (node.core && node.core.screen_name) ?? L.screen_name ?? node.screen_name,
                name: (node.core && node.core.name) ?? L.name ?? node.name,
                followers: toNonNegativeInt(rawFollowers),
                following: toNonNegativeInt(rawFollowing),
                statusesCount: toNonNegativeInt(rawStatuses),
                createdAt,
                createdAtMs: parseTimestampMs(createdAt),
                isBlueVerified: typeof node.is_blue_verified === 'boolean'
                  ? node.is_blue_verified
                  : (typeof L.is_blue_verified === 'boolean' ? L.is_blue_verified : undefined),
                verifiedType: (node.verification && node.verification.verified_type) ?? L.verified_type
              };

              const res = store.users.upsert(validUserId, userPatch, nowMs);
              userHits++;
              if (events) {
                events.emit('user:ingested', {
                  user: res.record,
                  prev: res.prev,
                  isNew: res.isNew,
                  source
                });
              }
            }

            const isTweet =
              !isUser &&
              (node.__typename === 'Tweet' ||
                node.views !== undefined ||
                node.view_count_info !== undefined ||
                node.ext_views !== undefined ||
                L.bookmark_count !== undefined ||
                L.retweet_count !== undefined ||
                L.full_text !== undefined);

            if (isTweet && validTweetId) {
              if (hasLegacy) skipSelfExtract.add(node.legacy);

              const rawViews =
                (node.views && node.views.count) ??
                (node.view_count_info && node.view_count_info.count) ??
                (node.ext_views && node.ext_views.count) ??
                (L.views && L.views.count);

              const editIds =
                (node.edit_control && node.edit_control.edit_tweet_ids) ||
                (node.edit_control &&
                  node.edit_control.edit_control_initial &&
                  node.edit_control.edit_control_initial.edit_tweet_ids);

              const authorResult = unwrapEntityResult(
                node.core && node.core.user_results && node.core.user_results.result
              );
              const authorId = validUserIdOf(
                L.user_id_str ||
                (typeof node.user === 'string' ? node.user : (node.user && node.user.id_str)) ||
                (authorResult && (authorResult.rest_id || authorResult.id_str || (authorResult.legacy && authorResult.legacy.id_str)))
              );

              const rtResult = unwrapEntityResult(
                (L.retweeted_status_result && L.retweeted_status_result.result) ||
                (node.retweeted_status_result && node.retweeted_status_result.result)
              );
              const retweetedTweetId = validTweetIdOf(
                (rtResult && (rtResult.rest_id || (rtResult.legacy && rtResult.legacy.id_str))) ||
                L.retweeted_status_id_str
              );

              const qtResult = unwrapEntityResult(
                (node.quoted_status_result && node.quoted_status_result.result) ||
                (L.quoted_status_result && L.quoted_status_result.result)
              );
              const quotedTweetId = validTweetIdOf(
                (qtResult && (qtResult.rest_id || (qtResult.legacy && qtResult.legacy.id_str))) ||
                L.quoted_status_id_str
              );

              const noteFullText =
                (node.note_tweet &&
                  node.note_tweet.note_tweet_results &&
                  node.note_tweet.note_tweet_results.result &&
                  node.note_tweet.note_tweet_results.result.text) ||
                (node.note_tweet && typeof node.note_tweet.text === 'string' ? node.note_tweet.text : undefined);

              const rawSource = node.source !== undefined ? node.source : L.source;
              const createdAt = L.created_at;

              const tweetPatch = {
                views: toNonNegativeInt(rawViews),
                bookmarks: toNonNegativeInt(L.bookmark_count),
                bookmarked: typeof L.bookmarked === 'boolean' ? L.bookmarked : undefined,
                likes: toNonNegativeInt(L.favorite_count),
                replies: toNonNegativeInt(L.reply_count),
                retweets: toNonNegativeInt(L.retweet_count),
                quotes: toNonNegativeInt(L.quote_count),
                source: parseSource(rawSource),
                sourceRaw: typeof rawSource === 'string' && rawSource ? rawSource : undefined,
                createdAt,
                createdAtMs: parseTimestampMs(createdAt),
                lang: typeof L.lang === 'string' && L.lang ? L.lang : undefined,
                possiblySensitive: typeof L.possibly_sensitive === 'boolean' ? L.possibly_sensitive : undefined,
                editCount: Array.isArray(editIds) ? Math.max(0, editIds.length - 1) : undefined,
                editTweetIds: Array.isArray(editIds) && editIds.length > 0 ? editIds.map(String) : undefined,
                fullText: typeof L.full_text === 'string' && L.full_text ? L.full_text : undefined,
                noteFullText: typeof noteFullText === 'string' && noteFullText ? noteFullText : undefined,
                media: extractMedia(
                  (L.extended_entities && L.extended_entities.media) ||
                  (L.entities && L.entities.media)
                ),
                authorId: authorId || undefined,
                conversationId: validTweetIdOf(L.conversation_id_str) || undefined,
                inReplyToStatusId: validTweetIdOf(L.in_reply_to_status_id_str) || undefined,
                isRetweet: retweetedTweetId ? true : undefined,
                retweetedTweetId: retweetedTweetId || undefined,
                quotedTweetId: quotedTweetId || undefined,
                isPromoted: isPromotedFrame ? true : undefined
              };

              // Mirror retweeted original counts onto the RT wrapper id as fallback;
              // the inner original tweet is still extracted independently under its own rest_id.
              if (rtResult && typeof rtResult === 'object') {
                const rtL = rtResult.legacy && typeof rtResult.legacy === 'object' ? rtResult.legacy : rtResult;
                if (tweetPatch.views === undefined) {
                  tweetPatch.views = toNonNegativeInt(rtResult.views && rtResult.views.count);
                }
                if (tweetPatch.bookmarks === undefined) {
                  tweetPatch.bookmarks = toNonNegativeInt(rtL.bookmark_count);
                }
              }

              const res = store.tweets.upsert(validTweetId, tweetPatch, nowMs);
              tweetHits++;
              if (events) {
                events.emit('tweet:ingested', {
                  tweet: res.record,
                  prev: res.prev,
                  isNew: res.isNew,
                  source
                });
              }
            }
          }

          // Push in reverse order so LIFO stack visits entries[0] (focal tweet) before trailing replies
          if (Array.isArray(node)) {
            for (let i = node.length - 1; i >= 0; i--) {
              const item = node[i];
              if (item && typeof item === 'object') {
                stack.push({ node: item, hintId: null, isPromoted: false });
              }
            }
          } else {
            const keys = Object.keys(node);
            for (let i = keys.length - 1; i >= 0; i--) {
              const k = keys[i];
              if (SKIP_KEYS.has(k)) continue;
              const val = node[k];
              if (val && typeof val === 'object') {
                stack.push({
                  node: val,
                  hintId: HINT_KEY_RE.test(k) ? k : null,
                  isPromoted: isPromotedFrame && PROMOTED_PROPAGATE_KEYS.has(k)
                });
              }
            }
          }
        } catch (_) {
          // Swallow unexpected getter/proxy errors on host React/Redux objects
        }
      }

      return { tweets: tweetHits, users: userHits };
    }

    return { ingestPayload };
  }

  const exported = Object.freeze({
    createExtractor,
    parseSource,
    extractMedia,
    toNonNegativeInt,
    parseTimestampMs
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.extractor = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
