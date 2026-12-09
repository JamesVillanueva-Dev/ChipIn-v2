// Shared setup for every test, plus the steps most tests repeat (start a game, count chips).
// Tests import `test` and `expect` from here instead of from @playwright/test, so they get this setup.
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').Locator} Locator */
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

/**
 * Collects JavaScript errors and console errors from a page, as they happen.
 * @param {Page} page
 * @returns {string[]}  Fills up as errors come in
 */
export function watchErrors(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}

/* ---------- common steps ---------- */

/** The pot amount on the live game screen. @param {Page} page @returns {Locator} */
export const pot = page => page.locator('.potnum');
/** The open sheet. @param {Page} page @returns {Locator} */
export const sheet = page => page.locator('dialog.sheet');
/** The message at the bottom (with Undo). @param {Page} page @returns {Locator} */
export const toast = page => page.locator('.toast');
/** The chip editor's Per buy-in fields. @param {Page} page @returns {Locator} */
export const perBuyIn = page => page.locator('.editrow input[type="number"]');

/**
 * Waits until several inputs have these values, e.g. the Per buy-in column: ['10', '4', '3', '1'].
 * @param {Locator} inputs
 * @param {string[]} values
 */
export async function expectValues(inputs, values) {
  await expect.poll(() => inputs.evaluateAll(els => els.map(e => e.value))).toEqual(values);
}

/**
 * Fills in the New game form, starting from the home screen. Doesn't press Start.
 * @param {Page} page
 * @param {{players?: string[], name?: string}} [options]  Players in order (the first is the banker), and a game name
 */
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

/**
 * Starts a game with the default $10 buy-in. The first player is the banker.
 * @param {Page} page
 * @param {{players?: string[], name?: string}} [options]  As for setUpGame
 */
export async function startGame(page, options) {
  await setUpGame(page, options);
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(pot(page)).toBeVisible();
}

/**
 * On an open sheet with chip steppers, taps "One more <chip>" for each chip.
 * @param {Page} page
 * @param {Object<string, number>} chips  How many of each, by chip name, e.g. { Black: 2, Green: 1 }
 */
export async function addChips(page, chips) {
  for (const [color, n] of Object.entries(chips)) {
    for (let i = 0; i < n; i++) await sheet(page).getByRole('button', { name: `One more ${color}` }).click();
  }
}

/**
 * On the Cash out screen: counts a player's chips (or recounts them, adding to the last count) and saves.
 * @param {Page} page
 * @param {string} name
 * @param {Object<string, number>} chips  As for addChips
 */
export async function count(page, name, chips) {
  await page.getByRole('button', { name: new RegExp(`^(Count|Recount) ${name}'s chips`) }).click();
  await addChips(page, chips);
  await sheet(page).getByRole('button', { name: /^Save / }).click();
  await expect(sheet(page)).toBeHidden();
}

/**
 * Opens a player's details from the live game.
 * @param {Page} page
 * @param {string} name
 */
export async function openPlayer(page, name) {
  await page.locator('.screen .row', { has: page.locator('strong', { hasText: new RegExp(`^${name}\\b`) }) }).click();
  await expect(sheet(page).getByRole('heading', { name })).toBeVisible();
}
