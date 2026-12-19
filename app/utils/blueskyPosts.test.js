import { describe, expect, it } from 'vitest';

import { postsFrom, recentPosts } from './blueskyPosts';

const item = (key, date, { record, embed, labels = [], author, reason, reply } = {}) => ({
  post: {
    uri: `at://did:plc:studio/app.bsky.feed.post/${key}`,
    author: { did: 'did:plc:studio', handle: 'studio.example', labels: [], ...author },
    record: { text: `Post ${key}`, createdAt: date, langs: ['fr'], ...record },
    embed,
    labels,
    indexedAt: date,
  },
  reason,
  reply,
});
const keys = (feed) => postsFrom(feed).map(({ key }) => key);

describe('postsFrom', () => {
  it('keeps the three latest, a pinned one in its place and once', () => {
    const pin = { $type: 'app.bsky.feed.defs#reasonPin' };
    const feed = [
      item('old', '2026-01-01T00:00:00.000Z', { reason: pin }),
      item('d', '2026-12-04T00:00:00.000Z'),
      item('c', '2026-12-03T00:00:00.000Z'),
      item('b', '2026-12-02T00:00:00.000Z'),
      item('old', '2026-01-01T00:00:00.000Z'),
    ];
    expect(keys(feed)).toEqual(['d', 'c', 'b']);
    expect(keys([feed[0], feed[4]])).toEqual(['old']);
  });

  it('leaves out reposts, replies, labelled posts and empty ones', () => {
    const date = '2026-12-01T00:00:00.000Z';
    expect(
      keys([
        item('repost', date, { reason: { $type: 'app.bsky.feed.defs#reasonRepost' } }),
        item('reply', date, { record: { reply: {} } }),
        item('moderated', date, { labels: [{ val: 'graphic-media' }] }),
        item('selfLabelled', date, { record: { labels: { values: [{ val: 'porn' }] } } }),
        item('quote', date, { record: { text: '' } }),
        item('fine', date),
      ])
    ).toEqual(['fine']);
  });

  it('shows nothing of an account that opts out of signed-out views', () => {
    expect(keys([item('a', '2026-12-01T00:00:00.000Z', { author: { labels: [{ val: '!no-unauthenticated' }] } })])).toEqual([]);
  });

  it('keeps the first image with its alt text, also beside a quoted post, and only over https', () => {
    const images = [{ thumb: 'https://cdn.example/1.jpg', alt: 'A garden', aspectRatio: { width: 4, height: 3 } }, { thumb: 'https://cdn.example/2.jpg' }];
    const date = '2026-12-01T00:00:00.000Z';
    const image = { src: 'https://cdn.example/1.jpg', alt: 'A garden', width: 4, height: 3 };
    expect(postsFrom([item('a', date, { embed: { images } })])[0]).toMatchObject({ image, lang: 'fr', video: false });
    expect(postsFrom([item('a', date, { embed: { media: { images } } })])[0]).toMatchObject({ image });
    expect(postsFrom([item('a', date, { embed: { images: [{ thumb: 'javascript:alert(1)' }] } })])[0].image).toBeNull();
    expect(postsFrom([item('a', date, { embed: { $type: 'app.bsky.embed.video#view' } })])[0].video).toBe(true);
  });

  it('believes when Bluesky got a post over a date in the future', () => {
    const feed = [item('a', '2026-12-01T00:00:00.000Z', { record: { createdAt: '2099-01-01T00:00:00.000Z' } })];
    expect(postsFrom(feed)[0].date).toBe('2026-12-01T00:00:00.000Z');
  });
});

it('shows nothing when the latest is over six months old', () => {
  const posts = [{ date: '2026-06-01T00:00:00.000Z' }];
  expect(recentPosts(posts, new Date('2026-11-01'))).toEqual(posts);
  expect(recentPosts(posts, new Date('2027-01-01'))).toEqual([]);
  expect(recentPosts(null)).toEqual([]);
  expect(recentPosts([])).toEqual([]);
});
