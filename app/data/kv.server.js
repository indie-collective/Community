// The key-value store (#151): values that must outlast a request, such as
// the IGDB access token. Imported with extensions so Node scripts can load
// it.
import { and, eq, lt } from 'drizzle-orm';

import { db } from '../db/index.server.js';
import { kv } from '../db/schema.js';

/** A stored value and its expiry: `{ value, expires_at }`, or null. */
export async function getValue(key) {
  const [row] = await db.select().from(kv).where(eq(kv.key, key));
  return row ? { value: row.value, expires_at: row.expiresAt } : null;
}

/** Stores a value, replacing any under the same key. */
export async function setValue(key, value, { expiresAt = null } = {}) {
  await db
    .insert(kv)
    .values({ key, value, expiresAt })
    .onConflictDoUpdate({ target: kv.key, set: { value, expiresAt } });
}

/** Removes a stored value; a missing one is fine. */
export async function deleteValue(key) {
  await db.delete(kv).where(eq(kv.key, key));
}

/**
 * Takes a key until `expiresAt`, unless it's taken (#427). True for the one
 * caller who got it, of those asking at once.
 */
export async function claimValue(key, { now = new Date(), expiresAt }) {
  const values = { value: 'taken', expiresAt };
  const taken = await db
    .insert(kv)
    .values({ key, ...values })
    .onConflictDoUpdate({ target: kv.key, set: values, setWhere: lt(kv.expiresAt, now) })
    .returning({ key: kv.key });
  return taken.length > 0;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs `run` while no other request or Worker runs one under the same name
 * (#428), waiting up to `waitMs` for its turn, then throwing. A lock left by
 * a run that died frees itself after `ttlMs`, so `run` must take less.
 */
export async function withLock(name, run, { ttlMs = 180_000, waitMs = 10_000 } = {}) {
  const key = `lock:${name}`;
  const owner = crypto.randomUUID();
  const deadline = Date.now() + waitMs;
  for (;;) {
    const values = { value: owner, expiresAt: new Date(Date.now() + ttlMs) };
    const taken = await db
      .insert(kv)
      .values({ key, ...values })
      .onConflictDoUpdate({ target: kv.key, set: values, setWhere: lt(kv.expiresAt, new Date()) })
      .returning({ key: kv.key });
    if (taken.length > 0) break;
    if (Date.now() > deadline) throw new Error(`${name} is busy`);
    await wait(250);
  }
  try {
    return await run();
  } finally {
    await db.delete(kv).where(and(eq(kv.key, key), eq(kv.value, owner)));
  }
}
