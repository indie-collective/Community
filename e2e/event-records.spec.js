import AxeBuilder from '@axe-core/playwright';
import { eq, inArray } from 'drizzle-orm';

import { db, eventRecords, events, kv, organizationEvents, organizations, retryBusy, searchText } from './db.js';
import { expect, test, ADMIN, MEMBER, signIn } from './helpers';

// #429: our events as AT Protocol records on the Indie Collective account. A
// local stand-in plays its server.

const COLLECTION = 'community.lexicon.calendar.event';
const calls = [];
// What the stand-in answers to a call, when not 200.
let refuse = () => null;
let server;

test.beforeAll(async () => {
  const { createServer } = await import('node:http');
  server = createServer((req, res) => {
    let text = '';
    req.on('data', (chunk) => (text += chunk));
    req.on('end', () => {
      const method = req.url.replace('/xrpc/', '');
      const body = JSON.parse(text || '{}');
      const json = (status, data) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
      const status = refuse(method, body);
      calls.push({ method, body, auth: req.headers.authorization, status: status ?? 200 });
      if (status) return json(status, { error: 'Refused' });
      if (method === 'com.atproto.server.createSession') return json(200, { did: 'did:plc:indieco', accessJwt: 'e2e-token' });
      return json(200, { uri: `at://did:plc:indieco/${body.collection}/${body.rkey}`, cid: `cid${calls.length}` });
    });
  });
  await new Promise((resolve) => server.listen(3196, '127.0.0.1', resolve));
});
const clean = async () => {
  refuse = () => null;
  calls.length = 0;
  await retryBusy(() => db.delete(eventRecords));
  await retryBusy(() => db.delete(kv).where(inArray(kv.key, ['event-records:state', 'event-records:error'])));
};
test.beforeEach(clean);
test.afterAll(async () => {
  await clean();
  await new Promise((resolve) => server.close(resolve));
});

const DAY = 86400000;
// Under way, so it's the first to publish.
async function makeEvent(name) {
  const [event] = await retryBusy(() =>
    db
      .insert(events)
      .values({
        name: `${name} ${Date.now() % 100000}`,
        startsAt: new Date(Date.now() - 400 * DAY),
        endsAt: new Date(Date.now() + DAY),
        city: 'Nantes',
        countryCode: 'FR',
        searchText: searchText('x'),
      })
      .returning()
  );
  return event;
}
const rowOf = async (event) => (await retryBusy(() => db.select().from(eventRecords).where(eq(eventRecords.eventId, event.id))))[0];
const writes = (event, method = 'putRecord') =>
  calls.filter((call) => call.method === `com.atproto.repo.${method}` && (method === 'deleteRecord' || call.body.record.name === event.name));

async function publish(page) {
  await page.goto('/admin/event-records');
  await page.getByRole('button', { name: 'Publish some now' }).click();
  await expect(page.getByTestId('event-records-result')).toContainText(/\d+ done/);
}
const lineOf = (page, event) => page.getByTestId('event-record').filter({ hasText: event.name });

test('nothing is published until an admin starts it; then an event is published, updated and deleted', async ({ page }) => {
  const event = await makeEvent('Lanterne Jam');
  const [host] = await retryBusy(() => db.insert(organizations).values({ name: 'Lanterne Host', type: 'studio', searchText: searchText('x') }).returning());
  await retryBusy(() => db.insert(organizationEvents).values({ organizationId: host.id, eventId: event.id }));
  try {
    await signIn(page, ADMIN);
    // Paused: shown, not published, even when asked directly.
    await page.goto('/admin/event-records');
    await expect(page.getByTestId('event-records-state')).toHaveText('Paused');
    await expect(lineOf(page, event)).toContainText('To publish');
    await expect(page.getByRole('button', { name: 'Publish some now' })).toHaveCount(0);
    await page.request.post('/admin/event-records', { form: { intent: 'publish' } });
    expect(calls).toHaveLength(0);

    await page.getByRole('button', { name: 'Start publishing' }).click();
    await expect(page.getByTestId('event-records-state')).toHaveText('Publishing');
    await publish(page);
    expect(calls[0]).toMatchObject({ method: 'com.atproto.server.createSession', body: { identifier: 'indieco.test' } });
    expect(writes(event)).toHaveLength(1);
    const [first] = writes(event);
    expect(first.auth).toBe('Bearer e2e-token');
    expect(first.body).toMatchObject({
      repo: 'did:plc:indieco',
      collection: COLLECTION,
      rkey: expect.stringMatching(/^[2-7a-z]{13}$/),
      record: { $type: COLLECTION, mode: `${COLLECTION}#inperson`, status: `${COLLECTION}#scheduled`, locations: [{ locality: 'Nantes', country: 'FR' }] },
    });
    expect(first.body.record.description).toContain('Hosted by Lanterne Host. Listed by the Indie Collective community: https://');
    expect(first.body.record.uris[0].uri).toMatch(new RegExp(`/event/${event.id}$`));
    expect(await rowOf(event)).toMatchObject({ uri: `at://did:plc:indieco/${COLLECTION}/${first.body.rkey}`, cid: expect.any(String), error: null });

    await page.goto('/admin/event-records');
    await expect(lineOf(page, event)).toContainText('Up to date');
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);

    // Saved without a change: not written again. Cancelled: the same record, updated.
    await retryBusy(() => db.update(events).set({ updatedAt: new Date() }).where(eq(events.id, event.id)));
    await page.reload();
    await expect(lineOf(page, event)).toContainText('Up to date');
    await retryBusy(() => db.update(events).set({ status: 'canceled' }).where(eq(events.id, event.id)));
    await publish(page);
    expect(writes(event)).toHaveLength(2);
    expect(writes(event)[1].body).toMatchObject({ rkey: first.body.rkey, record: { status: `${COLLECTION}#cancelled` } });

    // Over: its record stays, with its last change.
    await retryBusy(() => db.update(events).set({ endsAt: new Date(Date.now() - DAY) }).where(eq(events.id, event.id)));
    await publish(page);
    expect(writes(event)).toHaveLength(3);
    await page.goto('/admin/event-records');
    await expect(lineOf(page, event)).toContainText('Up to date');
    expect(writes(event, 'deleteRecord')).toHaveLength(0);

    // Deleted: deleted there too.
    await retryBusy(() => db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, event.id)));
    await publish(page);
    expect(writes(event, 'deleteRecord').map((call) => call.body)).toEqual([{ repo: 'did:plc:indieco', collection: COLLECTION, rkey: first.body.rkey }]);
    expect(await rowOf(event)).toBeUndefined();

    // Paused again: nothing more is written.
    await page.goto('/admin/event-records');
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.getByTestId('event-records-state')).toHaveText('Paused');
  } finally {
    await retryBusy(() => db.delete(events).where(eq(events.id, event.id)));
    await retryBusy(() => db.delete(organizations).where(eq(organizations.id, host.id)));
  }
});

test('a failure is shown, holds nothing up, and is retried as the same record', async ({ page }) => {
  const refused = await makeEvent('Refused Jam');
  const other = await makeEvent('Other Jam');
  try {
    await signIn(page, ADMIN);
    await page.request.post('/admin/event-records', { form: { intent: 'start' } });
    refuse = (method, body) => (body.record?.name === refused.name ? 400 : null);
    await publish(page);
    expect(writes(other)).toHaveLength(1);
    await expect(lineOf(page, refused)).toContainText('400');
    const { rkey } = await rowOf(refused);

    // Refused sign-in: said, and nothing is tried.
    refuse = (method) => (method.endsWith('createSession') ? 401 : null);
    await publish(page);
    await expect(page.getByText("Couldn't sign in to the Indie Collective account")).toBeVisible();
    expect(writes(refused)).toHaveLength(1);

    // The server's back: until it's this one's turn again.
    refuse = () => null;
    await expect(async () => {
      await publish(page);
      expect(writes(refused).filter((call) => call.status === 200)).toHaveLength(1);
    }).toPass();
    expect(writes(refused).map((call) => call.body.rkey)).toEqual([rkey, rkey]);
    expect(await rowOf(refused)).toMatchObject({ rkey, error: null });
    await expect(page.getByText("Couldn't sign in")).toHaveCount(0);
  } finally {
    await retryBusy(() => db.delete(events).where(inArray(events.id, [refused.id, other.id])));
  }
});

test('only admins see it', async ({ page }) => {
  await signIn(page, MEMBER);
  expect((await page.goto('/admin/event-records')).status()).toBe(404);
  expect((await page.request.post('/admin/event-records', { form: { intent: 'start' } })).status()).toBe(404);
});
