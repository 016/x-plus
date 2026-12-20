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
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return Math.trunc(raw);
    }
    if (!raw || typeof raw !== 'string') return undefined;
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : undefined;
  }

  function deref(val, src) {
    if (!val || typeof val !== 'object') return val;
    if (src && typeof val.__ref === 'string') return src[val.__ref];
    return val;
  }

  function derefList(val, src) {
    if (!val) return [];
    if (Array.isArray(val)) return val.map((item) => deref(item, src)).filter(Boolean);
    if (src && Array.isArray(val.__refs)) return val.__refs.map((id) => src[id]).filter(Boolean);
    return [];
  }

  function parseSource(html) {
    if (!html || typeof html !== 'string') return undefined;
    const text = html.replace(/<[^>]*>/g, '').trim();
    if (!text) return undefined;
    return SOURCE_ALIAS[text] || text;
  }

  function extractMedia(mediaList, relaySrc) {
    const list = relaySrc ? derefList(mediaList, relaySrc) : mediaList;
    if (!Array.isArray(list) || list.length === 0) return undefined;
    return list.map((rawItem) => {
      const m = relaySrc ? deref(rawItem, relaySrc) : rawItem;
      let bestMp4 = null;
      let maxBitrate = -1;
      const videoInfo = m ? deref(m.video_info, relaySrc) : null;
      const origInfo = m ? deref(m.original_info, relaySrc) : null;
      const variants = videoInfo ? derefList(videoInfo.variants, relaySrc) : [];
      for (const rawV of variants) {
        const v = relaySrc ? deref(rawV, relaySrc) : rawV;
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
        width: origInfo ? origInfo.width : undefined,
        height: origInfo ? origInfo.height : undefined,
        durationMs: videoInfo ? videoInfo.duration_millis : undefined,
        bestMp4: bestMp4 || undefined
      };
    });
  }

  function unwrapEntityResult(res, relaySrc) {
    const obj = relaySrc ? deref(res, relaySrc) : res;
    if (!obj || typeof obj !== 'object') return null;
    if (obj.__typename === 'TweetWithVisibilityResults') {
      const inner = relaySrc ? deref(obj.tweet, relaySrc) : obj.tweet;
      if (inner && typeof inner === 'object') return inner;
    }
    if (obj.__typename === 'UserWithVisibilityResults') {
      const inner = relaySrc ? deref(obj.user, relaySrc) : obj.user;
      if (inner && typeof inner === 'object') return inner;
    }
    const innerTweet = relaySrc ? deref(obj.tweet, relaySrc) : obj.tweet;
    if (innerTweet && typeof innerTweet === 'object' && (innerTweet.rest_id || innerTweet.legacy || innerTweet.counts)) {
      return innerTweet;
    }
    const innerUser = relaySrc ? deref(obj.user, relaySrc) : obj.user;
    if (innerUser && typeof innerUser === 'object' && (innerUser.rest_id || innerUser.legacy || innerUser.core)) {
      return innerUser;
    }
    return obj;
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
              const createdAtMs =
                parseTimestampMs(node.core && node.core.created_at_ms) ??
                parseTimestampMs(createdAt);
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
                (node.tweet_counts && node.tweet_counts.tweets) ??
                (node.profile_stats && node.profile_stats.statuses_count);
              const ver = node.verification && typeof node.verification === 'object' ? node.verification : null;
              const isBlueVerified = typeof node.is_blue_verified === 'boolean'
                ? node.is_blue_verified
                : (ver && typeof ver.is_blue_verified === 'boolean'
                    ? ver.is_blue_verified
                    : (typeof L.is_blue_verified === 'boolean' ? L.is_blue_verified : undefined));
              const userPatch = {
                screenName: (node.core && node.core.screen_name) ?? L.screen_name ?? node.screen_name,
                name: (node.core && node.core.name) ?? L.name ?? node.name,
                followers: toNonNegativeInt(rawFollowers),
                following: toNonNegativeInt(rawFollowing),
                statusesCount: toNonNegativeInt(rawStatuses),
                createdAt,
                createdAtMs,
                isBlueVerified,
                verifiedType: (ver && ver.verified_type) ?? L.verified_type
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

            const hasCounts = Boolean(node.counts && typeof node.counts === 'object');
            const hasDetails = Boolean(node.details && typeof node.details === 'object');
            const hasPerspective = Boolean(node.perspective && typeof node.perspective === 'object');

            const isTweet =
              !isUser &&
              (node.__typename === 'Tweet' ||
                node.views !== undefined ||
                node.view_count_info !== undefined ||
                node.ext_views !== undefined ||
                hasCounts ||
                (hasDetails && (node.details.full_text !== undefined || node.details.created_at_ms !== undefined)) ||
                L.bookmark_count !== undefined ||
                L.retweet_count !== undefined ||
                L.full_text !== undefined);

            if (isTweet && validTweetId) {
              if (hasLegacy) skipSelfExtract.add(node.legacy);

              const C = hasCounts ? node.counts : {};
              const D = hasDetails ? node.details : {};
              const P = hasPerspective ? node.perspective : {};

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
                (L.retweeted_status_results && L.retweeted_status_results.result) ||
                (node.retweeted_status_result && node.retweeted_status_result.result) ||
                (node.retweeted_status_results && node.retweeted_status_results.result)
              );
              const retweetedTweetId = validTweetIdOf(
                (rtResult && (rtResult.rest_id || (rtResult.legacy && rtResult.legacy.id_str))) ||
                L.retweeted_status_id_str
              );

              const qtResult = unwrapEntityResult(
                (node.quoted_status_result && node.quoted_status_result.result) ||
                (node.quoted_tweet_results && node.quoted_tweet_results.result) ||
                (L.quoted_status_result && L.quoted_status_result.result) ||
                (L.quoted_tweet_results && L.quoted_tweet_results.result)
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
              const createdAtMs =
                parseTimestampMs(D.created_at_ms) ??
                parseTimestampMs(createdAt);
              const fullText =
                (typeof D.full_text === 'string' && D.full_text) ||
                (typeof L.full_text === 'string' && L.full_text) ||
                undefined;
              const bookmarked =
                typeof P.bookmarked === 'boolean'
                  ? P.bookmarked
                  : (typeof L.bookmarked === 'boolean' ? L.bookmarked : undefined);

              const tweetPatch = {
                views: toNonNegativeInt(rawViews),
                bookmarks: toNonNegativeInt(C.bookmark_count ?? L.bookmark_count),
                bookmarked,
                likes: toNonNegativeInt(C.favorite_count ?? L.favorite_count),
                replies: toNonNegativeInt(C.reply_count ?? L.reply_count),
                retweets: toNonNegativeInt(C.retweet_count ?? L.retweet_count),
                quotes: toNonNegativeInt(C.quote_count ?? L.quote_count),
                source: parseSource(rawSource),
                sourceRaw: typeof rawSource === 'string' && rawSource ? rawSource : undefined,
                createdAt,
                createdAtMs,
                lang: typeof L.lang === 'string' && L.lang ? L.lang : undefined,
                possiblySensitive: typeof L.possibly_sensitive === 'boolean' ? L.possibly_sensitive : undefined,
                editCount: Array.isArray(editIds) ? Math.max(0, editIds.length - 1) : undefined,
                editTweetIds: Array.isArray(editIds) && editIds.length > 0 ? editIds.map(String) : undefined,
                fullText,
                noteFullText: typeof noteFullText === 'string' && noteFullText ? noteFullText : undefined,
                media: extractMedia(
                  node.media_entities2 ||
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
                const rtC = rtResult.counts && typeof rtResult.counts === 'object' ? rtResult.counts : {};
                if (tweetPatch.views === undefined) {
                  tweetPatch.views = toNonNegativeInt(rtResult.views && rtResult.views.count);
                }
                if (tweetPatch.bookmarks === undefined) {
                  tweetPatch.bookmarks = toNonNegativeInt(rtC.bookmark_count ?? rtL.bookmark_count);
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

    /**
     * O(N) Relay Store unpacker for x-web (XDS + Relay).
     * Pass 1 ingests all User records so follower counts & 180-day account age are immediately ready.
     * Pass 2 ingests all Tweet records using deref/derefList across Relay __ref/__refs pointers.
     * @param {Record<string, any>} src - Output of `relayStore.getSource().toJSON()`
     * @param {{ source?: string, nowMs?: number }} [opts]
     */
    function ingestRelaySource(src, opts = {}) {
      if (!src || typeof src !== 'object') return { tweets: 0, users: 0 };

      const source = opts.source || 'relay';
      const nowMs = opts.nowMs || Date.now();
      const records = Object.values(src);
      const seenUserIds = new Set();
      const seenTweetIds = new Set();
      let userHits = 0;
      let tweetHits = 0;

      // Pass 1: Ingest all User records
      for (const rawRec of records) {
        if (!rawRec || typeof rawRec !== 'object') continue;
        const rec =
          rawRec.__typename === 'UserWithVisibilityResults'
            ? deref(rawRec.user, src)
            : rawRec;
        if (!rec || rec.__typename !== 'User') continue;
        const uid = validUserIdOf(rec.rest_id);
        if (!uid || seenUserIds.has(uid)) continue;
        seenUserIds.add(uid);

        const core = deref(rec.core, src) || {};
        const legacy = deref(rec.legacy, src) || {};
        const rel = deref(rec.relationship_counts, src) || {};
        const tCounts = deref(rec.tweet_counts, src) || {};
        const ver = deref(rec.verification, src) || {};

        const createdAt = core.created_at ?? legacy.created_at;
        const createdAtMs =
          parseTimestampMs(core.created_at_ms) ??
          parseTimestampMs(createdAt);

        const isBlueVerified =
          typeof ver.is_blue_verified === 'boolean'
            ? ver.is_blue_verified
            : (typeof rec.is_blue_verified === 'boolean'
                ? rec.is_blue_verified
                : (typeof legacy.is_blue_verified === 'boolean' ? legacy.is_blue_verified : undefined));

        const userPatch = {
          screenName: core.screen_name ?? legacy.screen_name,
          name: core.name ?? legacy.name,
          followers: toNonNegativeInt(rel.followers ?? rel.followers_count ?? legacy.followers_count),
          following: toNonNegativeInt(rel.following ?? rel.following_count ?? legacy.friends_count),
          statusesCount: toNonNegativeInt(tCounts.tweets ?? legacy.statuses_count),
          createdAt,
          createdAtMs,
          isBlueVerified,
          verifiedType: ver.verified_type ?? legacy.verified_type
        };

        const res = store.users.upsert(uid, userPatch, nowMs);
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

      // Pass 2: Ingest all Tweet records
      for (const rawRec of records) {
        if (!rawRec || typeof rawRec !== 'object') continue;
        const rec =
          rawRec.__typename === 'TweetWithVisibilityResults'
            ? deref(rawRec.tweet, src)
            : rawRec;
        if (!rec || rec.__typename !== 'Tweet') continue;
        const tid = validTweetIdOf(rec.rest_id);
        if (!tid || seenTweetIds.has(tid)) continue;
        seenTweetIds.add(tid);

        const counts = deref(rec.counts, src) || {};
        const viewsObj = deref(rec.views, src) || {};
        const details = deref(rec.details, src) || {};
        const legacy = deref(rec.legacy, src) || {};
        const persp = deref(rec.perspective, src) || {};
        const editCtrl = deref(rec.edit_control, src) || {};
        const editInitial = deref(editCtrl.edit_control_initial, src);
        const editIds =
          (Array.isArray(editCtrl.edit_tweet_ids) && editCtrl.edit_tweet_ids) ||
          (editInitial && Array.isArray(editInitial.edit_tweet_ids) && editInitial.edit_tweet_ids) ||
          null;

        // Author ID
        const core = deref(rec.core, src);
        const userResults = deref(core && core.user_results, src);
        const userObj = unwrapEntityResult(userResults && userResults.result, src);
        const authorId = validUserIdOf(
          (userObj && userObj.rest_id) ||
          (userResults && userResults.rest_id) ||
          legacy.user_id_str
        );

        // Unfolded NoteTweet long text
        const noteWrap = deref(rec.note_tweet, src);
        const noteRes = deref(noteWrap && noteWrap.note_tweet_results, src);
        const noteObj = deref(noteRes && noteRes.result, src);
        const noteFullText =
          (noteObj && typeof noteObj.text === 'string' && noteObj.text) ||
          (noteWrap && typeof noteWrap.text === 'string' && noteWrap.text) ||
          undefined;

        // Retweeted original tweet (supports plural retweeted_status_results & singular fallback)
        const rtWrap =
          deref(legacy.retweeted_status_results, src) ||
          deref(legacy.retweeted_status_result, src) ||
          deref(rec.retweeted_status_results, src) ||
          deref(rec.retweeted_status_result, src);
        const rtObj = unwrapEntityResult(rtWrap && rtWrap.result, src);
        const retweetedTweetId = validTweetIdOf(
          (rtObj && rtObj.rest_id) || legacy.retweeted_status_id_str
        );

        // Quoted tweet (supports quoted_tweet_results & quoted_status_result)
        const qtWrap =
          deref(rec.quoted_tweet_results, src) ||
          deref(rec.quoted_status_result, src) ||
          deref(legacy.quoted_tweet_results, src) ||
          deref(legacy.quoted_status_result, src);
        const qtObj = unwrapEntityResult(qtWrap && qtWrap.result, src);
        const quotedTweetId = validTweetIdOf(
          (qtObj && qtObj.rest_id) || legacy.quoted_status_id_str
        );

        // Media entities (prefer media_entities2, fall back to legacy extended_entities)
        const legacyExt = deref(legacy.extended_entities, src);
        const legacyEnt = deref(legacy.entities, src);
        const media =
          extractMedia(rec.media_entities2, src) ||
          extractMedia(legacyExt && legacyExt.media, src) ||
          extractMedia(legacyEnt && legacyEnt.media, src);

        const rawSource = rec.source !== undefined ? rec.source : legacy.source;
        const createdAt = legacy.created_at;
        const createdAtMs =
          parseTimestampMs(details.created_at_ms) ??
          parseTimestampMs(createdAt);
        const fullText =
          (typeof details.full_text === 'string' && details.full_text) ||
          (typeof legacy.full_text === 'string' && legacy.full_text) ||
          undefined;
        const bookmarked =
          typeof persp.bookmarked === 'boolean'
            ? persp.bookmarked
            : (typeof legacy.bookmarked === 'boolean' ? legacy.bookmarked : undefined);
        const isPromoted = Boolean(rec.promotedMetadata || rec.promoted_metadata || rawRec.promotedMetadata || rawRec.promoted_metadata);

        const tweetPatch = {
          views: toNonNegativeInt(viewsObj.count),
          bookmarks: toNonNegativeInt(counts.bookmark_count ?? legacy.bookmark_count),
          bookmarked,
          likes: toNonNegativeInt(counts.favorite_count ?? legacy.favorite_count),
          replies: toNonNegativeInt(counts.reply_count ?? legacy.reply_count),
          retweets: toNonNegativeInt(counts.retweet_count ?? legacy.retweet_count),
          quotes: toNonNegativeInt(counts.quote_count ?? legacy.quote_count),
          source: parseSource(rawSource),
          sourceRaw: typeof rawSource === 'string' && rawSource ? rawSource : undefined,
          createdAt,
          createdAtMs,
          lang: typeof legacy.lang === 'string' && legacy.lang ? legacy.lang : undefined,
          possiblySensitive: typeof legacy.possibly_sensitive === 'boolean' ? legacy.possibly_sensitive : undefined,
          editCount: Array.isArray(editIds) ? Math.max(0, editIds.length - 1) : undefined,
          editTweetIds: Array.isArray(editIds) && editIds.length > 0 ? editIds.map(String) : undefined,
          fullText,
          noteFullText,
          media,
          authorId: authorId || undefined,
          conversationId: validTweetIdOf(legacy.conversation_id_str) || undefined,
          inReplyToStatusId: validTweetIdOf(legacy.in_reply_to_status_id_str) || undefined,
          isRetweet: retweetedTweetId ? true : undefined,
          retweetedTweetId: retweetedTweetId || undefined,
          quotedTweetId: quotedTweetId || undefined,
          isPromoted: isPromoted ? true : undefined
        };

        // Mirror retweeted original counts onto RT wrapper id as fallback
        if (rtObj && typeof rtObj === 'object') {
          const rtCounts = deref(rtObj.counts, src) || {};
          const rtViews = deref(rtObj.views, src) || {};
          const rtLegacy = deref(rtObj.legacy, src) || {};
          if (tweetPatch.views === undefined) {
            tweetPatch.views = toNonNegativeInt(rtViews.count);
          }
          if (tweetPatch.bookmarks === undefined) {
            tweetPatch.bookmarks = toNonNegativeInt(rtCounts.bookmark_count ?? rtLegacy.bookmark_count);
          }
        }

        const res = store.tweets.upsert(tid, tweetPatch, nowMs);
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

      return { tweets: tweetHits, users: userHits };
    }

    return { ingestPayload, ingestRelaySource };
  }

  const exported = Object.freeze({
    createExtractor,
    deref,
    derefList,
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
