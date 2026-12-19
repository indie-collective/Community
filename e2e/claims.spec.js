import AxeBuilder from '@axe-core/playwright';
import { and, eq } from 'drizzle-orm';

import { changes, db, notifications, organizations, people, representatives, retryBusy, searchText } from './db.js';
import { expect, test, ADMIN, MEMBER, signIn, waitForHydration } from './helpers';
import { DID, freshPds, HOST, OTHER, startPds } from './pds';

// #426: claiming a studio by signing in with its Bluesky account. Local
// stand-ins play that account, the studio's website and Bluesky's API.

const HANDLE = 'lantern.bsky.social';
const accounts = { [HANDLE]: DID, 'other.bsky.social': OTHER };

let stop;
let api;
let pds;
let member;
let org;

test.beforeAll(async () => {
  const { createServer } = await import('node:http');
  stop = await startPds(() => pds);
  api = createServer((req, res) => {
    const handle = new URL(req.url, 'http://x').searchParams.get('handle');
    if (handle === 'down.bsky.social') return res.writeHead(500).end();
    const did = accounts[handle];
    res.writeHead(did ? 200 : 400, { 'content-type': 'application/json' }).end(JSON.stringify(did ? { did } : { error: 'InvalidRequest' }));
  });
  await new Promise((resolve) => api.listen(3198, '127.0.0.1', resolve));
  [member] = await retryBusy(() => db.select().from(people).where(eq(people.email, MEMBER)));
});
test.afterAll(async () => {
  await stop();
  await new Promise((resolve) => api.close(resolve));
});

test.beforeEach(async ({ page }) => {
  pds = { ...freshPds(), website: `<a href="https://bsky.app/profile/${HANDLE}">Bluesky</a>` };
  // In the database only: as if nobody touched it lately.
  [org] = await retryBusy(() =>
    db
      .insert(organizations)
      .values({ name: `Lantern ${Date.now() % 1000000}`, type: 'studio', site: `${HOST}/website`, bskyHandle: HANDLE, searchText: searchText('x') })
      .returning()
  );
  await signIn(page, MEMBER);
});
test.afterEach(async () => {
  await retryBusy(() => db.delete(changes).where(eq(changes.recordId, org.id)));
  await retryBusy(() => db.delete(notifications).where(eq(notifications.personId, member.id)));
  await retryBusy(() => db.delete(organizations).where(eq(organizations.id, org.id)));
  await retryBusy(() => db.update(people).set({ did: member.did }).where(eq(people.id, member.id)));
});

const claims = () =>
  retryBusy(() => db.select().from(representatives).where(eq(representatives.organizationId, org.id)).orderBy(representatives.createdAt));
const set = (fields) => retryBusy(() => db.update(organizations).set(fields).where(eq(organizations.id, org.id)));

async function claim(page) {
  await page.goto(`/org/${org.id}`);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'This is my studio' }).click();
  await page.getByRole('button', { name: 'Continue to Bluesky' }).click();
  await page.waitForURL(/claim=/);
}
const lineOf = (page) => page.getByTestId('claim').filter({ hasText: org.name });

test('a member claims a studio whose website backs up its account, and stays themselves', async ({ page, newPage }) => {
  await claim(page);
  await expect(page.getByTestId('my-claim')).toContainText(`You represent ${org.name}.`);
  await expect(page.getByTestId('verified')).toBeVisible();
  // Only who they are was asked, and access ended.
  expect(pds.pushed).toHaveLength(1);
  expect(pds.pushed[0].scope).toBe('atproto');
  expect(pds.revoked).toBe(1);
  expect(await claims()).toMatchObject([{ personId: member.id, did: DID, status: 'verified', proof: 'link' }]);
  const [stored] = await retryBusy(() => db.select().from(organizations).where(eq(organizations.id, org.id)));
  expect(stored).toMatchObject({ bskyDid: DID, bskyDidHandle: HANDLE });
  // Not an edit: it keeps its place in the lists.
  expect(stored.updatedAt).toEqual(org.updatedAt);
  // Still the same member.
  await page.goto('/profile');
  await expect(page.getByRole('main').getByText(`@${member.username}`, { exact: true })).toBeVisible();
  const [same] = await retryBusy(() => db.select().from(people).where(eq(people.id, member.id)));
  expect(same.did).toBe(member.did);

  // On their profile only once they choose it.
  const visitor = await newPage();
  await visitor.goto(`/people/${member.username}`);
  await expect(visitor.getByTestId('represents')).toHaveCount(0);
  await page.goto(`/org/${org.id}`);
  await page.getByRole('button', { name: 'Show it on my profile' }).click();
  await expect(page.getByRole('button', { name: 'Hide it from my profile' })).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByTestId('represents')).toContainText(org.name);
  // Visitors see the mark, not who it is.
  await visitor.goto(`/org/${org.id}`);
  await expect(visitor.getByTestId('verified')).toBeVisible();
  expect(await visitor.content()).not.toContain(member.username);

  // Stepping down.
  await page.getByRole('button', { name: 'Step down' }).click();
  await expect(page.getByText(`You don't represent ${org.name} any more.`)).toBeVisible();
  await expect(page.getByTestId('verified')).toHaveCount(0);
  expect(await claims()).toMatchObject([{ status: 'left' }]);
});

test('another account, or a refusal, claims nothing', async ({ page }) => {
  pds.signsInAs = OTHER;
  await claim(page);
  await expect(page.getByText(`You signed in to Bluesky with another account than @${HANDLE}.`)).toBeVisible();
  Object.assign(pds, { signsInAs: DID, denies: true });
  await claim(page);
  await expect(page.getByText("We couldn't check this with Bluesky.")).toBeVisible();
  expect(await claims()).toEqual([]);
  await expect(page.getByTestId('verified')).toHaveCount(0);
});

test('when Bluesky fails at the last step, they are told on the page, still signed in', async ({ page }) => {
  const response = await page.request.post(`/org/${org.id}/claim`, { form: { intent: 'claim' }, maxRedirects: 0 });
  // The handle changes meanwhile, so it has to be looked up again.
  await set({ bskyHandle: 'down.bsky.social' });
  await page.goto(response.headers().location);
  await expect(page.getByText("We couldn't check this with Bluesky.")).toBeVisible();
  expect(await claims()).toEqual([]);
});

test('a callback made for someone else claims nothing', async ({ page }) => {
  // Started by the member, finished in an admin's browser.
  const response = await page.request.post(`/org/${org.id}/claim`, { form: { intent: 'claim' }, maxRedirects: 0 });
  await page.context().clearCookies();
  await signIn(page, ADMIN);
  await page.goto(response.headers().location);
  await expect(page).toHaveURL(/claim=failed/);
  expect(await claims()).toEqual([]);
});

test('the account they sign in with here needs no second sign-in', async ({ page }) => {
  await retryBusy(() => db.update(people).set({ did: DID }).where(eq(people.id, member.id)));
  await claim(page);
  await expect(page.getByTestId('verified')).toBeVisible();
  expect(pds.pushed).toHaveLength(0);
});

test('an account nothing backs up goes to an admin, who approves it, then removes it', async ({ page, browser }) => {
  pds.website = '<p>Our games</p>';
  await claim(page);
  await expect(page.getByTestId('my-claim')).toContainText(`An admin is checking that you represent ${org.name}.`);
  await expect(page.getByTestId('verified')).toHaveCount(0);
  expect(await claims()).toMatchObject([{ status: 'pending', reason: 'unbacked' }]);

  // A context of its own, which the accessibility check needs.
  const context = await browser.newContext();
  const admin = await context.newPage();
  await signIn(admin, ADMIN);
  await admin.goto('/admin/claims');
  await waitForHydration(admin);
  await expect(lineOf(admin)).toContainText('Nothing on its website backs up this Bluesky account.');
  const { violations } = await new AxeBuilder({ page: admin }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
  await lineOf(admin).getByRole('button', { name: /^Approve/ }).click();
  await expect(admin.getByText('Approved, and they were told.')).toBeVisible();
  await page.goto(`/org/${org.id}`);
  await expect(page.getByTestId('verified')).toBeVisible();
  await page.goto('/notifications');
  await expect(page.getByText(`You now represent ${org.name}`)).toBeVisible();

  await lineOf(admin).getByRole('button', { name: /^Remove/ }).click();
  await expect(admin.getByText('Removed, and they were told.')).toBeVisible();
  // Who did it is kept.
  await expect(lineOf(admin)).toContainText('decided by @');
  await page.goto(`/org/${org.id}`);
  await expect(page.getByTestId('verified')).toHaveCount(0);

  // Claiming again can't go around the admin, whatever the website says now.
  pds.website = `<a href="https://bsky.app/profile/${HANDLE}">Bluesky</a>`;
  await claim(page);
  await expect(page.getByTestId('my-claim')).toContainText('An admin is checking');
  expect((await claims()).map(({ status, reason }) => [status, reason])).toEqual([
    ['removed', 'unbacked'],
    ['pending', 'before'],
  ]);
  await context.close();
});

test('an account put there lately goes to an admin, even when the website backs it up', async ({ page }) => {
  await set({ bskyHandle: null });
  await page.goto(`/org/${org.id}/edit`);
  await page.getByLabel('Bluesky handle').fill(HANDLE);
  await page.getByRole('button', { name: /submit/i }).click();
  await expect(page).toHaveURL(/\/org\/[a-z0-9-]+$/);
  await claim(page);
  await expect(page.getByTestId('my-claim')).toContainText('An admin is checking');
  expect(await claims()).toMatchObject([{ status: 'pending', reason: 'recent' }]);
});

test('when someone changes the account, the mark goes, its representative is told, and it comes back', async ({ page, newPage }) => {
  await claim(page);
  const other = await newPage();
  await signIn(other, ADMIN);
  const change = async (handle) => {
    await other.goto(`/org/${org.id}/edit`);
    await other.getByLabel('Bluesky handle').fill(handle);
    await other.getByRole('button', { name: /submit/i }).click();
    await expect(other).toHaveURL(/\/org\/[a-z0-9-]+$/);
  };
  await change('other.bsky.social');
  await expect(other.getByTestId('verified')).toHaveCount(0);
  await page.goto(`/org/${org.id}`);
  await expect(page.getByTestId('my-claim')).toContainText("isn't the one you proved it with");
  await expect
    .poll(async () =>
      (
        await retryBusy(() =>
          db.select().from(notifications).where(and(eq(notifications.personId, member.id), eq(notifications.kind, 'org_edited')))
        )
      ).map((row) => row.data.values.org)
    )
    .toHaveLength(1);

  await change(HANDLE);
  await expect(async () => {
    await page.goto(`/org/${org.id}`);
    await expect(page.getByTestId('verified')).toBeVisible({ timeout: 500 });
  }).toPass();
});

test('a page without an account asks for it, and visitors can’t claim', async ({ page, newPage }) => {
  await set({ bskyHandle: null });
  await page.goto(`/org/${org.id}`);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'This is my studio' }).click();
  await expect(page.getByRole('link', { name: 'Add its Bluesky account' })).toBeVisible();
  const visitor = await newPage();
  await visitor.goto(`/org/${org.id}`);
  await expect(visitor.getByRole('button', { name: 'More actions' })).toHaveCount(0);
  const response = await visitor.request.post(`/org/${org.id}/claim`, { form: { intent: 'claim' }, maxRedirects: 0 });
  expect(response.headers().location).toContain('/signin');
  // Where signing in sends them back.
  await visitor.goto(`/org/${org.id}/claim`);
  await expect(visitor.getByRole('heading', { level: 1, name: org.name })).toBeVisible();
  expect((await page.goto('/admin/claims')).status()).toBe(404);
});
