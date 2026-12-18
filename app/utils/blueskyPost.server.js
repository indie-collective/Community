// Announcing new games, events and organisations on Bluesky, from the
// Indie Collective account (#160), next to the Discord notice: a line with a
// link card (see bluesky/repo.server for the account).
// Never throws: a failed announcement is only logged.
import { openRepo } from './bluesky/repo.server';

const MAX_GRAPHEMES = 300;

// Cut to Bluesky's length, by graphemes (what it counts), with an ellipsis.
function fit(text, max) {
  const graphemes = [...new Intl.Segmenter().segment(text)].map((s) => s.segment);
  return graphemes.length <= max ? text : graphemes.slice(0, max - 1).join('') + '…';
}

/**
 * The post's record: `text`, then the link on its own line, made clickable
 * (a link facet, with UTF-8 byte offsets), and a link card.
 */
export function postRecord({ text, url, title, description }, now = new Date()) {
  const line = fit(text, MAX_GRAPHEMES - [...new Intl.Segmenter().segment(url)].length - 2);
  const full = `${line}\n\n${url}`;
  const bytes = new TextEncoder();
  const byteStart = bytes.encode(`${line}\n\n`).length;
  return {
    $type: 'app.bsky.feed.post',
    text: full,
    createdAt: now.toISOString(),
    langs: ['en'],
    facets: [
      {
        index: { byteStart, byteEnd: byteStart + bytes.encode(url).length },
        features: [{ $type: 'app.bsky.richtext.facet#link', uri: url }],
      },
    ],
    embed: {
      $type: 'app.bsky.embed.external',
      external: { uri: url, title: fit(title, 300), description: fit(description ?? '', 1000) },
    },
  };
}

/**
 * Posts an announcement from the IC account: `{ text, url, title,
 * description }`. Skipped (with a warning) when the account isn't
 * configured.
 */
export async function announceOnBluesky(post) {
  try {
    const repo = await openRepo();
    if (!repo) return;
    await repo.call('com.atproto.repo.createRecord', { collection: 'app.bsky.feed.post', record: postRecord(post) });
  } catch (error) {
    console.error('Failed to announce on Bluesky', error);
  }
}
