// The app as a whole: home screen, help, saving games on the device, and loading only its own files.
import { test, expect, setUpGame, startGame, openPlayer, pot, sheet } from './fixtures.js';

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
  await sheet(page).getByRole('radio', { name: 'Ben', exact: true }).click();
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

// The markup means what it shows, so screen readers (and anything else reading the page) get the real structure.
test.describe('semantic markup', () => {
  test('a sheet is a modal dialog: focus moves into it and the screen behind it is out of reach', async ({ page }) => {
    await startGame(page);
    const screen = page.locator('.screen');
    await page.getByRole('button', { name: 'Chip values' }).click();
    await expect(page.getByRole('dialog', { name: 'Chip values' })).toHaveAttribute('aria-modal', 'true');
    await expect(screen).toHaveJSProperty('inert', true);
    expect(await page.evaluate(() => !!document.activeElement.closest('dialog'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(screen).toHaveJSProperty('inert', false);
  });

  test('the chip editor is a table with column headings', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'New game' }).click();
    const table = page.getByRole('table');
    await expect(table.getByRole('columnheader')).toHaveText(['Color', 'Name', 'Value ($)', 'Per buy-in', 'Remove']);
    await expect(table.getByRole('row')).toHaveCount(5);   // headings + 4 chips
  });

  test('picking who rebuys and which chips are radio buttons, and chips on their own are named', async ({ page }) => {
    await startGame(page);
    await page.getByRole('button', { name: 'Add a rebuy' }).click();
    await expect(sheet(page).getByRole('group', { name: 'Player' }).getByRole('radio')).toHaveCount(3);
    await expect(sheet(page).getByRole('radio', { name: 'Standard mix' })).toBeChecked();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Chip values' }).click();
    // Only the chips standing on their own ("White ×10" under "A $10 buy-in gets you") are pictures;
    // the ones next to a chip's written name are decoration.
    await expect(sheet(page).getByRole('img')).toHaveCount(4);
    await expect(sheet(page).getByRole('img', { name: 'White' })).toHaveCount(1);
  });

  test('screens have one main heading, with their subtitle grouped to it, and no inline styles beyond colors', async ({ page }) => {
    // Looks belong in styles.css; the only styles in the markup are each chip's and player's own color.
    const inlineStyles = () => page.locator('[style]').evaluateAll(els => els.map(e => e.getAttribute('style')).filter(s => !/^--c:/.test(s)));
    await setUpGame(page);
    expect(await inlineStyles(), 'new game screen').toEqual([]);
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.locator('hgroup h1')).toHaveText('Game 1');
    await expect(page.locator('hgroup .meta time')).toHaveAttribute('datetime', /^\d{4}-\d\d-\d\dT/);
    expect(await inlineStyles(), 'live game').toEqual([]);
    await openPlayer(page, 'Ben');
    expect(await inlineStyles(), "a player's sheet").toEqual([]);
  });
});
