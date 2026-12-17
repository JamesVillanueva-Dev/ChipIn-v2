// Cash out and results: counting everyone's chips, checking the totals, and the banker paying out.
import { test, expect, startGame, sheet, toast, count, addChips, openPlayer } from './fixtures.js';

const note = page => page.locator('.tally .note');
const next = page => page.locator('footer .primary');
const exactly = text => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
const resultRow = (page, name) => page.locator('.screen li.row', { has: page.locator('strong', { hasText: exactly(name) }) });
const settled = page => page.locator('section[aria-labelledby="pay-h"] .label-row span');

test.beforeEach(async ({ page }) => {
  await startGame(page);   // Ana (banker), Ben, Cy at $10: $30 in the pot
  await page.getByRole('button', { name: 'Cash out' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cash out');
});

// Ana ends with $10, Ben with $15, Cy with $5: $30, same as the pot
async function countEveryone(page) {
  await count(page, 'Ana', { Black: 2 });
  await count(page, 'Ben', { Black: 3 });
  await count(page, 'Cy', { Black: 1 });
}

test('results open only once every count adds up to the pot', async ({ page }) => {
  await expect(note(page)).toHaveText("0 of 3 players counted · totals check once everyone's in");
  await expect(next(page)).toHaveText('Count 3 more to see results');
  await expect(next(page)).toHaveAttribute('aria-disabled', 'true');

  await count(page, 'Ana', { Black: 2 });
  await expect(note(page)).toHaveText("1 of 3 players counted · totals check once everyone's in");
  await expect(page.getByRole('button', { name: "Recount Ana's chips, now $10.00" })).toContainText('Counted just now');

  await count(page, 'Ben', { Black: 3 });
  await count(page, 'Cy', { Black: 2 });   // miscounted: $35 counted, $30 in the pot
  await expect(note(page)).toHaveText('$5.00 over · tap an amount to recount');
  await expect(next(page)).toHaveText('Totals need to match first');
  await next(page).click({ force: true });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cash out');

  await page.getByRole('button', { name: "Recount Cy's chips, now $10.00" }).click();
  await sheet(page).getByRole('button', { name: 'One less Black' }).click();
  await sheet(page).getByRole('button', { name: 'Save $5.00 for Cy' }).click();
  await expect(note(page)).toHaveText('All 3 players counted · totals match');
  await next(page).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Results');
});

test('counts that come up under the pot say how much is missing', async ({ page }) => {
  for (const name of ['Ana', 'Ben', 'Cy']) await count(page, name, { Black: 1 });
  await expect(note(page)).toHaveText('$15.00 short · tap an amount to recount');
});

test('the count sheet adds up chips by color', async ({ page }) => {
  await page.getByRole('button', { name: "Count Ben's chips" }).click();
  await addChips(page, { White: 3, Red: 2, Green: 1, Black: 1 });   // 30¢ + 50¢ + $1 + $5
  await expect(sheet(page)).toContainText('7 chips');
  await expect(sheet(page).locator('.big')).toHaveText('$6.80');
  await expect(sheet(page).getByRole('button', { name: 'Save $6.80 for Ben' })).toBeVisible();
});

test('chip counts can also be typed in', async ({ page }) => {
  await page.getByRole('button', { name: "Count Ben's chips" }).click();
  const white = sheet(page).getByRole('textbox', { name: 'White chips' });
  const green = sheet(page).getByRole('textbox', { name: 'Green chips' });
  await expect(white).toHaveValue('');   // a 0 is the placeholder, so typing replaces it
  await expect(white).toHaveAttribute('placeholder', '0');

  await addChips(page, { White: 2 });
  await expect(white).toHaveValue('2');
  await white.click();                   // tapping a count selects it...
  await page.keyboard.type('25');        // ...so typing replaces it, wherever the tap landed
  await expect(white).toHaveValue('25');
  await expect(white).toBeFocused();     // still in the field after each redraw
  await green.click();
  await page.keyboard.type('1x2');       // only digits count
  await expect(green).toHaveValue('12');
  await expect(sheet(page)).toContainText('37 chips');
  await expect(sheet(page).locator('.big')).toHaveText('$14.50');   // 25 × 10¢ + 12 × $1

  await addChips(page, { Green: 1 });    // + and − carry on from a typed count
  await expect(green).toHaveValue('13');
  await green.fill('');                  // an empty count is 0
  await expect(sheet(page).locator('.big')).toHaveText('$2.50');
  await sheet(page).getByRole('button', { name: 'Save $2.50 for Ben' }).click();
  await expect(page.getByRole('button', { name: "Recount Ben's chips, now $2.50" })).toBeVisible();
});

test('results show who’s up and down, and the banker pays out', async ({ page }) => {
  await countEveryone(page);
  await next(page).click();
  await expect(page.locator('.banner')).toContainText('Everything adds up');
  await expect(page.locator('.banner')).toContainText('$30.00 in · $30.00 out');
  await expect(page.getByRole('heading', { name: 'Ana pays out' })).toBeVisible();
  await expect(settled(page)).toHaveText('0 of 2 settled');
  await expect(resultRow(page, 'Ben')).toContainText('Up $5.00');
  await expect(resultRow(page, 'Ben').locator('.amt')).toHaveText('$15.00');
  await expect(resultRow(page, 'Cy')).toContainText('Down $5.00');
  await expect(resultRow(page, 'Cy').locator('.amt')).toHaveText('$5.00');
  await expect(resultRow(page, 'Ana (you) keeps').locator('.amt')).toHaveText('$10.00');

  await resultRow(page, 'Ben').getByRole('button', { name: 'Pay' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Pay Ben' })).toBeVisible();
  await expect(sheet(page).locator('.big')).toHaveText('$15.00');
  await expect(sheet(page).locator('.primary')).toHaveText(['Mark as paid']);   // the banker pays however they like; this just records it
  await expect(sheet(page).locator('input')).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Mark as paid' }).click();
  await expect(toast(page)).toContainText('You paid Ben $15.00');
  await expect(resultRow(page, 'Ben').locator('.paid')).toHaveText('Paid');
  await expect(settled(page)).toHaveText('1 of 2 settled');

  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(resultRow(page, 'Ben').getByRole('button', { name: 'Pay' })).toBeVisible();
  await expect(settled(page)).toHaveText('0 of 2 settled');
});

test('a payment can be undone later, after confirming', async ({ page }) => {
  await countEveryone(page);
  await next(page).click();
  await resultRow(page, 'Ben').getByRole('button', { name: 'Pay' }).click();
  await sheet(page).getByRole('button', { name: 'Mark as paid' }).click();
  await expect(settled(page)).toHaveText('1 of 2 settled');

  const paid = resultRow(page, 'Ben').getByRole('button', { name: 'Paid: mark Ben as unpaid' });
  await paid.click();
  await expect(sheet(page).getByRole('heading', { name: 'Mark Ben as unpaid?' })).toBeVisible();
  await expect(sheet(page)).toContainText("They'll show as owed $15.00 again");
  await sheet(page).getByRole('button', { name: 'Keep as paid' }).click();   // changed their mind: nothing changes
  await expect(sheet(page)).toBeHidden();
  await expect(resultRow(page, 'Ben').locator('.paid')).toHaveText('Paid');
  await expect(settled(page)).toHaveText('1 of 2 settled');

  await paid.click();
  await sheet(page).getByRole('button', { name: 'Mark as unpaid' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(toast(page)).toContainText('Ben is marked as unpaid');
  await expect(resultRow(page, 'Ben').getByRole('button', { name: 'Pay' })).toBeVisible();
  await expect(settled(page)).toHaveText('0 of 2 settled');

  await toast(page).getByRole('button', { name: 'Undo' }).click();   // the message's Undo puts the payment back
  await expect(resultRow(page, 'Ben').locator('.paid')).toHaveText('Paid');
  await expect(settled(page)).toHaveText('1 of 2 settled');
  await resultRow(page, 'Ben').getByRole('button', { name: 'Paid: mark Ben as unpaid' }).click();
  await sheet(page).getByRole('button', { name: 'Mark as unpaid' }).click();
  await expect(settled(page)).toHaveText('0 of 2 settled');

  await page.reload();   // and it stays that way
  await expect(resultRow(page, 'Ben').getByRole('button', { name: 'Pay' })).toBeVisible();
  await expect(settled(page)).toHaveText('0 of 2 settled');
});

test('someone who broke even, and someone with nothing left to pay', async ({ page }) => {
  await count(page, 'Ana', { Black: 4 });
  await count(page, 'Ben', { Black: 2 });
  await count(page, 'Cy', {});
  await next(page).click();
  await expect(resultRow(page, 'Ben')).toContainText('Even');
  await expect(resultRow(page, 'Cy')).toContainText('Down $10.00');
  await expect(resultRow(page, 'Cy')).toContainText('Nothing owed');
  await expect(settled(page)).toHaveText('1 of 2 settled');
});

test('Done finishes the game', async ({ page }) => {
  await countEveryone(page);
  await next(page).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ChipIn');
  await expect(toast(page)).toContainText('Game 1 is done');
  await expect(page.getByRole('button', { name: /Game 1/ })).toContainText('Finished · 3 players · $30.00 pot');
  await page.getByRole('button', { name: /Game 1/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Results');
});

test('going back to the live game keeps the counts', async ({ page }) => {
  await count(page, 'Ana', { Black: 2 });
  await page.getByRole('button', { name: 'Live game' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Game 1');
  await page.getByRole('button', { name: 'Cash out' }).click();
  await expect(note(page)).toHaveText("1 of 3 players counted · totals check once everyone's in");
});

test('someone who left mid-game is already counted, and stays paid', async ({ page }) => {
  await page.getByRole('button', { name: 'Live game' }).click();
  await openPlayer(page, 'Cy');
  await sheet(page).getByRole('button', { name: 'Remove Cy from the game' }).click();
  await addChips(page, { Black: 1 });
  await sheet(page).getByRole('button', { name: 'Remove Cy and pay out $5.00' }).click();
  await sheet(page).getByRole('button', { name: 'Mark as paid' }).click();

  await page.getByRole('button', { name: 'Cash out' }).click();
  await expect(note(page)).toHaveText("1 of 3 players counted · totals check once everyone's in");
  const cy = page.locator('.screen .row', { hasText: 'Cy' });
  await expect(cy).toContainText(/Left at .* · paid/);
  await expect(page.getByRole('button', { name: /Recount Cy/ })).toHaveCount(0);   // paid, so the count is locked

  await count(page, 'Ana', { Black: 2 });
  await count(page, 'Ben', { Black: 3 });
  await expect(note(page)).toHaveText('All 3 players counted · totals match');
  await next(page).click();
  await expect(resultRow(page, 'Cy').locator('.paid')).toHaveText('Paid');
  await expect(settled(page)).toHaveText('1 of 2 settled');
});
