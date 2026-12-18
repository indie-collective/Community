// Publishing our events as AT Protocol records on the Indie Collective
// account (#429), and keeping them up to date: from the hourly Cron Trigger,
// never while someone saves, so every way an event changes is covered (edits,
// imports, undos, merges) and an unreachable server never blocks an edit.
//
// Paused until an admin starts it (/admin/event-records): these are public.
import { and, eq, gte, inArray, isNull, or } from 'drizzle-orm';

import { db } from '../db/index.server.js';
import { eventRecords, events } from '../db/schema.js';
import { hasAccount, openRepo } from '../utils/bluesky/repo.server';
import { EVENT_COLLECTION, eventRecord, newRecordKey, recordHash } from '../utils/eventRecord';
import { toOrigin } from '../utils/origin.server';
import { eventPath } from '../utils/slug';
import { getValue, setValue } from './kv.server';
import { VENUE_WITH } from './shapes.server';

const SWITCH = 'event-records:state';
const ACCOUNT_ERROR = 'event-records:error';

// The address in records is the site's, whoever runs this: never a
// request's, or records would change back and forth.
const siteOrigin = () => toOrigin(process.env.BASE_URL) || 'https://community.indieco.xyz';

/** Whether an admin started publishing. */
export const isPublishing = async () => (await getValue(SWITCH))?.value === 'on';

/** Starts or pauses publishing. What's published stays. */
export const setPublishing = (on) => setValue(SWITCH, on ? 'on' : 'paused');

// Every event that has or should have a record, and what to do about it:
// 'create', 'update', 'delete', or null when it's up to date. Upcoming events
// get one; past ones keep theirs.
async function plan(now) {
  const published = await db.select().from(eventRecords);
  const byEvent = new Map(published.map((row) => [row.eventId, row]));
  const upcoming = gte(events.endsAt, now);
  const rows = await db.query.events.findMany({
    where: and(
      isNull(events.deletedAt),
      published.length > 0 ? or(upcoming, inArray(events.id, db.select({ id: eventRecords.eventId }).from(eventRecords))) : upcoming
    ),
    with: {
      venue: VENUE_WITH,
      organizations: { with: { organization: { columns: { name: true, deletedAt: true } } } },
    },
  });

  const items = await Promise.all(
    rows.map(async ({ organizations, ...row }) => {
      const hosts = organizations
        .map(({ organization }) => organization)
        .filter((organization) => organization && !organization.deletedAt)
        .map(({ name }) => name)
        .sort();
      const record = eventRecord({ ...row, hosts }, { url: `${siteOrigin()}${eventPath(row)}` });
      const hash = await recordHash(record);
      const known = byEvent.get(row.id);
      const action = !known?.hash ? 'create' : known.hash === hash ? null : 'update';
      return { eventId: row.id, name: row.name, path: eventPath(row), startsAt: row.startsAt, known, record, hash, action };
    })
  );
  // Deleted, or merged into another.
  const live = new Set(rows.map((row) => row.id));
  for (const known of published.filter((row) => !live.has(row.eventId))) {
    items.push({ eventId: known.eventId, name: null, path: null, startsAt: null, known, action: 'delete' });
  }
  return items;
}

// What's wrong in public first, then new events, the soonest first; what
// failed last time goes after the rest, so it doesn't hold them up.
const inOrder = (items) =>
  items
    .filter((item) => item.action)
    .sort(
      (a, b) =>
        Boolean(a.known?.error) - Boolean(b.known?.error) ||
        (a.action === 'create') - (b.action === 'create') ||
        (a.startsAt ?? 0) - (b.startsAt ?? 0)
    );

async function apply(repo, { eventId, known, record, hash, action }, now) {
  if (action === 'delete') {
    // Never written: nothing to delete there (deleting is fine either way).
    await repo.call('com.atproto.repo.deleteRecord', { collection: EVENT_COLLECTION, rkey: known.rkey });
    await db.delete(eventRecords).where(eq(eventRecords.eventId, eventId));
    return;
  }
  // The key is kept before writing: a run that stops half-way writes the
  // same record the next time, not a second one.
  let rkey = known?.rkey;
  if (!rkey) {
    await db.insert(eventRecords).values({ eventId, rkey: newRecordKey() }).onConflictDoNothing();
    [{ rkey }] = await db.select({ rkey: eventRecords.rkey }).from(eventRecords).where(eq(eventRecords.eventId, eventId));
  }
  const { uri, cid } = await repo.call('com.atproto.repo.putRecord', { collection: EVENT_COLLECTION, rkey, record });
  await db.update(eventRecords).set({ uri, cid, hash, error: null, publishedAt: now }).where(eq(eventRecords.eventId, eventId));
}

/**
 * Publishes, updates and deletes records, at most `limit`. Does nothing while
 * paused, or without the account. Never throws: failures are kept, for the
 * admin page, and tried again the next time.
 *
 * @returns {Promise<{ done: number, failed: number, left: number }>}
 */
export async function syncEventRecords({ limit = 5, now = new Date() } = {}) {
  const result = { done: 0, failed: 0, left: 0 };
  if (!hasAccount() || !(await isPublishing())) return result;
  const todo = inOrder(await plan(now));
  result.left = todo.length;
  if (todo.length === 0) return result;

  let repo;
  try {
    repo = await openRepo();
    await setValue(ACCOUNT_ERROR, '');
  } catch (error) {
    console.error('Failed to sign in to publish events', error);
    await setValue(ACCOUNT_ERROR, String(error.message).slice(0, 500));
    return result;
  }
  for (const item of todo.slice(0, limit)) {
    try {
      await apply(repo, item, now);
      result.done += 1;
      result.left -= 1;
    } catch (error) {
      console.error(`Failed to ${item.action} the record of event ${item.eventId}`, error);
      result.failed += 1;
      await db
        .update(eventRecords)
        .set({ error: String(error.message).slice(0, 500) })
        .where(eq(eventRecords.eventId, item.eventId));
      // A refused record is its own problem; anything else (the server's
      // down, too many requests) would fail for the next ones too.
      if (error.status !== 400) break;
    }
  }
  return result;
}

/** For the admin page: whether it's on, and each event's record. */
export async function eventRecordsStatus(now = new Date()) {
  const [items, publishing, accountError] = await Promise.all([plan(now), isPublishing(), getValue(ACCOUNT_ERROR)]);
  const todo = inOrder(items);
  return {
    configured: hasAccount(),
    publishing,
    account_error: accountError?.value || null,
    waiting: todo.length,
    records: [...todo, ...items.filter((item) => !item.action).sort((a, b) => a.startsAt - b.startsAt)].map((item) => ({
      event_id: item.eventId,
      name: item.name,
      path: item.path,
      starts_at: item.startsAt,
      action: item.action,
      uri: item.known?.uri ?? null,
      error: item.known?.error ?? null,
      published_at: item.known?.publishedAt ?? null,
    })),
  };
}
