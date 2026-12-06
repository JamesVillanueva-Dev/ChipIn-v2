// Shared setup for every test, plus the steps most tests repeat (start a game, count chips).
import { test as base, expect } from '@playwright/test';
import { startServer } from './server.js';

export const test = base.extend({
  // Each test worker serves the app on its own free port.
  server: [async ({}, use) => {
    const server = await startServer();
    await use(server);
    await server.close();
  }, { scope: 'worker' }],
  baseURL: async ({ server }, use) => use(server.url),

  // Any JavaScript error or console error in the app fails the test.
  page: async ({ page }, use) => {
    const errors = watchErrors(page);
    await use(page);
    expect(errors, 'errors in the browser console').toEqual([]);
  }
});
export { expect };

export function watchErrors(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}

/* ---------- common steps ---------- */

export const pot = page => page.locator('.potnum');
export const sheet = page => page.locator('dialog.sheet');
export const toast = page => page.locator('.toast');
export const perBuyIn = page => page.locator('.editrow input[type="number"]');

// The values of several inputs at once, e.g. the Per buy-in column: ['10', '4', '3', '1']
export async function expectValues(inputs, values) {
  await expect.poll(() => inputs.evaluateAll(els => els.map(e => e.value))).toEqual(values);
}

// Fill in the New game form (from the home screen). Doesn't press Start.
export async function setUpGame(page, { players = ['Ana', 'Ben', 'Cy'], name } = {}) {
  await page.goto('/');
  const back = page.getByRole('button', { name: 'Games' });   // a game that was open reopens; go back home
  if (await back.isVisible()) await back.click();
  await page.getByRole('button', { name: 'New game' }).click();
  if (name) await page.locator('#g-name').fill(name);
  for (const p of players) {
    await page.locator('#g-player').fill(p);
    await page.getByRole('button', { name: 'Add player' }).click();
  }
}

// Start a game with the default $10 buy-in. The first player is the banker.
export async function startGame(page, options) {
  await setUpGame(page, options);
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(pot(page)).toBeVisible();
}

// Tap "One more <chip>" a number of times on an open counting sheet, e.g. { Black: 2, Green: 1 }.
export async function addChips(page, chips) {
  for (const [color, n] of Object.entries(chips)) {
    for (let i = 0; i < n; i++) await sheet(page).getByRole('button', { name: `One more ${color}` }).click();
  }
}

// On the Cash out screen: count a player's chips and save.
export async function count(page, name, chips) {
  await page.getByRole('button', { name: new RegExp(`^(Count|Recount) ${name}'s chips`) }).click();
  await addChips(page, chips);
  await sheet(page).getByRole('button', { name: /^Save / }).click();
  await expect(sheet(page)).toBeHidden();
}

// Open a player's details from the live game.
export async function openPlayer(page, name) {
  await page.locator('.screen .row', { has: page.locator('strong', { hasText: new RegExp(`^${name}\\b`) }) }).click();
  await expect(sheet(page).getByRole('heading', { name })).toBeVisible();
}
