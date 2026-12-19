// The Bluesky account (DID) behind each organisation's handle (#426):
// handles can change hands, DIDs don't. `bskyDidHandle` is the handle it was
// looked up for, so a DID only counts while the handle is still that one,
// whichever way it was edited.
import { and, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';

import { db } from '../db/index.server.js';
import { organizations } from '../db/schema.js';
import { resolveBlueskyHandle } from '../utils/bluesky.server';

/** Whether an organisation's stored DID is its current handle's. */
export const didIsCurrent = and(
  isNotNull(organizations.bskyDid),
  eq(organizations.bskyDidHandle, organizations.bskyHandle)
);

/**
 * The DID of an organisation's Bluesky account, looked up and kept when its
 * handle changed; null without a handle, or when no account has it. Throws
 * when Bluesky can't be reached.
 */
export async function organizationDid(id) {
  const [org] = await db
    .select({ handle: organizations.bskyHandle, did: organizations.bskyDid, didHandle: organizations.bskyDidHandle })
    .from(organizations)
    .where(eq(organizations.id, id));
  if (!org?.handle) return null;
  if (org.did && org.didHandle === org.handle) return org.did;
  const did = await resolveBlueskyHandle(org.handle);
  await db
    .update(organizations)
    // Not an edit: it keeps its place in lists sorted by date.
    .set({ bskyDid: did, bskyDidHandle: org.handle, updatedAt: sql`${organizations.updatedAt}` })
    .where(and(eq(organizations.id, id), eq(organizations.bskyHandle, org.handle)));
  return did;
}

/** The hourly run: organisations whose handle hasn't been looked up, a few at a time. */
export async function lookUpMissingDids({ limit = 20 } = {}) {
  const rows = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(
      and(
        isNull(organizations.deletedAt),
        isNotNull(organizations.bskyHandle),
        sql`${organizations.bskyHandle} <> ''`,
        or(isNull(organizations.bskyDidHandle), sql`${organizations.bskyDidHandle} <> ${organizations.bskyHandle}`)
      )
    )
    // So that some that fail don't hold up the others.
    .orderBy(sql`random()`)
    .limit(limit);
  for (const { id } of rows) {
    await organizationDid(id).catch((error) => console.error(`Failed to look up the Bluesky account of ${id}: ${error.message}`));
  }
  return rows.length;
}
