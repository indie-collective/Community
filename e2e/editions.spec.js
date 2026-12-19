import { and, eq, inArray, like } from 'drizzle-orm';

import { db, duplicatePairs, events, organizationEvents, organizations, retryBusy, searchText, venues } from './db.js';
import { expect, test, ADMIN, MEMBER, signIn, waitForHydration } from './helpers';

// #394: editions of recurring events are linked without searching for them.

let tag;
let org;

test.beforeEach(() => {
  // Letters only: a number at the end would be an edition's.
  tag = `Fest${[...String(Date.now() % 10000000)].map((digit) => 'abcdefghij'[digit]).join('')}`;
  org = null;
});
test.afterEach(async () => {
  const made = await retryBusy(() => db.select().from(events).where(like(events.name, `${tag}%`)));
  const ids = made.map((event) => event.id);
  if (ids.length) {
    await retryBusy(() => db.delete(duplicatePairs).where(inArray(duplicatePairs.firstId, ids)));
    await retryBusy(() => db.delete(events).where(inArray(events.id, ids)));
  }
  if (org) await retryBusy(() => db.delete(organizations).where(eq(organizations.id, org.id)));
});

async function insertEvent(name, start, more = {}) {
  const startsAt = new Date(start);
  const [event] = await retryBusy(() =>
    db
      .insert(events)
      .values({ name, slug: name.toLowerCase().replaceAll(' ', '-'), startsAt, endsAt: new Date(startsAt.getTime() + 86400000), searchText: searchText(name), ...more })
      .returning()
  );
  return event;
}
const named = async (name) => (await retryBusy(() => db.select().from(events).where(eq(events.name, name))))[0];

async function fillDates(page, year) {
  await page.locator('#start').fill(`${year}-05-01T10:00`);
  await page.locator('#end').fill(`${year}-05-03T18:00`);
}
const submit = (page) => page.getByRole('button', { name: /submit/i }).click();

test('adding an edition finds the one before it, which can be changed', async ({ page }) => {
  const first = await insertEvent(`${tag} 2024`, '2024-05-01T10:00:00Z');
  const second = await insertEvent(`${tag} 2025`, '2025-05-01T10:00:00Z');
  await signIn(page, MEMBER);
  await page.goto('/events/create');
  await waitForHydration(page);
  await page.getByLabel('Where', { exact: true }).selectOption('online');
  const chosen = page.locator('[name=previous_edition_id]');

  await page.getByLabel('Name').fill(`${tag} 2026`);
  await expect(chosen).toHaveValue(second.id);
  await expect(page.getByText(`We found ${second.name} by its name.`)).toBeVisible();
  // It follows the date: an older one being filled in.
  await fillDates(page, 2025);
  await page.locator('#start').fill('2025-01-10T10:00');
  await expect(chosen).toHaveValue(first.id);
  await fillDates(page, 2026);
  await expect(chosen).toHaveValue(second.id);
  await submit(page);
  await expect(page).toHaveURL(new RegExp(`/event/${tag.toLowerCase()}-2026$`));
  await expect(page.getByRole('heading', { name: 'Editions' })).toBeVisible();
  expect((await named(`${tag} 2026`)).previousEditionId).toBe(second.id);

  // Not the same event: cleared, it stays so.
  await page.goto('/events/create');
  await waitForHydration(page);
  await page.getByLabel('Where', { exact: true }).selectOption('online');
  await page.getByLabel('Name').fill(`${tag} 2027`);
  await expect(chosen).not.toHaveValue('');
  await page.getByRole('button', { name: 'Change' }).click();
  await fillDates(page, 2027);
  await expect(chosen).toHaveValue('');
  await submit(page);
  await expect(page).toHaveURL(new RegExp(`/event/${tag.toLowerCase()}-2027$`));
  expect((await named(`${tag} 2027`)).previousEditionId).toBeNull();
});

test('the next edition starts from the last one, with its organisers', async ({ page }) => {
  const last = await insertEvent(`${tag} 2025`, '2025-05-01T10:00:00Z', {
    attendance: 'online',
    timeZone: 'Europe/Paris',
    onlineUrl: 'https://stream.example/live',
    site: 'https://fest.example/',
    ticketUrl: 'https://tickets.example/2025',
    about: 'Last year.',
  });
  [org] = await retryBusy(() => db.insert(organizations).values({ name: `Hosts ${tag}`, type: 'association', searchText: 'x' }).returning());
  await retryBusy(() => db.insert(organizationEvents).values({ eventId: last.id, organizationId: org.id }));

  await signIn(page, MEMBER);
  await page.goto(`/event/${last.slug}`);
  await waitForHydration(page);
  const next = page.getByRole('menuitem', { name: 'Create the next edition' });
  await expect(async () => {
    await page.getByRole('button', { name: 'More actions' }).click();
    await expect(next).toBeVisible({ timeout: 1000 });
  }).toPass();
  await next.click();
  await expect(page.getByLabel('Name')).toHaveValue(`${tag} 2026`);
  await waitForHydration(page);
  await expect(page.getByLabel('Website')).toHaveValue('https://fest.example/');
  await expect(page.getByLabel('Tickets')).toHaveValue('');
  await expect(page.getByLabel('About')).toHaveValue('');
  await expect(page.getByRole('checkbox', { name: org.name })).toBeChecked();
  await fillDates(page, 2026);
  await submit(page);
  await expect(page).toHaveURL(new RegExp(`/event/${tag.toLowerCase()}-2026$`));
  await expect(page.getByRole('link', { name: org.name }).first()).toBeVisible();
  const made = await named(`${tag} 2026`);
  expect(made).toMatchObject({ previousEditionId: last.id, onlineUrl: 'https://stream.example/live', ticketUrl: null, timeZone: 'Europe/Paris' });

  // Only the latest edition has a next one to create.
  await page.goto(`/event/${last.slug}`);
  await waitForHydration(page);
  await expect(async () => {
    await page.getByRole('button', { name: 'More actions' }).click();
    await expect(page.getByRole('menuitem', { name: 'Report a duplicate' })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(next).toHaveCount(0);
});

test('the next edition of an event at a venue is at that venue', async ({ page }) => {
  const place = { countryCode: 'FR', region: 'Bretagne', city: 'Rennes', street: '1 rue du Jeu', latitude: 48.11, longitude: -1.68 };
  const [venue] = await retryBusy(() =>
    db.insert(venues).values({ name: `Hall ${tag}`, slug: `hall-${tag.toLowerCase()}`, searchText: 'x', ...place }).returning()
  );
  try {
    const last = await insertEvent(`${tag} 2025`, '2025-05-01T10:00:00Z', { venueId: venue.id, ...place });
    await signIn(page, MEMBER);
    await page.goto(`/events/create?after=${last.id}`);
    await waitForHydration(page);
    await fillDates(page, 2026);
    await submit(page);
    await expect(page).toHaveURL(new RegExp(`/event/${tag.toLowerCase()}-2026$`));
    await expect(page.getByRole('link', { name: venue.name }).first()).toBeVisible();
    expect(await named(`${tag} 2026`)).toMatchObject({ venueId: venue.id, city: 'Rennes', timeZone: 'Europe/Paris', previousEditionId: last.id });
  } finally {
    await retryBusy(() => db.update(events).set({ venueId: null }).where(eq(events.venueId, venue.id)));
    await retryBusy(() => db.delete(venues).where(eq(venues.id, venue.id)));
  }
});

test('an admin links existing editions, and dismisses what isn’t a series', async ({ page, newPage }) => {
  const one = await insertEvent(`${tag} 2023`, '2023-05-01T10:00:00Z', { city: 'Rennes' });
  const two = await insertEvent(`${tag} 2024`, '2024-05-01T10:00:00Z', { city: 'Rennes' });
  const away = await insertEvent(`${tag} 2025`, '2025-05-01T10:00:00Z', { city: 'Lyon' });

  const member = await newPage();
  await signIn(member, MEMBER);
  expect((await member.goto('/admin/editions')).status()).toBe(404);

  await signIn(page, ADMIN);
  await page.goto('/admin/editions');
  await waitForHydration(page);
  const row = (event, previous) => page.getByTestId('edition').filter({ has: page.getByRole('checkbox', { name: `${event.name} follows ${previous.name}` }) });
  await expect(row(two, one).getByRole('checkbox')).toBeChecked();
  // Another city: not chosen for them.
  await expect(row(away, two).getByRole('checkbox')).not.toBeChecked();
  await row(away, two).getByRole('button', { name: /aren't the same series$/ }).click();
  await expect(row(away, two)).toHaveCount(0);

  // Only this test's: others' events may be listed too.
  for (const box of await page.getByRole('checkbox', { checked: true }).all()) {
    if (!(await box.getAttribute('aria-label')).startsWith(tag)) await box.uncheck({ force: true });
  }
  await page.getByRole('button', { name: 'Link the chosen ones' }).click();
  await expect(page.getByText('1 edition linked')).toBeVisible();
  await expect(row(two, one)).toHaveCount(0);
  const linked = await retryBusy(() => db.select().from(events).where(and(eq(events.id, two.id), eq(events.previousEditionId, one.id))));
  expect(linked).toHaveLength(1);
  expect((await named(away.name)).previousEditionId).toBeNull();
});
