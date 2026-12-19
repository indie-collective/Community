import AxeBuilder from '@axe-core/playwright';
import { eq, like } from 'drizzle-orm';

import { db, kv, organizations, retryBusy, searchText } from './db.js';
import { expect, test } from './helpers';

// #427: a studio's latest Bluesky posts on its page. A local stand-in plays
// Bluesky's API.

const DAY = 86400000;
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

let api;
let answer;
let asked;
let org;

test.beforeAll(async () => {
  const { createServer } = await import('node:http');
  api = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.endsWith('getAuthorFeed')) asked.push(url.searchParams.get('actor'));
    const { status = 200, feed = [] } = answer;
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ feed }));
  });
  await new Promise((resolve) => api.listen(3198, '127.0.0.1', resolve));
});
test.afterAll(() => new Promise((resolve) => api.close(resolve)));

test.beforeEach(async ({ page }) => {
  answer = {};
  asked = [];
  const id = Date.now() % 100000000;
  [org] = await retryBusy(() =>
    db
      .insert(organizations)
      .values({ name: `Beacon ${id}`, type: 'studio', bskyHandle: `beacon${id}.example`, searchText: searchText('beacon') })
      .returning()
  );
  await page.route('https://cdn.example/**', (route) =>
    route.fulfill({ contentType: 'image/gif', body: Buffer.from(PIXEL.split(',')[1], 'base64') })
  );
});
test.afterEach(async () => {
  await retryBusy(() => db.delete(kv).where(like(kv.key, `posts:${org.bskyHandle}%`)));
  await retryBusy(() => db.delete(organizations).where(eq(organizations.id, org.id)));
});

const post = (key, daysAgo, { record, ...more } = {}, item = {}) => {
  const date = new Date(Date.now() - daysAgo * DAY).toISOString();
  return {
    post: {
      uri: `at://did:plc:beacon/app.bsky.feed.post/${key}`,
      author: { did: 'did:plc:beacon', handle: org.bskyHandle, labels: [] },
      record: { text: `Post ${key}`, createdAt: date, langs: ['en'], ...record },
      labels: [],
      indexedAt: date,
      ...more,
    },
    ...item,
  };
};
const stored = async () => {
  const [row] = await retryBusy(() => db.select().from(kv).where(eq(kv.key, `posts:${org.bskyHandle}`)));
  return row && JSON.parse(row.value).posts;
};
const expire = () => retryBusy(() => db.update(kv).set({ expiresAt: new Date(0) }).where(eq(kv.key, `posts:${org.bskyHandle}`)));
const news = (page) => page.getByTestId('news');

test('a studio’s page shows its three latest posts, and follows what changes', async ({ page }) => {
  const image = { thumb: 'https://cdn.example/1.gif', alt: 'Un phare dans la brume', aspectRatio: { width: 4, height: 3 } };
  answer.feed = [
    post('pinned', 90, {}, { reason: { $type: 'app.bsky.feed.defs#reasonPin' } }),
    post('repost', 0, {}, { reason: { $type: 'app.bsky.feed.defs#reasonRepost' } }),
    post('labelled', 1, { labels: [{ val: 'graphic-media' }] }),
    post('three', 2, { record: { text: 'Notre démo est là !', langs: ['fr'] }, embed: { images: [image] } }),
    post('two', 3),
    post('one', 4),
  ];
  // The first visit waits for nothing; the posts come after.
  await page.goto(`/org/${org.id}`);
  await expect(news(page)).toHaveCount(0);
  await expect.poll(async () => (await stored())?.length).toBe(3);
  await page.reload();
  const items = news(page).getByRole('listitem');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('Notre démo est là !');
  await expect(items.nth(1)).toContainText('Post two');
  await expect(items.nth(2)).toContainText('Post one');
  await expect(news(page).getByRole('heading', { name: 'News' })).toBeVisible();
  await expect(news(page).getByRole('link', { name: `@${org.bskyHandle} on Bluesky` })).toHaveAttribute('href', `https://bsky.app/profile/${org.bskyHandle}`);
  await expect(items.nth(0).getByRole('link', { name: 'Posted 2 days ago' })).toHaveAttribute('href', 'https://bsky.app/profile/did:plc:beacon/post/three');
  await expect(items.nth(0).getByRole('img', { name: image.alt })).toBeVisible();
  await expect(items.nth(0).getByText('Notre démo est là !')).toHaveAttribute('lang', 'fr');
  const { violations } = await new AxeBuilder({ page }).include('[data-testid=news]').analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
  // Within the hour, Bluesky isn't asked again.
  expect(asked).toEqual([org.bskyHandle]);

  // Down: what's stored stays.
  await expire();
  answer = { status: 500 };
  await page.reload();
  await expect(items).toHaveCount(3);
  await expect.poll(() => asked.length).toBe(2);
  await page.reload();
  await expect(items).toHaveCount(3);
  // A failure isn't tried again right away.
  expect(asked).toHaveLength(2);

  // Back, with a post deleted there.
  await retryBusy(() => db.delete(kv).where(eq(kv.key, `posts:${org.bskyHandle}:trying`)));
  answer = { feed: [post('two', 3), post('one', 4)] };
  await page.reload();
  await expect.poll(async () => (await stored()).length).toBe(2);
  await page.reload();
  await expect(items).toHaveCount(2);
  await expect(page.getByText('Notre démo est là !')).toHaveCount(0);
});

for (const [what, given] of [
  ['old posts', () => ({ feed: [post('old', 200)] })],
  ['an account that opts out of signed-out views', () => ({ feed: [post('a', 1, { author: { did: 'did:plc:beacon', labels: [{ val: '!no-unauthenticated' }] } })] })],
  ['an account that is gone', () => ({ status: 400 })],
]) {
  test(`no news section with ${what}`, async ({ page }) => {
    answer = given();
    await page.goto(`/org/${org.id}`);
    await expect.poll(async () => Boolean(await stored())).toBe(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: org.name })).toBeVisible();
    await expect(news(page)).toHaveCount(0);
  });
}

test('without a Bluesky account, Bluesky isn’t asked', async ({ page }) => {
  await retryBusy(() => db.update(organizations).set({ bskyHandle: null }).where(eq(organizations.id, org.id)));
  await page.goto(`/org/${org.id}`);
  await expect(page.getByRole('heading', { level: 1, name: org.name })).toBeVisible();
  await expect(news(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});
