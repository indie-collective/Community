// Members' RSVPs saved to their own AT Protocol account (#428), when they
// chose to. Our own list of who's going is the truth: joining and leaving
// only touch it, and the account follows, right after or within the hour.
import { and, count, eq, gte, isNotNull, isNull, ne, or } from 'drizzle-orm';

import { db } from '../db/index.server.js';
import { eventParticipants, eventRecords, events, people, rsvpAccounts, rsvpRecords } from '../db/schema.js';
import { JoseKey } from '@atproto/jwk-jose';
import { allowsRsvps, createRsvpClient, RSVP_COLLECTION, RSVP_SCOPE, rsvpRecord } from '../utils/bluesky/rsvpOauth.server';
import { newRecordKey } from '../utils/eventRecord';
import { seal, unseal } from '../utils/secretBox.server';
import { flagStates, isFeatureOn } from './featureFlags.server';
import { withLock } from './kv.server';

const FLAG = 'rsvps';
const CALL_TIMEOUT_MS = 10_000;
// Deleting everything, before turning it off, gives up after this.
const DELETE_ALL_MS = 60_000;

const accountOf = async (personId) => (await db.select().from(rsvpAccounts).where(eq(rsvpAccounts.personId, personId)))[0] ?? null;

// Refresh tokens work once: one use of an account's session at a time.
const locked = (did, run) => withLock(`rsvps:${did}`, run);

// --- The session: tokens and their key, encrypted ---

const sealSession = ({ dpopKey, ...session }, origin, did) =>
  seal(JSON.stringify({ ...session, origin, dpopJwk: dpopKey.privateJwk }), did);

async function openSession(account) {
  const text = account?.session ? await unseal(account.session, account.did) : null;
  return text ? JSON.parse(text) : null;
}

// Access was withdrawn, or ended: nothing more to try until they connect again.
const markLost = (personId) =>
  db
    .update(rsvpAccounts)
    .set({ status: 'lost', session: null, error: null })
    .where(and(eq(rsvpAccounts.personId, personId), eq(rsvpAccounts.status, 'connected')));

// The OAuth client for a connected account, on its stored session. Null when
// the session can't be read any more.
async function clientFor(account) {
  const stored = await openSession(account);
  if (!stored) {
    await markLost(account.personId);
    return null;
  }
  const { origin } = stored;
  return createRsvpClient(origin, {
    sessionStore: {
      async get() {
        const session = await openSession(await accountOf(account.personId));
        if (!session) return undefined;
        const { dpopJwk, origin: _origin, ...rest } = session;
        return { ...rest, dpopKey: await JoseKey.fromJWK(dpopJwk) };
      },
      async set(did, session) {
        await db
          .update(rsvpAccounts)
          .set({ session: await sealSession(session, origin, did) })
          .where(eq(rsvpAccounts.personId, account.personId));
      },
      // See onSessionDeleted: it says why.
      async del() {},
    },
    // The library drops a session for any TypeError, which a network failure
    // can be: that one is kept, and tried again.
    onSessionDeleted: async (did, cause) => {
      if (cause instanceof TypeError && cause.message !== 'Issuer mismatch') return;
      await markLost(account.personId);
    },
  });
}

async function call(session, method, body) {
  const response = await session.fetchHandler(`/xrpc/com.atproto.repo.${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repo: session.did, collection: RSVP_COLLECTION, ...body }),
    signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
  });
  if (!response.ok) {
    const error = new Error(`${method} failed: ${response.status} ${(await response.text()).slice(0, 300)}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

// --- What to write ---

// RSVPs to write and to delete, for one member or all who are connected.
async function plan(personId = null, now = new Date()) {
  const connected = and(eq(rsvpAccounts.status, 'connected'), personId ? eq(rsvpAccounts.personId, personId) : undefined);
  const [missing, stale] = await Promise.all([
    db
      .select({
        personId: eventParticipants.personId,
        eventId: events.id,
        uri: eventRecords.uri,
        cid: eventRecords.cid,
        rkey: rsvpRecords.rkey,
        triedAt: rsvpAccounts.triedAt,
      })
      .from(eventParticipants)
      .innerJoin(rsvpAccounts, eq(rsvpAccounts.personId, eventParticipants.personId))
      .innerJoin(events, eq(events.id, eventParticipants.eventId))
      // Only events that have a record of their own (#429) can be pointed to.
      .innerJoin(eventRecords, eq(eventRecords.eventId, events.id))
      .leftJoin(rsvpRecords, and(eq(rsvpRecords.eventId, events.id), eq(rsvpRecords.personId, eventParticipants.personId)))
      .where(
        and(
          connected,
          isNull(rsvpRecords.uri),
          isNotNull(eventRecords.uri),
          gte(eventParticipants.joinedAt, rsvpAccounts.since),
          gte(events.endsAt, now),
          ne(events.status, 'canceled'),
          isNull(events.deletedAt)
        )
      ),
    db
      .select({ personId: rsvpRecords.personId, eventId: rsvpRecords.eventId, rkey: rsvpRecords.rkey, triedAt: rsvpAccounts.triedAt })
      .from(rsvpRecords)
      .innerJoin(rsvpAccounts, eq(rsvpAccounts.personId, rsvpRecords.personId))
      .leftJoin(
        eventParticipants,
        and(eq(eventParticipants.eventId, rsvpRecords.eventId), eq(eventParticipants.personId, rsvpRecords.personId))
      )
      .leftJoin(events, eq(events.id, rsvpRecords.eventId))
      .where(and(connected, or(isNull(eventParticipants.personId), isNull(events.id), isNotNull(events.deletedAt)))),
  ]);
  // What shouldn't be public any more goes first.
  return [...stale.map((item) => ({ ...item, action: 'delete' })), ...missing.map((item) => ({ ...item, action: 'write' }))];
}

const isRsvp = ({ personId, eventId }) => and(eq(rsvpRecords.personId, personId), eq(rsvpRecords.eventId, eventId));

async function apply(session, item) {
  if (item.action === 'delete') {
    await call(session, 'deleteRecord', { rkey: item.rkey });
    await db.delete(rsvpRecords).where(isRsvp(item));
    return;
  }
  // The key is kept before writing, so trying again never adds a second RSVP.
  let { rkey } = item;
  if (!rkey) {
    rkey = newRecordKey();
    await db.insert(rsvpRecords).values({ personId: item.personId, eventId: item.eventId, rkey });
  }
  const { uri } = await call(session, 'putRecord', { rkey, record: rsvpRecord(item) });
  await db.update(rsvpRecords).set({ uri }).where(isRsvp(item));
}

const keepError = (personId, error) =>
  db
    .update(rsvpAccounts)
    .set({ error: error && String(error.message).slice(0, 300) })
    .where(eq(rsvpAccounts.personId, personId));

/**
 * Brings a member's account up to date with the events they're going to, at
 * most `limit` changes. Does nothing unless they're connected. Never throws:
 * what fails is tried again every hour.
 */
export async function syncRsvps(personId, { limit = 10 } = {}) {
  try {
    if ((await flagStates())[FLAG] === 'off') return;
    const known = await accountOf(personId);
    if (known?.status !== 'connected') return;
    await locked(known.did, async () => {
      // Read again: it may have been turned off while we waited.
      const account = await accountOf(personId);
      if (account?.status !== 'connected' || account.did !== known.did) return;
      const items = await plan(personId);
      if (items.length === 0) return;
      await db.update(rsvpAccounts).set({ triedAt: new Date() }).where(eq(rsvpAccounts.personId, personId));
      let failure = null;
      try {
        const session = await (await clientFor(account))?.restore(account.did);
        if (!session) return;
        for (const item of items.slice(0, limit)) {
          try {
            await apply(session, item);
          } catch (error) {
            failure = error;
            // One refused record is its own problem; anything else would fail
            // for the next ones too.
            if (error.status !== 400) break;
          }
        }
      } catch (error) {
        failure = error;
      }
      if (failure) console.error(`Failed to save RSVPs of ${personId}: ${failure.message}`);
      await keepError(personId, failure);
    });
  } catch (error) {
    console.error(`Failed to save RSVPs of ${personId}: ${error.message}`);
  }
}

/** The hourly run: members with something to write, those tried longest ago first. */
export async function syncAllRsvps({ limit = 20 } = {}) {
  if ((await flagStates())[FLAG] === 'off') return;
  const waiting = new Map((await plan()).map((item) => [item.personId, item.triedAt ?? 0]));
  const next = [...waiting].sort(([, a], [, b]) => a - b).slice(0, limit);
  for (const [personId] of next) await syncRsvps(personId);
}

// --- The member's choice ---

/** Where to send a member to allow it. */
export async function startConnecting(person, origin, { all }) {
  const client = await createRsvpClient(origin, { sessionStore: {} });
  const url = await client.authorize(await didOf(person.id), { scope: RSVP_SCOPE, state: all ? 'all' : 'new' });
  return url.href;
}

const didOf = async (personId) => (await db.select({ did: people.did }).from(people).where(eq(people.id, personId)))[0]?.did ?? null;

/**
 * Back from allowing it: keeps the session, if it's for the member's own
 * account and lets us write RSVPs. Returns 'connected', or why not:
 * 'account' or 'scope'. Throws when the callback itself fails.
 */
export async function finishConnecting(person, origin, params) {
  let granted;
  const client = await createRsvpClient(origin, {
    sessionStore: {
      get: async () => granted,
      set: async (did, session) => void (granted = session),
      del: async () => void (granted = undefined),
    },
  });
  const { session, state } = await client.callback(params);
  const { scope } = await session.getTokenInfo(false);
  const refused = !person || session.did !== (await didOf(person.id)) ? 'account' : allowsRsvps(scope) ? null : 'scope';
  if (refused) {
    await session.signOut().catch(() => {});
    return refused;
  }

  await locked(session.did, async () => {
    const before = await accountOf(person.id);
    // The session it replaces.
    if (before?.session) await (await clientFor(before))?.revoke(before.did).catch(() => {});
    // What was saved on another account isn't on this one.
    if (before?.did && before.did !== session.did) await db.delete(rsvpRecords).where(eq(rsvpRecords.personId, person.id));
    const now = new Date();
    const values = {
      did: session.did,
      session: await sealSession(granted, origin, session.did),
      status: 'connected',
      // Events joined from then on, all of them if asked; connecting again
      // after losing access carries on from the first time.
      since: state === 'all' ? new Date(0) : before?.status === 'lost' ? before.since : now,
      error: null,
      triedAt: null,
    };
    await db
      .insert(rsvpAccounts)
      .values({ personId: person.id, ...values })
      .onConflictDoUpdate({ target: rsvpAccounts.personId, set: values });
  });
  return 'connected';
}

/** They'd rather not: don't ask again. */
export async function declineRsvps(personId) {
  await db.insert(rsvpAccounts).values({ personId, status: 'off' }).onConflictDoNothing();
}

/**
 * Turns it off and deletes the tokens, after deleting the RSVPs from their
 * account if asked. When those can't be deleted, nothing changes, so that it
 * can be tried again: returns false.
 */
export async function disconnectRsvps(personId, { deleteRecords }) {
  const known = await accountOf(personId);
  if (!known) return true;
  const turnOff = async () => {
    const account = await accountOf(personId);
    const client = account.status === 'connected' ? await clientFor(account) : null;
    if (deleteRecords) {
      if (!client) return false;
      const deadline = Date.now() + DELETE_ALL_MS;
      const saved = await db.select().from(rsvpRecords).where(eq(rsvpRecords.personId, personId));
      const session = saved.length > 0 ? await client.restore(account.did) : null;
      for (const rsvp of saved) {
        if (Date.now() > deadline) return false;
        await apply(session, { ...rsvp, action: 'delete' });
      }
    }
    await client?.revoke(account.did).catch(() => {});
    await db
      .update(rsvpAccounts)
      .set({ status: 'off', session: null, error: null })
      .where(eq(rsvpAccounts.personId, personId));
    return true;
  };
  try {
    return known.did ? await locked(known.did, turnOff) : await turnOff();
  } catch (error) {
    console.error(`Failed to turn off RSVPs of ${personId}: ${error.message}`);
    return false;
  }
}

/** For the profile: null when it isn't offered to them. */
export async function rsvpSettings(currentUser) {
  const [on, account, did] = await Promise.all([isFeatureOn(FLAG, currentUser), accountOf(currentUser.id), didOf(currentUser.id)]);
  // Once connected, it can always be turned off.
  if (!(on && did) && !['connected', 'lost'].includes(account?.status)) return null;
  const [{ saved }] = await db
    .select({ saved: count() })
    .from(rsvpRecords)
    .where(and(eq(rsvpRecords.personId, currentUser.id), isNotNull(rsvpRecords.uri)));
  return { status: account?.status ?? 'off', failing: Boolean(account?.error), saved };
}

/** For the page of an event they're going to: 'ask' once, 'lost' when access ended, or null. */
export async function rsvpNotice(currentUser) {
  if (!currentUser || !(await isFeatureOn(FLAG, currentUser))) return null;
  const [account, did] = await Promise.all([accountOf(currentUser.id), didOf(currentUser.id)]);
  if (account?.status === 'lost') return 'lost';
  return !account && did ? 'ask' : null;
}
