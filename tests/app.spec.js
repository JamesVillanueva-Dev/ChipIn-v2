// The app as a whole: home screen, help, saving games on the device, and loading only its own files.
import { test, expect, startGame, pot, sheet } from './fixtures.js';

test('opens on an empty home screen', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('ChipIn');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ChipIn');
  await expect(page.getByText('No games yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
});

test('help opens, and closes with the × or Escape', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'How ChipIn works' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'How ChipIn works' })).toBeVisible();
  await expect(sheet(page)).toContainText('Leaving early?');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();

  await page.getByRole('button', { name: 'How ChipIn works' }).click();
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await expect(sheet(page)).toBeHidden();
});

test('a game in progress survives a reload and comes back open', async ({ page }) => {
  await startGame(page, { name: 'Friday' });
  await page.getByRole('button', { name: 'Add a rebuy' }).click();
  await sheet(page).getByRole('button', { name: 'Ben', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Add $10 rebuy for Ben' }).click();
  await expect(pot(page)).toHaveText('$40.00');

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Friday');
  await expect(pot(page)).toHaveText('$40.00');

  await page.getByRole('button', { name: 'Games' }).click();
  await expect(page.getByRole('button', { name: /Friday/ })).toContainText('Playing now · 3 players · $40.00 pot');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ChipIn');   // home stays home
  await page.getByRole('button', { name: /Friday/ }).click();
  await expect(pot(page)).toHaveText('$40.00');
});

test('newest game is listed first', async ({ page }) => {
  await startGame(page, { name: 'First' });
  await startGame(page, { name: 'Second' });
  await page.getByRole('button', { name: 'Games' }).click();
  await expect(page.locator('.list .row strong')).toHaveText(['Second', 'First']);
});

test('only loads its own files (nothing from other sites)', async ({ page, baseURL }) => {
  const outside = [];
  page.on('request', r => { if (!r.url().startsWith(baseURL) && !r.url().startsWith('data:')) outside.push(r.url()); });
  await startGame(page);
  expect(outside).toEqual([]);
});

test('text is set in Inter, which ships with the app', async ({ page }) => {
  await page.goto('/');
  const faces = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter(f => f.family.replace(/"/g, '') === 'Inter').map(f => `${f.weight} ${f.status}`).sort();
  });
  expect(faces).toEqual(['400 loaded', '600 loaded', '800 loaded']);
});
