// Organisations' latest Bluesky posts (#427), kept for an hour: a page shows
// what's stored, whatever its age, and refreshes it after the response, so it
// never waits for Bluesky. Stored in `kv` only: not in the change log, the
// search index or the open data.
import { claimValue, deleteValue, getValue, setValue } from '../data/kv.server';
import { inBackground } from './background.server';
import { postsFrom, recentPosts } from './blueskyPosts';

const api = () => process.env.BLUESKY_API || 'https://public.api.bsky.app';

const FRESH_MS = 3600000;
// After a failure, or while another request is at it.
const RETRY_MS = 10 * 60000;
// Posts we couldn't refresh for this long may be gone from Bluesky: stop showing them.
const KEEP_MS = 7 * 24 * 3600000;

const keyOf = (handle) => `posts:${handle}`;

// Null when the account is gone, blocked or taken down.
async function fetchPosts(handle) {
  const query = new URLSearchParams({ actor: handle, filter: 'posts_no_replies', limit: '30' });
  const response = await fetch(`${api()}/xrpc/app.bsky.feed.getAuthorFeed?${query}`, { signal: AbortSignal.timeout(8000) });
  if (response.status === 400) return null;
  if (!response.ok) throw new Error(`Bluesky answered ${response.status} for the posts of ${handle}`);
  return postsFrom((await response.json()).feed);
}

/** Reads and stores an account's posts, unless that's being done. True when it did. */
export async function refreshPosts(handle, { now = new Date() } = {}) {
  const trying = `${keyOf(handle)}:trying`;
  if (!(await claimValue(trying, { now, expiresAt: new Date(now.getTime() + RETRY_MS) }))) return false;
  const posts = await fetchPosts(handle);
  const value = JSON.stringify({ posts: posts ?? [], fetchedAt: now });
  await setValue(keyOf(handle), value, { expiresAt: new Date(now.getTime() + FRESH_MS) });
  await deleteValue(trying);
  return true;
}

/** The posts to show for a Bluesky handle, and their refresh when it's time. */
export async function latestPosts(handle, { now = new Date() } = {}) {
  if (!handle) return [];
  const stored = await getValue(keyOf(handle));
  if (!stored || stored.expires_at <= now) {
    inBackground(() => refreshPosts(handle).catch((error) => console.warn(`Reading Bluesky posts failed: ${error.message}`)));
  }
  if (!stored) return [];
  const { posts, fetchedAt } = JSON.parse(stored.value);
  return now - new Date(fetchedAt) > KEEP_MS ? [] : recentPosts(posts, now);
}
