// Members who represent an organisation (#426): they proved it by signing in
// with its Bluesky account. As any member can edit the page's handle and
// website, that's enough only when the two back each other up and neither
// changed lately; otherwise an admin decides.
import { alias } from 'drizzle-orm/sqlite-core';
import { and, count, desc, eq, gt, inArray, isNull } from 'drizzle-orm';

import { db } from '../db/index.server.js';
import { changes, organizations, people, representatives } from '../db/schema.js';
import { changesProof, isSiteDomain, siteProof } from '../utils/claims';
import { orgPath } from '../utils/slug';
import { fetchText } from '../utils/sourceFetch.server';
import { alertModerators } from './changes.server';
import { notifyClaim } from './notifications.server';
import { didIsCurrent, organizationDid } from './organizationDids.server';

// A handle or website changed since then needs an admin's eye.
const RECENT_MS = 30 * 24 * 3600000;
const ACTIVE = ['pending', 'verified'];

// Their proof still is the page's account.
const stillProven = and(eq(representatives.status, 'verified'), didIsCurrent, eq(representatives.did, organizations.bskyDid));

/** Whether an organisation is represented by someone who proved it. */
export async function isVerified(organizationId) {
  const [row] = await db
    .select({ id: representatives.id })
    .from(representatives)
    .innerJoin(organizations, eq(organizations.id, representatives.organizationId))
    .where(and(eq(representatives.organizationId, organizationId), stillProven))
    .limit(1);
  return Boolean(row);
}

const activeClaim = async (organizationId, personId) =>
  (
    await db
      .select()
      .from(representatives)
      .where(
        and(
          eq(representatives.organizationId, organizationId),
          eq(representatives.personId, personId),
          inArray(representatives.status, ACTIVE)
        )
      )
  )[0] ?? null;

/** A member's own claim on an organisation: `{ status, shown }` or null. */
export async function myClaim(organizationId, personId) {
  const claim = personId ? await activeClaim(organizationId, personId) : null;
  return claim && { status: claim.status, shown: claim.shown };
}

/** The organisations a member represents and wants shown on their profile. */
export async function listRepresented(personId) {
  const rows = await db
    .select({ id: organizations.id, name: organizations.name, slug: organizations.slug })
    .from(representatives)
    .innerJoin(organizations, eq(organizations.id, representatives.organizationId))
    .where(and(eq(representatives.personId, personId), eq(representatives.shown, true), stillProven, isNull(organizations.deletedAt)))
    .orderBy(organizations.name);
  return rows.map((row) => ({ id: row.id, name: row.name, path: orgPath(row) }));
}

/**
 * The account to sign in with to claim an organisation: `{ did, own }`,
 * `own` when it's the one the member signs in with here. Null when the page
 * has none that exists.
 */
export async function claimAccount(organizationId, personId) {
  const did = await organizationDid(organizationId);
  if (!did) return null;
  const [person] = await db.select({ did: people.did }).from(people).where(eq(people.id, personId));
  return { did, own: person?.did === did };
}

// What backs the claim up, or why an admin has to look: `{ proof }` or `{ reason }`.
async function judge(org, did, personId) {
  const [before] = await db
    .select({ id: representatives.id })
    .from(representatives)
    .where(
      and(
        eq(representatives.organizationId, org.id),
        eq(representatives.personId, personId),
        inArray(representatives.status, ['refused', 'removed'])
      )
    )
    .limit(1);
  if (before) return { reason: 'before' };

  const recent = await db
    .select({ operation: changes.operation, data: changes.data, role: people.role })
    .from(changes)
    .leftJoin(people, eq(people.id, changes.authorId))
    .where(and(eq(changes.tableName, 'organizations'), eq(changes.recordId, org.id), gt(changes.createdAt, new Date(Date.now() - RECENT_MS))));
  if (recent.some((change) => change.role !== 'admin' && changesProof(change))) return { reason: 'recent' };

  const account = { handle: org.bskyHandle, did, site: org.site };
  let html = null;
  if (org.site && !isSiteDomain(org.bskyHandle, org.site)) {
    html = await fetchText(org.site).catch(() => null);
  }
  const proof = siteProof({ ...account, html });
  return proof ? { proof } : { reason: 'unbacked' };
}

/**
 * Claims an organisation for a member who just signed in as `did`.
 *
 * @returns {Promise<'verified' | 'pending' | 'account' | 'gone'>} 'account'
 *   when that isn't the organisation's account
 */
export async function claimOrganization(organizationId, person, did) {
  const expected = await organizationDid(organizationId);
  const [org] = await db.select().from(organizations).where(and(eq(organizations.id, organizationId), isNull(organizations.deletedAt)));
  if (!org) return 'gone';
  if (!expected || did !== expected) return 'account';
  const existing = await activeClaim(organizationId, person.id);
  if (existing?.did === did) return existing.status;

  const { proof = null, reason = null } = await judge(org, did, person.id);
  const status = proof ? 'verified' : 'pending';
  await db.batch([
    // Proven with another account, before the page's changed.
    db
      .update(representatives)
      .set({ status: 'left', decidedAt: new Date() })
      .where(
        and(
          eq(representatives.organizationId, organizationId),
          eq(representatives.personId, person.id),
          inArray(representatives.status, ACTIVE)
        )
      ),
    db.insert(representatives).values({
      organizationId,
      personId: person.id,
      did,
      status,
      proof,
      reason,
      shown: existing?.shown ?? false,
      decidedAt: proof ? new Date() : null,
    }),
  ]);
  alertModerators(
    proof
      ? `✅ @${person.username} now represents “${org.name}” (its ${proof === 'domain' ? 'domain' : 'website'} backs up its Bluesky account).`
      : `🔎 @${person.username} says they represent “${org.name}”: an admin has to check.`,
    { page: '/admin/claims' }
  );
  return status;
}

/** A member steps down, or withdraws their claim. */
export async function stepDown(organizationId, personId) {
  await db
    .update(representatives)
    .set({ status: 'left', decidedAt: new Date() })
    .where(
      and(
        eq(representatives.organizationId, organizationId),
        eq(representatives.personId, personId),
        inArray(representatives.status, ACTIVE)
      )
    );
}

/** Whether a member's profile shows that they represent an organisation. */
export async function showOnProfile(organizationId, personId, shown) {
  await db
    .update(representatives)
    .set({ shown })
    .where(
      and(
        eq(representatives.organizationId, organizationId),
        eq(representatives.personId, personId),
        eq(representatives.status, 'verified')
      )
    );
}

// --- For admins ---

/** How many claims wait for an admin. */
export async function countClaims() {
  const [{ value }] = await db
    .select({ value: count() })
    .from(representatives)
    .innerJoin(organizations, eq(organizations.id, representatives.organizationId))
    .where(and(eq(representatives.status, 'pending'), isNull(organizations.deletedAt)));
  return value;
}

/** Claims for the moderation page: those waiting, oldest first, and the latest others. */
export async function listClaims({ limit = 100 } = {}) {
  const decider = alias(people, 'decider');
  const select = (where, order, max) =>
    db
      .select({
        claim: representatives,
        org: organizations,
        username: people.username,
        decidedBy: decider.username,
      })
      .from(representatives)
      .innerJoin(organizations, eq(organizations.id, representatives.organizationId))
      .innerJoin(people, eq(people.id, representatives.personId))
      .leftJoin(decider, eq(decider.id, representatives.decidedById))
      .where(where)
      .orderBy(order)
      .limit(max);
  const [waiting, others] = await Promise.all([
    select(and(eq(representatives.status, 'pending'), isNull(organizations.deletedAt)), representatives.createdAt, limit),
    select(inArray(representatives.status, ['verified', 'refused', 'removed', 'left']), desc(representatives.createdAt), limit),
  ]);
  const toShape = ({ claim, org, username, decidedBy }) => ({
    id: claim.id,
    status: claim.status,
    reason: claim.reason,
    proof: claim.proof,
    created_at: claim.createdAt,
    decided_at: claim.decidedAt,
    decided_by: decidedBy,
    username,
    // Whether the page still has the account they signed in with.
    same_account: org.bskyDid === claim.did && org.bskyDidHandle === org.bskyHandle,
    org: { name: org.name, path: orgPath(org), site: org.site, bsky_handle: org.bskyHandle },
  });
  return { waiting: waiting.map(toShape), others: others.map(toShape) };
}

/**
 * An admin approves, refuses or removes a claim, and the member is told.
 *
 * @returns {Promise<'approved' | 'refused' | 'removed' | 'gone' | 'account'>}
 *   'account' when the page's account isn't the one they signed in with any more
 */
export async function decideClaim(id, decision, { adminId }) {
  const [from, to] = { approved: ['pending', 'verified'], refused: ['pending', 'refused'], removed: ['verified', 'removed'] }[decision];
  const [claim] = await db.select().from(representatives).where(and(eq(representatives.id, id), eq(representatives.status, from)));
  if (!claim) return 'gone';
  if (decision === 'approved' && (await organizationDid(claim.organizationId)) !== claim.did) return 'account';
  const done = await db
    .update(representatives)
    .set({ status: to, decidedById: adminId, decidedAt: new Date(), ...(to === 'verified' ? { proof: 'admin' } : {}) })
    .where(and(eq(representatives.id, id), eq(representatives.status, from)))
    .returning({ id: representatives.id });
  if (done.length === 0) return 'gone';
  await notifyClaim(claim.personId, claim.organizationId, decision);
  return decision;
}
