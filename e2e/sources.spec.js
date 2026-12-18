import AxeBuilder from '@axe-core/playwright';
import { and, desc, eq, inArray } from 'drizzle-orm';

import { changes, db, events, games, idFromPath, organizations, people, retryBusy, searchText, sources, sourceStops, suggestions, venues } from './db.js';
import { expect, test, ADMIN, MEMBER, signIn, waitForHydration } from './helpers';

// #338: filling records in from their pages elsewhere. A local stand-in
// serves web pages and Steam's store API.

const BASE = 'http://127.0.0.1:3193';
const ld = (item) => `<script type="application/ld+json">${JSON.stringify(item)}</script>`;
const PAGES = {
  '/studio': `<html><head><title>Lanterne Studio</title><meta property="og:description" content="Lanterne makes cosy games in Nantes.">${ld({
    '@type': 'Organization',
    name: 'Lanterne Studio',
    sameAs: ['https://bsky.app/profile/lanterne.bsky.social'],
  })}</head></html>`,
  '/event': `<html><head>${ld({
    '@type': 'Event',
    name: 'Lanterne Jam 2031',
    description: 'A weekend jam.',
    startDate: '2031-04-04T18:00:00+02:00',
    endDate: '2031-04-06T20:00:00+02:00',
    location: { '@type': 'Place', name: 'La Fabrique', address: { addressLocality: 'Nantes', addressCountry: 'FR' } },
    offers: { url: `${BASE}/tickets` },
  })}</head></html>`,
};
const STEAM = {
  77: { success: true, data: { name: 'Lantern Quest', short_description: 'A <i>tiny</i> quest.', website: 'https://lanternquest.example', header_image: 'https://example/header.jpg' } },
};

let server;
test.beforeAll(async () => {
  const { createServer } = await import('node:http');
  server = createServer((req, res) => {
    const url = new URL(req.url, BASE);
    if (url.pathname === '/steam/appdetails') {
      const id = url.searchParams.get('appids');
      // A website of its own each time: one game per website (#346).
      const app = STEAM[id] && { ...STEAM[id], data: { ...STEAM[id].data, website: `https://lanternquest${Date.now()}.example` } };
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ [id]: app ?? { success: false } }));
      return;
    }
    const page = PAGES[url.pathname];
    if (!page) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
  });
  await new Promise((resolve) => server.listen(3193, '127.0.0.1', resolve));
});
test.afterAll(() => new Promise((resolve) => server.close(resolve)));

test('a game added from its Steam page is filled in, and remembers the page', async ({ page }) => {
  const name = `Lantern Quest ${Date.now() % 100000}`;
  try {
    await signIn(page, MEMBER);
    await page.goto('/games/create');
    await waitForHydration(page);
    await page.getByLabel('Start from a link').fill('https://store.steampowered.com/app/77/Lantern_Quest/');
    await page.getByRole('button', { name: 'Fill in' }).click();
    await expect(page.getByTestId('prefilled')).toContainText('Filled in from Steam');
    await expect(page.getByLabel(/^name/i)).toHaveValue('Lantern Quest');
    await page.getByLabel(/^name/i).fill(name);
    await page.getByRole('button', { name: /submit/i }).click();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page.getByText('A tiny quest.')).toBeVisible();

    const [game] = await retryBusy(() => db.select().from(games).where(eq(games.name, name)));
    expect(game.site).toMatch(/^https:\/\/lanternquest\d+\.example$/);
    const linked = await retryBusy(() => db.select().from(sources).where(eq(sources.recordId, game.id)));
    expect(linked.map((source) => [source.source, source.url])).toEqual([['steam', 'https://store.steampowered.com/app/77/']]);
  } finally {
    // Even when it failed half-way: a leftover game would be the games list's first.
    const made = await retryBusy(() => db.select().from(games).where(eq(games.name, name)));
    for (const game of made) {
      await retryBusy(() => db.delete(sources).where(eq(sources.recordId, game.id)));
      await retryBusy(() => db.delete(games).where(eq(games.id, game.id)));
    }
  }
});


test('an event form is filled in from its page: name, times where it happens, tickets', async ({ page }) => {
  await signIn(page, MEMBER);
  await page.goto('/events/create');
  await waitForHydration(page);
  await page.getByLabel('Start from a link').fill(`${BASE}/event`);
  await page.getByRole('button', { name: 'Fill in' }).click();
  await expect(page.getByTestId('prefilled')).toContainText('Place: La Fabrique, Nantes');
  await expect(page.getByLabel(/^name/i)).toHaveValue('Lanterne Jam 2031');
  await expect(page.getByLabel(/^start\*?$/i)).toHaveValue('2031-04-04T18:00');
  await expect(page.getByLabel(/^end\*?$/i)).toHaveValue('2031-04-06T20:00');
  await expect(page.getByLabel('Tickets')).toHaveValue(`${BASE}/tickets`);
});

// #390: the page names the venue: kept, then recognised the next time.
test('an event filled in from its page keeps its venue, and the next one finds it', async ({ page }) => {
  await signIn(page, MEMBER);
  const add = async () => {
    await page.goto('/events/create');
    await waitForHydration(page);
    await page.getByLabel('Start from a link').fill(`${BASE}/event`);
    await page.getByRole('button', { name: 'Fill in' }).click();
    await expect(page.getByTestId('prefilled')).toContainText('La Fabrique');
    await page.getByRole('button', { name: /submit/i }).click();
    await expect(page.getByRole('heading', { name: 'Lanterne Jam 2031', level: 1 })).toBeVisible();
    return (await db.select().from(events).where(eq(events.id, await idFromPath(new URL(page.url()).pathname))))[0];
  };
  const made = [];
  let venue;
  try {
    made.push(await add());
    [venue] = await db.select().from(venues).where(eq(venues.name, 'La Fabrique'));
    expect(venue).toMatchObject({ city: 'Nantes', countryCode: 'FR' });
    expect(made[0]).toMatchObject({ venueId: venue.id, city: 'Nantes', countryCode: 'FR' });
    await expect(page.getByRole('link', { name: 'La Fabrique', exact: true })).toBeVisible();

    made.push(await add());
    expect(made[1].venueId).toBe(venue.id);
    expect(await db.select().from(venues).where(eq(venues.name, 'La Fabrique'))).toHaveLength(1);
  } finally {
    for (const event of made) {
      await retryBusy(() => db.delete(sources).where(eq(sources.recordId, event.id)));
      await retryBusy(() => db.delete(events).where(eq(events.id, event.id)));
    }
    if (venue) await retryBusy(() => db.delete(venues).where(eq(venues.id, venue.id)));
  }
});

// ---------------------------------------------------------------------------
// #425: what sources would change is suggested, for an admin to decide.

const ABOUT = 'Lanterne makes cosy games in Nantes.';
const HANDLE = 'lanterne.bsky.social';

// Studios whose website is the stand-in's studio page, deleted after `run`.
async function withStudios(names, run) {
  const stamp = Date.now() % 100000;
  const made = await retryBusy(() =>
    db
      .insert(organizations)
      .values(names.map((name) => ({ name: `${name} ${stamp}`, type: 'studio', site: `${BASE}/studio?${name}${stamp}`, searchText: searchText('x') })))
      .returning()
  );
  const ids = made.map((org) => org.id);
  try {
    await run(made);
  } finally {
    await retryBusy(() => db.delete(sourceStops).where(inArray(sourceStops.recordId, ids)));
    await retryBusy(() => db.delete(sources).where(inArray(sources.recordId, ids)));
    await retryBusy(() => db.delete(changes).where(inArray(changes.recordId, ids)));
    await retryBusy(() => db.delete(organizations).where(inArray(organizations.id, ids)));
  }
}

const orgNow = async (id) => (await retryBusy(() => db.select().from(organizations).where(eq(organizations.id, id))))[0];

// Reads a record's sources now, as the hourly job does.
async function read(page, org, count = 1) {
  await page.goto('/admin/sources');
  await page.getByLabel('Record').fill(`organization:${org.id}`);
  await page.getByRole('button', { name: 'Read the stalest now' }).click();
  await expect(page.getByTestId('sources-result')).toContainText(`read ${count}`);
}

const cardOf = (page, org) => page.getByTestId('suggestion-record').filter({ hasText: org.name });

test('reading a website suggests changes and writes nothing; an admin accepts them', async ({ page }) => {
  await withStudios(['Empty', 'Cleared'], async ([empty, cleared]) => {
    // Someone emptied the second one's description on purpose.
    await retryBusy(() =>
      db.insert(changes).values({ operation: 'update', tableName: 'organizations', recordId: cleared.id, data: { v: 2, before: { about: 'Old' }, after: { about: null } } })
    );
    await signIn(page, ADMIN);
    await read(page, empty);
    await read(page, cleared);
    expect(await orgNow(empty.id)).toMatchObject({ about: null, bskyHandle: null });

    await page.goto('/admin/changes');
    await page.getByRole('link', { name: /^Suggestions \([1-9]/ }).click();
    await expect(page).toHaveURL(/\/admin\/suggestions$/);
    // What someone edited isn't suggested.
    await expect(cardOf(page, cleared).getByTestId('suggestion-bsky_handle')).toBeVisible();
    await expect(cardOf(page, cleared).getByTestId('suggestion-about')).toHaveCount(0);
    const about = cardOf(page, empty).getByTestId('suggestion-about');
    await expect(about).toContainText('Empty');
    await expect(about).toContainText(ABOUT);

    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);

    await cardOf(page, empty).getByRole('button', { name: /^Accept all/ }).click();
    await expect(page.getByTestId('suggestions-result')).toContainText('Accepted 2 changes.');
    await expect(cardOf(page, empty)).toHaveCount(0);
    expect(await orgNow(empty.id)).toMatchObject({ about: ABOUT, bskyHandle: HANDLE });

    // In the change log, by the admin, naming its source; its page credits it.
    const [admin] = await retryBusy(() => db.select().from(people).where(eq(people.email, ADMIN)));
    const [change] = await retryBusy(() =>
      db.select().from(changes).where(and(eq(changes.recordId, empty.id), eq(changes.authorId, admin.id))).orderBy(desc(changes.createdAt))
    );
    expect(change.data).toMatchObject({ source: 'website', source_url: empty.site, before: { about: null }, after: { about: ABOUT } });
    await page.goto(`/org/${empty.id}`);
    await expect(page.getByTestId('source-credit')).toHaveText(/^Description from its website/);

    // And it can be undone, then isn't suggested again.
    await page.goto('/admin/changes');
    await page.getByTestId('change').filter({ hasText: empty.name }).first().getByRole('button', { name: /^Undo/ }).click();
    await expect(page.getByTestId('moderation-result')).toContainText('Undone.');
    expect((await orgNow(empty.id)).about).toBeNull();
    await read(page, empty);
    await page.goto('/admin/suggestions');
    await expect(cardOf(page, empty)).toHaveCount(0);
  });
});

test('a suggestion can be corrected or rejected, and what changes at the source is suggested', async ({ page }) => {
  await withStudios(['Decided', 'Filled'], async ([decided, filled]) => {
    await signIn(page, ADMIN);
    await read(page, decided);
    await page.goto('/admin/suggestions');
    const card = cardOf(page, decided);
    await card.getByRole('button', { name: /^Reject: Bluesky/ }).click();
    await expect(page.getByTestId('suggestions-result')).toContainText('Rejected 1 change.');
    await card.getByRole('button', { name: /^Edit: Description/ }).click();
    await card.getByRole('textbox', { name: 'After' }).fill('Cosy games, corrected.');
    await card.getByRole('button', { name: /^Accept: Description/ }).click();
    await expect(page.getByTestId('suggestions-result')).toContainText('Accepted 1 change.');
    expect(await orgNow(decided.id)).toMatchObject({ about: 'Cosy games, corrected.', bskyHandle: null });
    // Neither comes back: one was rejected, the other is the admin's now.
    await read(page, decided);
    await page.goto('/admin/suggestions');
    await expect(card).toHaveCount(0);

    // Filled from its website, which has changed since.
    await retryBusy(() => db.update(organizations).set({ about: 'Lanterne makes games.', bskyHandle: HANDLE }).where(eq(organizations.id, filled.id)));
    await retryBusy(() =>
      db.insert(sources).values({ recordType: 'organization', recordId: filled.id, source: 'website', url: filled.site, filled: { about: 'Lanterne makes games.' } })
    );
    await read(page, filled);
    await page.goto('/admin/suggestions');
    const about = cardOf(page, filled).getByTestId('suggestion-about');
    await expect(about).toContainText('Lanterne makes games.');
    await expect(about.locator('ins').first()).toContainText('cosy');

    // Edited in the meantime: not overwritten without looking again.
    await retryBusy(() => db.update(organizations).set({ about: 'Edited since.' }).where(eq(organizations.id, filled.id)));
    await about.getByRole('button', { name: /^Accept/ }).click();
    await expect(about.getByRole('alert')).toContainText('This changed since it was suggested');
    await expect(about).toContainText('Edited');
    expect((await orgNow(filled.id)).about).toBe('Edited since.');
    await about.getByRole('button', { name: /^Accept/ }).click();
    await expect(page.getByTestId('suggestions-result')).toContainText('Accepted 1 change.');
    expect((await orgNow(filled.id)).about).toBe(ABOUT);
  });
});

test('an admin stops a record’s updates, starts them again, and changes or removes its source', async ({ page }) => {
  await withStudios(['Stopped'], async ([org]) => {
    const card = cardOf(page, org);
    await signIn(page, ADMIN);
    await read(page, org);
    await page.goto('/admin/suggestions');
    await card.getByRole('button', { name: /^Stop updating/ }).click();
    await expect(card).toHaveCount(0);
    const stopped = page.getByTestId('stopped-record').filter({ hasText: org.name });
    await expect(stopped).toBeVisible();
    await read(page, org, 0);

    await page.goto('/admin/suggestions');
    await stopped.getByRole('button', { name: /^Update again/ }).click();
    await expect(stopped).toHaveCount(0);
    await read(page, org);

    // Another page instead: read at once; the old one's suggestions go.
    await page.goto('/admin/suggestions');
    await card.getByText('Change the source').click();
    await card.getByLabel(/^New source/).fill('not a link at all');
    await card.getByRole('button', { name: 'Read this instead' }).click();
    await expect(card.getByRole('alert')).toContainText("isn't a link");
    await card.getByLabel(/^New source/).fill(`${BASE}/studio?other`);
    await card.getByRole('button', { name: 'Read this instead' }).click();
    await expect(page.getByTestId('suggestions-result')).toContainText('Source changed');
    await expect(card.getByTestId('suggestion-source')).toContainText('/studio?other');
    const waiting = () => retryBusy(() => db.select().from(suggestions).where(and(eq(suggestions.recordId, org.id), eq(suggestions.status, 'pending'))));
    expect((await waiting()).length).toBeGreaterThan(0);

    // Removed: no source left, and its website isn't linked again by itself.
    await card.getByText('Change the source').click();
    await card.getByRole('button', { name: 'Remove this source' }).click();
    await expect(card).toHaveCount(0);
    expect(await waiting()).toHaveLength(0);
    await read(page, org, 0);
  });
});

test('only admins see the suggestions', async ({ page }) => {
  await signIn(page, MEMBER);
  expect((await page.goto('/admin/suggestions')).status()).toBe(404);
  expect((await page.request.post('/admin/suggestions', { form: { intent: 'stop', record: 'game:x' } })).status()).toBe(404);
});
