// Records' pages elsewhere (#338): kept apart from the records, read again
// every week, and compared with them, to suggest changes an admin accepts or
// rejects (#425, data/suggestions.server). Reading never changes a record.
import { and, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';

import { db } from '../db/index.server.js';
import { events, games, organizations, sources, sourceStops, suggestions } from '../db/schema.js';
import { eventPath, gamePath, orgPath } from '../utils/slug';
import { readSource } from '../utils/sourceFetch.server';
import { detectSource } from '../utils/sources';
import { suggestChanges } from './suggestions.server';
import { findVenueNamed } from './venues.server';

const RECORDS = {
  game: { table: games, path: gamePath },
  organization: { table: organizations, path: orgPath },
  event: { table: events, path: eventPath },
};

const STALE = 7 * 86400000;
const RUNNING = 10 * 60000;

/**
 * What a link says about a record of `kind`, for its add form: `{ source,
 * url, fields }`; `fields` null when it says nothing. Throws when the link
 * isn't one, or can't be read.
 */
export async function prefillFrom(kind, link) {
  const detected = detectSource(link);
  if (!detected) throw new Error("That isn't a link.");
  const fields = await readSource(kind, detected);
  // #390: the venue we already know by that name.
  if (kind === 'event' && fields?.place?.name) {
    const venue = await findVenueNamed(fields.place.name, {
      city: fields.place.city,
      countryCode: fields.place.country_code,
    });
    if (venue) fields.venue = venue;
  }
  return { source: detected.source, url: detected.url, fields };
}

/** Links a record to one of its pages elsewhere (already linked is fine). */
export async function addSource(kind, recordId, link) {
  const detected = detectSource(link);
  if (!detected || !RECORDS[kind]) return;
  await db
    .insert(sources)
    .values({ recordType: kind, recordId, source: detected.source, url: detected.url })
    .onConflictDoNothing();
}

/** A record's sources, for its page: `{ source, url, filled }`. */
export async function listRecordSources(kind, recordId) {
  const rows = await db
    .select({ source: sources.source, url: sources.url, filled: sources.filled })
    .from(sources)
    .where(and(eq(sources.recordType, kind), eq(sources.recordId, recordId)));
  return rows;
}

// Every record with a website gets it as a source: what it links to is its
// own page (certain matches only, #338). Not those with one already, even
// removed (#425).
async function linkWebsites(limit) {
  let linked = 0;
  for (const [kind, { table }] of Object.entries(RECORDS)) {
    const rows = await db
      .select({ id: table.id, site: table.site })
      .from(table)
      .where(
        and(
          isNull(table.deletedAt),
          isNotNull(table.site),
          sql`${table.site} <> ''`,
          sql`not exists (select 1 from ${sources} where ${sources.recordType} = ${kind} and ${sources.recordId} = ${table.id})`,
          notStopped(kind, table.id)
        )
      )
      .limit(limit - linked);
    for (const row of rows) {
      await addSource(kind, row.id, row.site);
      linked += 1;
    }
    if (linked >= limit) break;
  }
  return linked;
}

// Not a source whose record an admin stopped (#425).
const notStopped = (kind, recordId) =>
  sql`not exists (select 1 from ${sourceStops} where ${sourceStops.recordType} = ${kind} and ${sourceStops.recordId} = ${recordId})`;

/**
 * Reads the stalest sources again (never read first, then those over a
 * week old), at most `limit`, or `only` some now: one record's (`{ kind, id }`)
 * or one (`{ sourceId }`). Suggests what they'd change in their records.
 *
 * @returns {Promise<{ linked: number, read: number, suggested: number }>}
 */
export async function refreshSources({ limit = 10, now = new Date(), only = null } = {}) {
  // One record's: its website linked first.
  if (only?.kind) {
    const { table } = RECORDS[only.kind];
    const [record] = await db
      .select({ site: table.site })
      .from(table)
      .where(and(eq(table.id, only.id), notStopped(only.kind, table.id)));
    if (record?.site) await addSource(only.kind, only.id, record.site);
  }
  const linked = only ? 0 : await linkWebsites(limit);
  let which;
  if (only?.sourceId) which = eq(sources.id, only.sourceId);
  else if (only) which = and(eq(sources.recordType, only.kind), eq(sources.recordId, only.id));
  else {
    which = and(
      or(isNull(sources.fetchedAt), lt(sources.fetchedAt, new Date(now.getTime() - STALE))),
      or(isNull(sources.refreshStartedAt), lt(sources.refreshStartedAt, new Date(now.getTime() - RUNNING)))
    );
  }
  const due = await db
    .select()
    .from(sources)
    .where(and(which, isNull(sources.removedAt), notStopped(sources.recordType, sources.recordId)))
    .orderBy(sql`${sources.fetchedAt} is not null`, sources.fetchedAt)
    .limit(limit);
  if (due.length === 0) return { linked, read: 0, suggested: 0 };
  await db.update(sources).set({ refreshStartedAt: now }).where(inArray(sources.id, due.map((row) => row.id)));

  let suggested = 0;
  for (const row of due) {
    let fields = null;
    let error = null;
    try {
      fields = await readSource(row.recordType, detectSource(row.url));
    } catch (err) {
      error = String(err.message ?? err).slice(0, 500);
    }
    await db.update(sources).set({ data: fields, error, fetchedAt: now, refreshStartedAt: null }).where(eq(sources.id, row.id));
    // Unreachable for now: what it said last time still stands.
    if (!error) suggested += await suggestChanges(row, fields);
  }
  return { linked, read: due.length, suggested };
}

// ---------------------------------------------------------------------------
// Admins' say over what's read (#425)

const dropWaiting = (where) => db.delete(suggestions).where(and(eq(suggestions.status, 'pending'), where));

/** Stops reading a record's sources, and drops what they suggest. */
export async function stopUpdates(kind, recordId, { personId }) {
  if (!RECORDS[kind]) return;
  await db.batch([
    db.insert(sourceStops).values({ recordType: kind, recordId, personId }).onConflictDoNothing(),
    dropWaiting(and(eq(suggestions.recordType, kind), eq(suggestions.recordId, recordId))),
  ]);
}

/** Reads a record's sources again, from the next run. */
export async function resumeUpdates(kind, recordId) {
  await db.batch([
    db.delete(sourceStops).where(and(eq(sourceStops.recordType, kind), eq(sourceStops.recordId, recordId))),
    db.update(sources).set({ fetchedAt: null }).where(and(eq(sources.recordType, kind), eq(sources.recordId, recordId))),
  ]);
}

/** Records whose updates are stopped, latest first: `{ kind, id, name, path, stopped_at }`. */
export async function listStoppedRecords() {
  const rows = await Promise.all(
    Object.entries(RECORDS).map(async ([kind, { table, path }]) => {
      const found = await db
        .select({ id: table.id, name: table.name, slug: table.slug, stoppedAt: sourceStops.createdAt })
        .from(sourceStops)
        .innerJoin(table, eq(table.id, sourceStops.recordId))
        .where(and(eq(sourceStops.recordType, kind), isNull(table.deletedAt)));
      return found.map((row) => ({ kind, id: row.id, name: row.name, path: path(row), stopped_at: row.stoppedAt }));
    })
  );
  return rows.flat().sort((a, b) => b.stopped_at - a.stopped_at);
}

/** Stops reading one source, and drops what it suggests. It stays, marked, so it isn't linked again. */
export async function removeSource(sourceId) {
  await db.batch([
    db.update(sources).set({ removedAt: new Date() }).where(eq(sources.id, sourceId)),
    dropWaiting(eq(suggestions.sourceId, sourceId)),
  ]);
}

/**
 * Reads `link` instead of a source, now. False when it isn't a link; the
 * same link changes nothing.
 */
export async function replaceSource(sourceId, link) {
  const trimmed = String(link ?? '').trim();
  const detected = trimmed && detectSource(trimmed);
  if (!detected || !/^https?:$/.test(new URL(detected.url).protocol)) return false;
  const [old] = await db.select().from(sources).where(eq(sources.id, sourceId));
  if (!old) return false;
  if (old.url === detected.url) return true;
  const [added] = await db
    .insert(sources)
    .values({ recordType: old.recordType, recordId: old.recordId, source: detected.source, url: detected.url })
    .onConflictDoUpdate({ target: [sources.recordType, sources.recordId, sources.url], set: { removedAt: null } })
    .returning({ id: sources.id });
  await removeSource(sourceId);
  await refreshSources({ only: { sourceId: added.id } });
  return true;
}

/** The latest sources read, for the admin page: with their record's name. */
export async function listRecentSources({ limit = 50 } = {}) {
  const rows = await db.select().from(sources).where(isNull(sources.removedAt)).orderBy(desc(sources.fetchedAt), desc(sources.createdAt)).limit(limit);
  const names = new Map();
  for (const [kind, { table }] of Object.entries(RECORDS)) {
    const ids = rows.filter((row) => row.recordType === kind).map((row) => row.recordId);
    if (ids.length === 0) continue;
    for (const record of await db.select({ id: table.id, name: table.name, slug: table.slug }).from(table).where(inArray(table.id, ids))) {
      names.set(record.id, record);
    }
  }
  return rows.map((row) => ({
    id: row.id,
    kind: row.recordType,
    source: row.source,
    url: row.url,
    record: names.get(row.recordId) ?? null,
    filled: Object.keys(row.filled ?? {}),
    error: row.error,
    fetched_at: row.fetchedAt,
  }));
}
