import { expect, test, watchErrors, waitForHydration, ADMIN, MEMBER, signIn } from './helpers';

// #344: the interface in English or French, on the same URLs.

test.describe('a French browser', () => {
  test.use({ locale: 'fr-FR' });

  test('gets the interface in French, the same before and after hydration', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/games', { waitUntil: 'networkidle' });
    expect(await page.locator('html').getAttribute('lang')).toBe('fr');
    await expect(page.getByRole('heading', { name: 'Jeux', level: 1 })).toBeVisible();
    await expect(page.getByText(/à ce jour\.$/)).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Principal' });
    await expect(nav.getByRole('link', { name: 'Événements' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'À propos' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('gets records’ pages in French, down to the months', async ({ page }) => {
    await signIn(page, MEMBER);
    const errors = watchErrors(page);
    await page.goto('/games');
    await page.locator('main a[href^="/game/"]').first().click();
    await expect(page.getByRole('heading', { name: 'Fait par' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Chronologie' })).toBeVisible();
    await expect(page.getByLabel('Mois').locator('option').nth(3)).toHaveText('mars');

    await page.goto('/events');
    await page.locator('main a[href^="/event/"]').first().click();
    await expect(page.getByText(/^Événement · /)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Organisateurs' })).toBeVisible();
    await waitForHydration(page);
    expect(errors).toEqual([]);
  });

  test('gets the add forms in French', async ({ page }) => {
    await signIn(page, MEMBER);
    const errors = watchErrors(page);
    await page.goto('/games/create');
    await expect(page.getByRole('heading', { name: 'Ajouter un jeu', level: 1 })).toBeVisible();
    await expect(page.getByLabel('Partir d’un lien')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Envoyer' })).toBeVisible();
    await page.goto('/events/create');
    await expect(page.getByLabel('Début')).toBeVisible();
    await expect(page.getByLabel(/^Fin\b/)).toBeVisible();
    await waitForHydration(page);
    expect(errors).toEqual([]);
  });

  test('gets the home page, search and countries in French', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('La scène du jeu indé, cartographiée par sa communauté');
    await page.goto('/search?q=zzzzqx');
    await expect(page.getByText('Rien ne correspond à « zzzzqx ».')).toBeVisible();
    await page.goto('/countries');
    await expect(page.getByRole('heading', { name: 'Pays', level: 1 })).toBeVisible();
    // The continents in the key, which depend on the seed's countries.
    await expect(
      page.getByText(/^(Europe|Amérique du Nord|Amérique du Sud|Asie|Océanie|Afrique|Antarctique)$/).first()
    ).toBeVisible();
    await page.goto('/missions');
    await expect(page.getByRole('heading', { name: 'Jeux', level: 2 })).toBeVisible();
    await expect(page.getByText(/^Manque : /).first()).toBeVisible();
    await waitForHydration(page);
    expect(errors).toEqual([]);
  });
});

test('the language chosen in the footer is remembered', async ({ page }) => {
  await page.goto('/events');
  await waitForHydration(page);
  await expect(page.getByRole('heading', { name: 'Events', level: 1 })).toBeVisible();
  await page.getByLabel('Language').selectOption('fr');
  await expect(page).toHaveURL(/\/events$/);
  await expect(page.getByRole('heading', { name: 'Événements', level: 1 })).toBeVisible();

  // Still French on another page, until changed back.
  await page.goto('/studios');
  await expect(page.getByRole('heading', { name: 'Studios', level: 1 })).toBeVisible();
  await expect(page.getByText(/Des studios de jeux indépendants/)).toBeVisible();
  await waitForHydration(page);
  await page.getByLabel('Langue').selectOption('en');
  await expect(page.getByText(/Indie game studios around the world/)).toBeVisible();
});

// #373: Breton is a draft until reviewed, so its flag shows it to admins only.
test.describe('a Breton browser', () => {
  test.use({ locale: 'br-FR' });

  test('gets English and no Breton option, until an admin', async ({ page }) => {
    await page.goto('/events');
    expect(await page.locator('html').getAttribute('lang')).toBe('en');
    await expect(page.getByRole('heading', { name: 'Events', level: 1 })).toBeVisible();
    await expect(page.getByLabel('Language').locator('option[value="br"]')).toHaveCount(0);

    await signIn(page, ADMIN);
    await page.goto('/events');
    await waitForHydration(page);
    expect(await page.locator('html').getAttribute('lang')).toBe('br');
    await expect(page.getByRole('heading', { name: 'Darvoudoù', level: 1 })).toBeVisible();
    await expect(page.getByLabel('Yezh').locator('option[value="br"]')).toHaveText('Brezhoneg');
    await page.getByLabel('Yezh').selectOption('en');
    await expect(page.getByRole('heading', { name: 'Events', level: 1 })).toBeVisible();
  });
});
