import { expect, test } from './helpers';

// #327: game, event and organisation pages can be shared, with plain links.
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

for (const list of ['/games', '/events', '/studios']) {
  test(`a page from ${list} can be shared to Bluesky and copied`, async ({ page }) => {
    await page.goto(list);
    await page.locator('main a[href^="/game/"], main a[href^="/event/"], main a[href^="/org/"]').first().click();
    await expect(page).toHaveURL(/\/(game|event|org)\//);
    await expect(page.getByRole('button', { name: 'Share' })).toBeVisible();
    const title = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
    const url = page.url();
    // Opened networks are recorded instead of opening a tab.
    await page.evaluate(() => {
      window.opened = [];
      window.open = (href) => window.opened.push(href);
    });

    await page.getByRole('button', { name: 'Share' }).click();
    await page.getByRole('menuitem', { name: 'Bluesky' }).click();
    const [bluesky] = await page.evaluate(() => window.opened);
    expect(new URL(bluesky).searchParams.get('text')).toBe(`${title} on Indie Collective ${url}`);

    await page.getByRole('button', { name: 'Share' }).click();
    await page.getByRole('menuitem', { name: 'Copy link' }).click();
    await expect(page.getByText('Link copied')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  });
}

// #408: in a dialog, not the browser's prompt; asked once, then shared to straight away.
test('Mastodon asks for the server once, then remembers it', async ({ page }) => {
  await page.goto('/games');
  await page.locator('main a[href^="/game/"]').first().click();
  await expect(page).toHaveURL(/\/game\//);
  await page.evaluate(() => {
    window.opened = [];
    window.open = (href) => window.opened.push(href);
  });
  page.on('dialog', () => {
    throw new Error('The browser prompt is back');
  });

  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('menuitem', { name: 'Mastodon', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Share to Mastodon' });
  // Dialogs have a visible ✕ (their close trigger rendered nothing before).
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('menuitem', { name: 'Mastodon', exact: true }).click();
  await dialog.getByLabel('Your Mastodon server').fill('https://piaille.fr/');
  await dialog.getByRole('button', { name: 'Share' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('menuitem', { name: 'Mastodon', exact: true }).click();
  await expect(dialog).toBeHidden();

  const opened = await page.evaluate(() => window.opened);
  expect(opened).toHaveLength(2);
  for (const href of opened) expect(href).toMatch(/^https:\/\/piaille\.fr\/share\?text=/);

  // And it can be changed.
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('menuitem', { name: /Mastodon server: piaille\.fr/ }).click();
  await expect(dialog.getByLabel('Your Mastodon server')).toHaveValue('piaille.fr');
  await dialog.getByLabel('Your Mastodon server').fill('@me@mastodon.social');
  await dialog.getByRole('button', { name: 'Share' }).click();
  expect((await page.evaluate(() => window.opened))[2]).toMatch(/^https:\/\/mastodon\.social\/share\?text=/);
});
