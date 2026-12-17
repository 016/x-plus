import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createEventBus } = require('../src/content/core/events.js');
const { createStore } = require('../src/content/core/store.js');
const { createExtractor, parseSource } = require('../src/content/core/extractor.js');

test('parseSource strips HTML tags and maps known X client aliases', () => {
  assert.equal(
    parseSource('<a href="https://mobile.twitter.com" rel="nofollow">Twitter Web App</a>'),
    'Web'
  );
  assert.equal(
    parseSource('<a href="http://twitter.com/download/iphone" rel="nofollow">Twitter for iPhone</a>'),
    'iPhone'
  );
  assert.equal(parseSource('<a href="https://example.com">Custom Bot</a>'), 'Custom Bot');
  assert.equal(parseSource(''), undefined);
});

test('extracts full GraphQL tweet + user + note_tweet + best MP4 without duplicate events', () => {
  const store = createStore();
  const events = createEventBus();
  const extractor = createExtractor(store, events);

  const ingestedEvents = [];
  events.on('tweet:ingested', (e) => ingestedEvents.push(e.tweet.id));

  const graphqlPayload = {
    data: {
      tweetResult: {
        result: {
          __typename: 'Tweet',
          rest_id: '2133148342142312698',
          source: '<a href="https://mobile.twitter.com" rel="nofollow">Twitter Web App</a>',
          views: { count: '4820', state: 'EnabledWithCount' },
          edit_control: {
            edit_tweet_ids: ['2133148342142312690', '2133148342142312698']
          },
          note_tweet: {
            note_tweet_results: {
              result: {
                text: 'Full untruncated long-form note text for Markdown copy.'
              }
            }
          },
          core: {
            user_results: {
              result: {
                __typename: 'User',
                rest_id: '148392019482',
                is_blue_verified: true,
                core: {
                  screen_name: 'DPIT_HQ',
                  name: 'DP',
                  created_at: 'Tue Jun 11 08:00:00 +0000 2013'
                },
                legacy: {
                  followers_count: 471,
                  friends_count: 9,
                  statuses_count: 628
                }
              }
            }
          },
          legacy: {
            id_str: '2133148342142312698',
            user_id_str: '148392019482',
            created_at: 'Wed Dec 16 10:15:00 +0000 2026',
            full_text: 'Truncated preview...',
            bookmark_count: 19,
            bookmarked: false,
            favorite_count: 42,
            reply_count: 6,
            retweet_count: 8,
            quote_count: 3,
            lang: 'zh',
            possibly_sensitive: true,
            conversation_id_str: '2133148342142312698',
            extended_entities: {
              media: [
                {
                  type: 'video',
                  media_url_https: 'https://pbs.twimg.com/ext_tw_video_thumb/1/img/abc.jpg',
                  original_info: { width: 1920, height: 1080 },
                  video_info: {
                    duration_millis: 15200,
                    variants: [
                      { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/a.m3u8' },
                      { content_type: 'video/mp4', bitrate: 832000, url: 'https://video.twimg.com/low.mp4' },
                      { content_type: 'video/mp4', bitrate: 2176000, url: 'https://video.twimg.com/hd.mp4' }
                    ]
                  }
                }
              ]
            }
          }
        }
      }
    }
  };

  extractor.ingestPayload(graphqlPayload, { source: 'network', nowMs: 1700000000000 });

  // Deduplicated legacy pass should emit only ONCE for this tweet
  assert.deepEqual(ingestedEvents, ['2133148342142312698']);

  const tweet = store.tweets.peek('2133148342142312698');
  assert.equal(tweet.views, 4820);
  assert.equal(tweet.bookmarks, 19);
  assert.equal(tweet.bookmarked, false);
  assert.equal(tweet.likes, 42);
  assert.equal(tweet.replies, 6);
  assert.equal(tweet.retweets, 8);
  assert.equal(tweet.quotes, 3);
  assert.equal(tweet.source, 'Web');
  assert.equal(tweet.editCount, 1);
  assert.equal(tweet.possiblySensitive, true);
  assert.equal(tweet.noteFullText, 'Full untruncated long-form note text for Markdown copy.');
  assert.equal(tweet.media.length, 1);
  assert.equal(tweet.media[0].bestMp4, 'https://video.twimg.com/hd.mp4');
  assert.equal(tweet.media[0].origUrl, 'https://pbs.twimg.com/ext_tw_video_thumb/1/img/abc.jpg?name=orig');

  const user = store.getAuthorForTweet(tweet);
  assert.equal(user.screenName, 'DPIT_HQ');
  assert.equal(user.followers, 471);
  assert.equal(user.isBlueVerified, true);
  assert.ok(user.createdAtMs > 0);
});

test('unwraps TweetWithVisibilityResults and isolates Quoted Tweet metrics from outer tweet', () => {
  const store = createStore();
  const extractor = createExtractor(store);

  const payload = {
    entry: {
      __typename: 'TweetWithVisibilityResults',
      tweet: {
        __typename: 'Tweet',
        rest_id: '2133437282753409361',
        views: { count: '950' },
        legacy: {
          id_str: '2133437282753409361',
          bookmark_count: 5,
          favorite_count: 10
        },
        quoted_status_result: {
          result: {
            __typename: 'Tweet',
            rest_id: '2133000000000000001',
            views: { count: '999999' },
            legacy: {
              id_str: '2133000000000000001',
              bookmark_count: 500,
              favorite_count: 8000
            }
          }
        }
      }
    }
  };

  extractor.ingestPayload(payload);

  const outer = store.tweets.peek('2133437282753409361');
  const quoted = store.tweets.peek('2133000000000000001');

  assert.equal(outer.views, 950);
  assert.equal(outer.bookmarks, 5);
  assert.equal(outer.quotedTweetId, '2133000000000000001');

  assert.equal(quoted.views, 999999);
  assert.equal(quoted.bookmarks, 500);
});

test('handles Redux flattened entities and promoted ad tagging', () => {
  const store = createStore();
  const extractor = createExtractor(store);

  // Redux normalized state uses tweetId as map key
  extractor.ingestPayload(
    {
      entities: {
        tweets: {
          entities: {
            '2110095176618356901': {
              views: { count: 1234 },
              bookmark_count: 0,
              favorite_count: 15,
              reply_count: 4,
              retweet_count: 0,
              user: '148392019482'
            }
          }
        }
      }
    },
    { source: 'redux' }
  );

  const reduxTweet = store.tweets.peek('2110095176618356901');
  assert.equal(reduxTweet.views, 1234);
  assert.equal(reduxTweet.bookmarks, 0);
  assert.equal(reduxTweet.authorId, '148392019482');

  // Promoted entry propagation
  extractor.ingestPayload({
    entries: [
      {
        entryId: 'promoted-tweet-123',
        content: {
          itemContent: {
            promotedMetadata: { impressionId: 'imp_1' },
            tweet_results: {
              result: {
                __typename: 'Tweet',
                rest_id: '2133999999999999999',
                views: { count: '10000' },
                legacy: { id_str: '2133999999999999999', favorite_count: 12 }
              }
            }
          }
        }
      },
      {
        entryId: 'tweet-2133888888888888888',
        content: {
          itemContent: {
            tweet_results: {
              result: {
                __typename: 'Tweet',
                rest_id: '2133888888888888888',
                views: { count: '300' },
                legacy: { id_str: '2133888888888888888', favorite_count: 2 }
              }
            }
          }
        }
      }
    ]
  });

  assert.equal(store.tweets.peek('2133999999999999999').isPromoted, true);
  assert.equal(store.tweets.peek('2133888888888888888').isPromoted, undefined);
});

test('extracts user followers_count from both Redux flattened users and split GraphQL schemas', () => {
  const store = createStore();
  const extractor = createExtractor(store);

  // 1. Split GraphQL User where legacy has no followers_count, moved to relationship_counts
  extractor.ingestPayload({
    __typename: 'User',
    rest_id: '2011253849412235265',
    core: { screen_name: 'rezoundous', name: 'Tyler', created_at: 'Wed Jan 14 01:47:50 +0000 2026' },
    legacy: { description: 'bio only' },
    relationship_counts: { followers_count: 1850, following_count: 210 }
  });

  const u1 = store.users.peek('2011253849412235265');
  assert.equal(u1.followers, 1850);
  assert.equal(u1.following, 210);

  // 2. Targeted Redux entities.users payload
  extractor.ingestPayload({
    users: {
      '987654321098765432': {
        id_str: '987654321098765432',
        screen_name: 'big_account',
        name: 'Big Account',
        followers_count: 6540704,
        friends_count: 1035,
        statuses_count: 8083,
        is_blue_verified: true,
        created_at: 'Tue Jun 11 08:00:00 +0000 2013'
      }
    }
  }, { source: 'redux' });

  const u2 = store.users.peek('987654321098765432');
  assert.equal(u2.followers, 6540704);
  assert.equal(u2.following, 1035);
  assert.equal(u2.statusesCount, 8083);
  assert.equal(u2.isBlueVerified, true);
});
