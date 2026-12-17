// The live game: the pot, rebuys, adding players, chip values, and players leaving mid-game.
import { test, expect, startGame, pot, sheet, toast, addChips, count, openPlayer } from './fixtures.js';

const playersSection = page => page.locator('section[aria-labelledby="players-h"]');
const leftSection = page => page.locator('section[aria-labelledby="gone-h"]');
const row = (page, name) => page.locator('.screen .row', { has: page.locator('strong', { hasText: new RegExp(`^${name}\\b`) }) });
const undo = page => toast(page).getByRole('button', { name: 'Undo' });

test.beforeEach(async ({ page }) => {
  await startGame(page);   // Ana (banker), Ben, Cy at $10
});

test('the pot is everyone’s buy-in', async ({ page }) => {
  await expect(pot(page)).toHaveText('$30.00');
  await expect(playersSection(page).getByRole('heading')).toHaveText('3 players');
  for (const name of ['Ana', 'Ben', 'Cy']) await expect(row(page, name).locator('.amt')).toHaveText('$10.00');
  await expect(row(page, 'Ana')).toContainText('Banker');
  await expect(row(page, 'Ben')).toContainText('Buy-in $10');
});

test.describe('rebuys', () => {
  test('a standard rebuy adds a buy-in to the pot', async ({ page }) => {
    await page.getByRole('button', { name: 'Add a rebuy' }).click();
    const notYet = sheet(page).getByRole('button', { name: 'Pick a player first' });
    await expect(notYet).toHaveAttribute('aria-disabled', 'true');
    await notYet.click({ force: true });   // tap it anyway: nothing happens
    await expect(sheet(page)).toBeVisible();
    await expect(pot(page)).toHaveText('$30.00');

    await sheet(page).getByRole('radio', { name: 'Ben', exact: true }).click();
    await expect(sheet(page).getByRole('radio', { name: 'Ben', exact: true })).toBeChecked();
    await sheet(page).getByRole('button', { name: 'Add $10 rebuy for Ben' }).click();
    await expect(pot(page)).toHaveText('$40.00');
    await expect(toast(page)).toContainText('Ben rebought $10');
    await expect(row(page, 'Ben').locator('.amt')).toHaveText('$20.00');
    await expect(row(page, 'Ben')).toContainText('Rebuy $10');
  });

  test('a rebuy can be any chips, and can be undone', async ({ page }) => {
    await page.getByRole('button', { name: 'Add a rebuy' }).click();
    await sheet(page).getByRole('radio', { name: 'Cy', exact: true }).click();
    await sheet(page).getByRole('radio', { name: 'Choose chips' }).click();
    await expect(sheet(page).getByRole('button', { name: 'Add some chips first' })).toHaveAttribute('aria-disabled', 'true');
    await addChips(page, { Black: 1, Green: 2 });
    await expect(sheet(page)).toContainText('3 chips');
    await expect(sheet(page)).toContainText('Total $7.00');
    await sheet(page).getByRole('button', { name: 'Add $7 rebuy for Cy' }).click();
    await expect(pot(page)).toHaveText('$37.00');

    await undo(page).click();
    await expect(pot(page)).toHaveText('$30.00');
    await expect(row(page, 'Cy').locator('.amt')).toHaveText('$10.00');
  });

  test('a rebuy’s chips can be typed in too', async ({ page }) => {
    await page.getByRole('button', { name: 'Add a rebuy' }).click();
    await sheet(page).getByRole('radio', { name: 'Cy', exact: true }).click();
    await sheet(page).getByRole('radio', { name: 'Choose chips' }).click();
    await sheet(page).getByRole('textbox', { name: 'Green chips' }).fill('15');
    await sheet(page).getByRole('button', { name: 'Add $15 rebuy for Cy' }).click();
    await expect(pot(page)).toHaveText('$45.00');
  });

  test('from a player’s details, the rebuy is for them', async ({ page }) => {
    await openPlayer(page, 'Cy');
    await sheet(page).getByRole('button', { name: 'Add a rebuy for Cy' }).click();
    await sheet(page).getByRole('button', { name: 'Add $10 rebuy for Cy' }).click();
    await expect(pot(page)).toHaveText('$40.00');
  });

  test('with more than 6 players, you search for who’s rebuying', async ({ page }) => {
    await startGame(page, { players: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus'] });
    await page.getByRole('button', { name: 'Add a rebuy' }).click();
    await page.locator('#rb-search').fill('e');
    await expect(sheet(page).locator('.picklist .row strong')).toHaveText(['Ben', 'Dee', 'Eli']);
    await page.locator('#rb-search').fill('zz');
    await expect(sheet(page)).toContainText('No one by that name.');
  });
});

test.describe('adding a player mid-game', () => {
  test('they start with a buy-in', async ({ page }) => {
    await page.getByRole('button', { name: 'Add a player' }).click();
    await expect(sheet(page)).toContainText("They'll start with a $10 buy-in");
    await page.locator('#p-name').fill('   ');
    await sheet(page).getByRole('button', { name: 'Add player' }).click();
    await expect(sheet(page).locator('.err')).toHaveText('Add a name first.');

    await page.locator('#p-name').fill('Dee');
    await sheet(page).getByRole('button', { name: 'Add player' }).click();
    await expect(pot(page)).toHaveText('$40.00');
    await expect(toast(page)).toContainText('Dee is in for $10');
  });

  test('can be undone', async ({ page }) => {
    await page.getByRole('button', { name: 'Add a player' }).click();
    await page.locator('#p-name').fill('Dee');
    await sheet(page).getByRole('button', { name: 'Add player' }).click();
    await undo(page).click();
    await expect(pot(page)).toHaveText('$30.00');
    await expect(row(page, 'Dee')).toHaveCount(0);
  });
});

test('chip values can be changed for this game only', async ({ page }) => {
  await page.getByRole('button', { name: 'Chip values' }).click();
  await expect(sheet(page)).toContainText('What the chips are worth in this game');
  await expect(sheet(page).locator('.crow')).toHaveText(['White chip$0.10', 'Red chip$0.25', 'Green chip$1.00', 'Black chip$5.00']);

  await sheet(page).getByRole('button', { name: 'Edit values' }).click();
  await page.locator('#c-value-0').fill('0.20');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page).locator('.err')).toHaveText('Buy-in chips add up to $11.00. They need to make $10.00.');
  await page.locator('#c-mix-0').fill('5');   // 5 whites at 20¢ keeps the buy-in at $10
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page).locator('.crow').first()).toHaveText('White chip$0.20');

  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Games' }).click();
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.locator('#c-value-0')).toHaveValue('0.10');   // other games keep the usual values
});

test.describe('leaving mid-game', () => {
  async function remove(page, name, chips) {
    await openPlayer(page, name);
    await sheet(page).getByRole('button', { name: `Remove ${name} from the game` }).click();
    await expect(sheet(page).getByRole('heading', { name: `Remove ${name}` })).toBeVisible();
    await addChips(page, chips);
    await sheet(page).getByRole('button', { name: new RegExp(`^Remove ${name}`) }).click();
  }

  test('count their chips, pay them, and they move to the players who left', async ({ page }) => {
    await openPlayer(page, 'Ben');
    await sheet(page).getByRole('button', { name: 'Remove Ben from the game' }).click();
    await expect(sheet(page).getByRole('button', { name: 'Remove Ben, nothing owed' })).toBeVisible();
    await addChips(page, { Black: 2 });
    await sheet(page).getByRole('button', { name: 'Remove Ben and pay out $10.00' }).click();

    await expect(sheet(page).getByRole('heading', { name: 'Pay Ben' })).toBeVisible();
    await expect(sheet(page).locator('.big')).toHaveText('$10.00');
    await sheet(page).getByRole('button', { name: 'Mark as paid' }).click();
    await expect(toast(page)).toContainText('You paid Ben $10.00');

    await expect(playersSection(page).getByRole('heading')).toHaveText('2 players');
    await expect(leftSection(page).getByRole('heading')).toHaveText('1 left the game');
    await expect(leftSection(page).locator('.row')).toHaveCount(1);
    await expect(row(page, 'Ben')).toContainText(/Left at .* · paid \$10\.00/);
    await expect(pot(page)).toHaveText('$30.00');   // their buy-in is still part of the game's money

    await page.getByRole('button', { name: 'Add a rebuy' }).click();
    const who = sheet(page).getByRole('group', { name: 'Player' });   // can't rebuy for someone who left
    await expect(who.getByRole('radio')).toHaveCount(2);
    await expect(who.getByRole('radio', { name: 'Ben', exact: true })).toHaveCount(0);
  });

  test('the banker can’t leave', async ({ page }) => {
    await openPlayer(page, 'Ana');
    await expect(sheet(page).getByRole('button', { name: /^Remove/ })).toHaveCount(0);
    await expect(sheet(page)).toContainText('The banker holds the money, so they stay in until the end. To leave early, make someone else the banker first.');
  });

  test('they can come back if they haven’t been paid yet', async ({ page }) => {
    await remove(page, 'Cy', { Black: 1 });
    await sheet(page).getByRole('button', { name: 'Close' }).click();   // pay later
    await expect(row(page, 'Cy')).toContainText('owed $5.00');

    await openPlayer(page, 'Cy');
    await expect(sheet(page).getByRole('button', { name: 'Pay Cy $5.00' })).toBeVisible();
    await sheet(page).getByRole('button', { name: 'Put Cy back in the game' }).click();
    await expect(toast(page)).toContainText('Cy is back in the game');
    await expect(playersSection(page).getByRole('heading')).toHaveText('3 players');
    await expect(leftSection(page)).toHaveCount(0);
  });

  test('once paid, they can’t come back, unless the payment is undone', async ({ page }) => {
    await remove(page, 'Cy', { Black: 1 });
    await sheet(page).getByRole('button', { name: 'Mark as paid' }).click();
    await openPlayer(page, 'Cy');
    await expect(sheet(page)).toContainText('Already paid. To play again, add them as a new player.');
    await expect(sheet(page).getByRole('button', { name: /back in the game/ })).toHaveCount(0);

    await sheet(page).getByRole('button', { name: 'Mark Cy as unpaid' }).click();
    await expect(sheet(page).getByRole('heading', { name: 'Mark Cy as unpaid?' })).toBeVisible();
    await sheet(page).getByRole('button', { name: 'Keep as paid' }).click();
    await expect(sheet(page).getByRole('heading', { name: 'Cy', exact: true })).toBeVisible();   // back on their details, still paid
    await expect(sheet(page)).toContainText('Already paid.');

    await sheet(page).getByRole('button', { name: 'Mark Cy as unpaid' }).click();
    await expect(sheet(page)).toContainText("They'll show as owed $5.00 again");
    await sheet(page).getByRole('button', { name: 'Mark as unpaid' }).click();
    await expect(toast(page)).toContainText('Cy is marked as unpaid');
    await expect(sheet(page).getByRole('heading', { name: 'Cy', exact: true })).toBeVisible();
    await expect(sheet(page).getByRole('button', { name: 'Pay Cy $5.00' })).toBeVisible();
    await expect(sheet(page).getByRole('button', { name: 'Put Cy back in the game' })).toBeVisible();
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    await expect(row(page, 'Cy')).toContainText('owed $5.00');
  });

  test('with no chips left there’s nothing to pay, and it can be undone', async ({ page }) => {
    await remove(page, 'Cy', {});
    await expect(sheet(page)).toBeHidden();
    await expect(toast(page)).toContainText('Cy left with $0.00');
    await expect(row(page, 'Cy')).toContainText('no chips left');
    await undo(page).click();
    await expect(leftSection(page)).toHaveCount(0);
    await expect(playersSection(page).getByRole('heading')).toHaveText('3 players');
  });

  test('the headings say how many are playing and how many left', async ({ page }) => {
    await remove(page, 'Ben', {});
    await remove(page, 'Cy', {});
    await expect(playersSection(page).getByRole('heading')).toHaveText('1 player');
    await expect(leftSection(page).getByRole('heading')).toHaveText('2 left the game');
  });
});

test.describe('changing the banker', () => {
  const meta = page => page.locator('.meta');

  test('another player can take over, and then the old banker can leave', async ({ page }) => {
    await openPlayer(page, 'Ben');
    await sheet(page).getByRole('button', { name: 'Make Ben the banker' }).click();
    await expect(sheet(page)).toBeHidden();
    await expect(toast(page)).toContainText('Ben is the banker now. Ana hands over $30.00');
    await expect(meta(page)).toContainText('Ben is the banker');
    await expect(row(page, 'Ben')).toContainText('Banker');
    await expect(row(page, 'Ana')).not.toContainText('Banker');

    await page.reload();   // saved
    await expect(meta(page)).toContainText('Ben is the banker');
    await openPlayer(page, 'Ben');
    await expect(sheet(page).getByRole('button', { name: /^Remove|^Make/ })).toHaveCount(0);
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    await openPlayer(page, 'Ana');
    await expect(sheet(page).getByRole('button', { name: 'Make Ana the banker' })).toBeVisible();
    await sheet(page).getByRole('button', { name: 'Remove Ana from the game' }).click();
    await expect(sheet(page).getByRole('heading', { name: 'Remove Ana' })).toBeVisible();
  });

  test('the old banker hands over only what they still hold, and it can be undone', async ({ page }) => {
    await openPlayer(page, 'Ben');   // Ben leaves and Ana pays him $10 of the $30
    await sheet(page).getByRole('button', { name: 'Remove Ben from the game' }).click();
    await addChips(page, { Black: 2 });
    await sheet(page).getByRole('button', { name: 'Remove Ben and pay out $10.00' }).click();
    await sheet(page).getByRole('button', { name: 'Mark as paid' }).click();

    await openPlayer(page, 'Cy');
    await sheet(page).getByRole('button', { name: 'Make Cy the banker' }).click();
    await expect(toast(page)).toContainText('Cy is the banker now. Ana hands over $20.00');
    await undo(page).click();
    await expect(meta(page)).toContainText('Ana is the banker');
    await expect(row(page, 'Ana')).toContainText('Banker');
  });

  test('someone who left can’t be the banker', async ({ page }) => {
    await openPlayer(page, 'Cy');
    await sheet(page).getByRole('button', { name: 'Remove Cy from the game' }).click();
    await sheet(page).getByRole('button', { name: 'Remove Cy, nothing owed' }).click();
    await openPlayer(page, 'Cy');
    await expect(sheet(page).getByRole('button', { name: /banker/ })).toHaveCount(0);
  });

  test('the new banker pays out at the end', async ({ page }) => {
    await openPlayer(page, 'Ben');
    await sheet(page).getByRole('button', { name: 'Make Ben the banker' }).click();
    await page.getByRole('button', { name: 'Cash out' }).click();
    await count(page, 'Ana', { Black: 2 });
    await count(page, 'Ben', { Black: 3 });
    await count(page, 'Cy', { Black: 1 });
    await page.getByRole('button', { name: 'See results' }).click();
    await expect(page.getByRole('heading', { name: 'Ben pays out' })).toBeVisible();
    await expect(page.locator('.screen')).toContainText('Ben (you) keeps');
    await expect(page.locator('.screen li.row', { hasText: 'Ana' }).getByRole('button', { name: 'Pay' })).toBeVisible();
  });
});
