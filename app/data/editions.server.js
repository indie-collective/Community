// Linking the editions of recurring events (#394): finding the one before an
// event being added, preparing the next one, and the series an admin can
// link. See utils/editions for what makes two events a series.
import { and, eq, isNull } from 'drizzle-orm';

import { db } from '../db/index.server.js';
import { duplicatePairs, events, organizationEvents, organizations } from '../db/schema.js';
import { findPreviousEdition, nextEditionName, unlinkedEditions } from '../utils/editions';
import { eventPath } from '../utils/slug';
import { recordChange } from './changes.server';
import { dismissDuplicate } from './duplicates.server';
import { getEventForEdit } from './events.server';

// Dismissed pairs are kept with the dismissed duplicates, under a kind of their own.
const KIND = 'edition';

// Every event is small: compare names in memory, as for duplicates.
async function liveEvents() {
  const [rows, links] = await Promise.all([
    db
      .select({
        id: events.id,
        name: events.name,
        slug: events.slug,
        startsAt: events.startsAt,
        timeZone: events.timeZone,
        city: events.city,
        previousEditionId: events.previousEditionId,
      })
      .from(events)
      .where(isNull(events.deletedAt)),
    db.select({ eventId: organizationEvents.eventId, organizationId: organizationEvents.organizationId }).from(organizationEvents),
  ]);
  const hosts = Map.groupBy(links, (link) => link.eventId);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    path: eventPath(row),
    starts_at: row.startsAt,
    time_zone: row.timeZone,
    city: row.city,
    previous_edition_id: row.previousEditionId,
    hosts: (hosts.get(row.id) ?? []).map((link) => link.organizationId),
  }));
}

/** The likely previous edition of an event being added, `{ id, name, starts_at, time_zone }`, or null. */
export async function suggestPreviousEdition({ name, startsAt = null, city = null }) {
  const found = findPreviousEdition({ name, starts_at: startsAt, city }, await liveEvents());
  if (!found) return null;
  const { id, starts_at, time_zone } = found.previous;
  return { id, name: found.previous.name, starts_at, time_zone };
}

/**
 * What the next edition of an event starts with, for the form: its name, place
 * and links, and `hosts`, its organisers (`{ id, name }`). Not what's of one
 * edition only: its dates, description, cover and tickets. Null when there's
 * no such event.
 */
export async function nextEditionOf(eventId) {
  const event = await getEventForEdit(eventId);
  if (!event) return null;
  const hosts = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizationEvents)
    .innerJoin(organizations, eq(organizations.id, organizationEvents.organizationId))
    .where(and(eq(organizationEvents.eventId, eventId), isNull(organizations.deletedAt)))
    .orderBy(organizations.name);
  return {
    name: nextEditionName(event.name),
    location: event.location,
    venue: event.venue,
    attendance: event.attendance,
    online_url: event.online_url,
    time_zone: event.time_zone,
    site: event.site,
    previous_edition: { id: event.id, name: event.name, starts_at: event.starts_at, time_zone: event.time_zone },
    hosts,
  };
}

/** Events that look like an edition of an earlier one they aren't linked to, minus those an admin dismissed. */
export async function listUnlinkedEditions() {
  const [all, marked] = await Promise.all([liveEvents(), db.select().from(duplicatePairs).where(eq(duplicatePairs.kind, KIND))]);
  const dismissed = new Set(marked.flatMap((pair) => [`${pair.firstId}:${pair.secondId}`, `${pair.secondId}:${pair.firstId}`]));
  return unlinkedEditions(all).filter(({ event, previous }) => !dismissed.has(`${event.id}:${previous.id}`));
}

/**
 * Links editions to the one before, for an admin: `pairs` are `[eventId,
 * previousId]`. Only those still to link are. Returns how many.
 */
export async function linkEditions(pairs, { authorId }) {
  const wanted = new Set(pairs.map(([eventId, previousId]) => `${eventId}:${previousId}`));
  const found = (await listUnlinkedEditions()).filter(({ event, previous }) => wanted.has(`${event.id}:${previous.id}`));
  for (const { event, previous } of found) {
    await recordChange({
      operation: 'update',
      kind: 'event',
      recordId: event.id,
      authorId,
      statements: [
        db.update(events).set({ previousEditionId: previous.id, lastModifiedById: authorId }).where(eq(events.id, event.id)),
      ],
    });
  }
  return found.length;
}

/** An admin says two events aren't of the same series: not suggested again. */
export const dismissEdition = (eventId, previousId, { personId }) => dismissDuplicate(KIND, eventId, previousId, { personId });
