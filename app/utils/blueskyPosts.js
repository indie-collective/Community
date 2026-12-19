// An organisation's latest Bluesky posts (#427): what its page keeps of what
// Bluesky answers. Pure: the fetching and storing is in blueskyNews.server.

const SHOWN = 3;
// Nothing in about six months isn't news.
const RECENT_MS = 183 * 24 * 3600000;

// The images of a post, or of one that quotes another.
const imagesOf = (embed) => embed?.images ?? embed?.media?.images ?? [];
const hasVideo = (embed) => [embed, embed?.media].some((part) => part?.$type?.startsWith('app.bsky.embed.video'));
const https = (url) => (URL.canParse(url ?? '') && new URL(url).protocol === 'https:' ? url : null);

/**
 * The posts to keep of a `getAuthorFeed` answer, newest first: none when the
 * account asks not to be shown to signed-out people. Reposts and replies are
 * left out, and any post with a label, by its author or a moderator.
 */
export function postsFrom(feed) {
  const posts = [];
  for (const { post, reason, reply } of feed ?? []) {
    // A pinned post comes first, with a reason of its own; it may also be among the rest.
    if (reply || post?.record?.reply || (reason && reason.$type !== 'app.bsky.feed.defs#reasonPin')) continue;
    if (post.author.labels?.some((label) => label.val === '!no-unauthenticated')) return [];
    if (post.labels?.length > 0 || post.record.labels?.values?.length > 0) continue;
    const [image] = imagesOf(post.embed);
    const key = post.uri.split('/').pop();
    if (posts.some((kept) => kept.key === key)) continue;
    const src = https(image?.thumb);
    const text = post.record.text?.trim() ?? '';
    const video = hasVideo(post.embed);
    // Only a link or a quote: nothing to show here.
    if (!text && !src && !video) continue;
    posts.push({
      key,
      url: `https://bsky.app/profile/${post.author.did}/post/${key}`,
      text,
      lang: post.record.langs?.length === 1 ? post.record.langs[0] : null,
      // What its author wrote can be any date; when Bluesky got it can't.
      date: [post.record.createdAt, post.indexedAt].filter(Boolean).sort()[0],
      image: src && { src, alt: image.alt ?? '', width: image.aspectRatio?.width ?? null, height: image.aspectRatio?.height ?? null },
      video,
    });
  }
  return posts.sort((a, b) => b.date.localeCompare(a.date)).slice(0, SHOWN);
}

/** The stored posts to show now: none when even the latest is old. */
export function recentPosts(posts, now = new Date()) {
  return posts?.length > 0 && now - new Date(posts[0].date) < RECENT_MS ? posts : [];
}
