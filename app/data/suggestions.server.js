// What records' sources would change in them (#425), for an admin to accept,
// correct or reject. Reading the sources is in data/sources.server.
import { and, asc, count, eq, inArray, isNull, min, ne, sql } from 'drizzle-orm';

import { db } from '../db/index.server.js';
import { changes, events, games, organizations, sources, suggestions } from '../db/schema.js';
import { checkBlueskyHandle } from '../utils/bluesky.server';
import { eventPath, gamePath, orgPath } from '../utils/slug';
import { editedFields, suggestionsFor } from '../utils/sources';
import { recordChange } from './changes.server';
import { assertSiteIsFree } from './duplicates.server';
import { botAccountId } from './people.server';
import { searchTextOf } from './shapes.server';

const RECORDS = {
  game: { table: games, name: 'games', path: gamePath },
  organization: { table: organizations, name: 'organizations', path: orgPath },
  event: { table: events, name: 'events', path: eventPath },
};
export const SUGGESTION_KINDS = Object.keys(RECORDS);
// A suggested field's column.
const COLUMNS = { about: 'about', site: 'site', bsky_handle: 'bskyHandle', ticket_url: 'ticketUrl' };
const LINKS = ['site', 'ticket_url'];

const valuesOf = (record) => Object.fromEntries(Object.entries(COLUMNS).map(([field, column]) => [field, record[column] ?? null]));

const liveRecord = async (kind, id) => {
  const { table } = RECORDS[kind];
  const [record] = await db.select().from(table).where(and(eq(table.id, id), isNull(table.deletedAt)));
  return record;
};

/**
 * Updates what `source` (its row) suggests from the `fields` just read there
 * (null when it says nothing): new suggestions, and the waiting ones that no
 * longer apply dropped.
 *
 * @returns {Promise<number>} how many suggestions are new
 */
export async function suggestChanges(source, fields) {
  const { recordType: kind, recordId } = source;
  const record = await liveRecord(kind, recordId);
  if (!record) return 0;
  const [log, known] = await Promise.all([
    db
      .select({ data: changes.data, authorId: changes.authorId, operation: changes.operation })
      .from(changes)
      .where(and(eq(changes.tableName, RECORDS[kind].name), eq(changes.recordId, recordId))),
    db
      .select()
      .from(suggestions)
      .where(and(eq(suggestions.sourceId, source.id), ne(suggestions.status, 'accepted'))),
  ]);
  const current = valuesOf(record);
  const proposed = suggestionsFor(kind, current, fields, {
    edited: editedFields(log, await botAccountId()),
    filled: source.filled ?? {},
  });
  const rejected = (field, value) => known.some((s) => s.status === 'rejected' && s.field === field && s.after === value);
  const wanted = Object.entries(proposed).filter(([field, value]) => !rejected(field, value));
  const same = (s, [field, value]) => s.field === field && s.after === value && s.before === current[field];

  const waiting = known.filter((s) => s.status === 'pending');
  const outdated = waiting.filter((s) => !wanted.some((entry) => same(s, entry)));
  const fresh = wanted.filter((entry) => !waiting.some((s) => same(s, entry)));
  const statements = [
    ...(outdated.length > 0 ? [db.delete(suggestions).where(inArray(suggestions.id, outdated.map((s) => s.id)))] : []),
    ...(fresh.length > 0
      ? [
          db
            .insert(suggestions)
            .values(
              fresh.map(([field, after]) => ({ sourceId: source.id, recordType: kind, recordId, field, before: current[field], after }))
            )
            .onConflictDoNothing(),
        ]
      : []),
  ];
  if (statements.length > 0) await db.batch(statements);
  return fresh.length;
}

// Waiting, on a record that's still there.
const waitingOn = ({ kind = null, source = null } = {}) =>
  and(
    eq(suggestions.status, 'pending'),
    isNull(sources.removedAt),
    kind ? eq(suggestions.recordType, kind) : undefined,
    source ? eq(sources.source, source) : undefined,
    sql`(${sql.join(
      Object.entries(RECORDS).map(
        ([type, { table }]) =>
          sql`(${suggestions.recordType} = ${type} and exists (select 1 from ${table} where ${table.id} = ${suggestions.recordId} and ${table.deletedAt} is null))`
      ),
      sql` or `
    )})`
  );

/** How many suggestions wait for an admin. */
export async function countSuggestions() {
  const [{ value }] = await db
    .select({ value: count() })
    .from(suggestions)
    .innerJoin(sources, eq(sources.id, suggestions.sourceId))
    .where(waitingOn());
  return value;
}

/**
 * The records with suggestions waiting, oldest first, a page of `limit`,
 * optionally of a `kind` or from a `source`: `{ records, hasMore }`, each
 * record with its sources and what they suggest, before and after.
 */
export async function listSuggestions({ kind = null, source = null, page = 1, limit = 20 } = {}) {
  const groups = await db
    .select({ kind: suggestions.recordType, id: suggestions.recordId })
    .from(suggestions)
    .innerJoin(sources, eq(sources.id, suggestions.sourceId))
    .where(waitingOn({ kind, source }))
    .groupBy(suggestions.recordType, suggestions.recordId)
    .orderBy(asc(min(suggestions.createdAt)), asc(suggestions.recordId))
    .limit(limit + 1)
    .offset((page - 1) * limit);
  const shown = groups.slice(0, limit);
  if (shown.length === 0) return { records: [], hasMore: false };

  const rows = await db
    .select({ suggestion: suggestions, source: sources })
    .from(suggestions)
    .innerJoin(sources, eq(sources.id, suggestions.sourceId))
    .where(and(waitingOn({ kind, source }), inArray(suggestions.recordId, shown.map((group) => group.id))))
    .orderBy(asc(sources.createdAt), asc(suggestions.field));
  const names = new Map();
  for (const [type, { table, path }] of Object.entries(RECORDS)) {
    const ids = shown.filter((group) => group.kind === type).map((group) => group.id);
    if (ids.length === 0) continue;
    for (const row of await db.select({ id: table.id, name: table.name, slug: table.slug }).from(table).where(inArray(table.id, ids))) {
      names.set(row.id, { name: row.name, path: path(row) });
    }
  }
  return {
    hasMore: groups.length > limit,
    records: shown.map((group) => {
      const bySource = new Map();
      for (const row of rows.filter((r) => r.suggestion.recordType === group.kind && r.suggestion.recordId === group.id)) {
        if (!bySource.has(row.source.id)) {
          const { id, source: name, url, fetchedAt } = row.source;
          bySource.set(row.source.id, { id, source: name, url, fetched_at: fetchedAt, suggestions: [] });
        }
        const { id, field, before, after } = row.suggestion;
        bySource.get(row.source.id).suggestions.push({ id, field, before, after });
      }
      return { ...group, ...names.get(group.id), sources: [...bySource.values()] };
    }),
  };
}

// The value to write, checked: throws `{ key }` or an Error with a message.
async function checkedValue({ field, after, recordType, recordId }, correction) {
  // Forms send line breaks as CRLF.
  const typed = correction?.replace(/\r\n/g, '\n').trim();
  const value = typed == null || typed === after.trim() ? after : typed;
  if (!value.trim()) throw { key: 'suggestions.error.empty' };
  if (LINKS.includes(field)) {
    if (!/^https?:\/\//i.test(value) || !URL.canParse(value)) throw { key: 'suggestions.error.link' };
    if (field === 'site' && recordType !== 'event') {
      try {
        await assertSiteIsFree(recordType, value, { excludeId: recordId });
      } catch (error) {
        throw error instanceof Response ? new Error(await error.text()) : error;
      }
    }
  }
  if (field === 'bsky_handle' && value !== after) return checkBlueskyHandle(value);
  return value;
}

/**
 * Accepts waiting suggestions of one source (`ids`), as a change by
 * `adminId` naming the source; `corrections` (by ID) are written instead of
 * what it says, and are then the admin's own. One whose field changed since
 * isn't written: it's updated, to be looked at again.
 *
 * @returns {Promise<{ accepted: number, errors: Record<string, { key?: string, message?: string }> }>}
 */
export async function acceptSuggestions(ids, { adminId, corrections = {} }) {
  const found = await db
    .select({ suggestion: suggestions, source: sources })
    .from(suggestions)
    .innerJoin(sources, eq(sources.id, suggestions.sourceId))
    .where(and(inArray(suggestions.id, ids), eq(suggestions.status, 'pending'), isNull(sources.removedAt)));
  const errors = Object.fromEntries(ids.map((id) => [id, { key: 'suggestions.error.gone' }]));
  const source = found[0]?.source;
  const record = source && (await liveRecord(source.recordType, source.recordId));
  if (!record) return { accepted: 0, errors };

  const current = valuesOf(record);
  const accepted = [];
  for (const { suggestion } of found.filter((row) => row.source.id === source.id)) {
    const { id, field } = suggestion;
    if (current[field] !== suggestion.before) {
      await db.update(suggestions).set({ before: current[field] }).where(eq(suggestions.id, id));
      errors[id] = { key: 'suggestions.error.changed' };
      continue;
    }
    try {
      const value = await checkedValue(suggestion, corrections[id]);
      accepted.push({ id, field, value, corrected: value !== suggestion.after });
      delete errors[id];
    } catch (error) {
      errors[id] = error.key ? { key: error.key } : { message: error.message };
    }
  }
  if (accepted.length === 0) return { accepted: 0, errors };

  const { table } = RECORDS[source.recordType];
  const values = Object.fromEntries(accepted.map(({ field, value }) => [COLUMNS[field], value]));
  const corrected = accepted.filter((a) => a.corrected).map((a) => a.field);
  const asGiven = Object.fromEntries(accepted.filter((a) => !a.corrected).map(({ field, value }) => [field, value]));
  const now = new Date();
  const acceptedIds = accepted.map((a) => a.id);
  await recordChange({
    operation: 'update',
    kind: source.recordType,
    recordId: source.recordId,
    authorId: adminId,
    note: { source: source.source, source_url: source.url, ...(corrected.length > 0 ? { corrected } : {}) },
    statements: [
      db
        .update(table)
        .set({
          ...values,
          searchText: searchTextOf({ name: record.name, about: values.about ?? record.about }),
          lastModifiedById: adminId,
          updatedAt: now,
        })
        .where(eq(table.id, source.recordId)),
      db.update(suggestions).set({ status: 'accepted', decidedById: adminId, decidedAt: now }).where(inArray(suggestions.id, acceptedIds)),
      // Other sources' suggestions for the same fields were about the old value.
      db.delete(suggestions).where(
        and(
          eq(suggestions.status, 'pending'),
          eq(suggestions.recordType, source.recordType),
          eq(suggestions.recordId, source.recordId),
          inArray(suggestions.field, accepted.map((a) => a.field))
        )
      ),
      db.update(sources).set({ filled: { ...(source.filled ?? {}), ...asGiven } }).where(eq(sources.id, source.id)),
    ],
  });
  return { accepted: accepted.length, errors };
}

/** Rejects waiting suggestions: the same values won't be suggested again. */
export async function rejectSuggestions(ids, { adminId }) {
  const rows = await db
    .update(suggestions)
    .set({ status: 'rejected', decidedById: adminId, decidedAt: new Date() })
    .where(and(inArray(suggestions.id, ids), eq(suggestions.status, 'pending')))
    .returning({ id: suggestions.id });
  return rows.length;
}
