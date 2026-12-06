// The New game screen: buy-in (including Other), chips, players, banker, and the checks before starting.
import { test, expect, setUpGame, pot, perBuyIn, expectValues } from './fixtures.js';

const mixSum = page => page.locator('#mix-sum');
const nameField = page => page.locator('#g-player');
const addButton = page => page.getByRole('button', { name: 'Add player' });
const startButton = page => page.getByRole('button', { name: 'Start game' });
const formError = page => page.locator('#setup > .err');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New game' }).click();
});

test.describe('buy-in', () => {
  test('starts at $10 with chips that add up', async ({ page }) => {
    await expect(page.locator('#g-name')).toHaveValue('Game 1');
    await expect(page.locator('#g-buyin')).toHaveValue('1000');
    await expectValues(perBuyIn(page), ['10', '4', '3', '1']);
    await expect(mixSum(page)).toHaveText('A $10 buy-in gets $10.00 in chips');
  });

  test('the $5 and $20 presets switch to their usual chips', async ({ page }) => {
    await page.locator('#g-buyin').selectOption('500');
    await expectValues(perBuyIn(page), ['10', '4', '3', '0']);
    await expect(mixSum(page)).toHaveText('A $5 buy-in gets $5.00 in chips');
    await page.locator('#g-buyin').selectOption('2000');
    await expectValues(perBuyIn(page), ['10', '4', '3', '3']);
    await expect(mixSum(page)).toHaveText('A $20 buy-in gets $20.00 in chips');
  });

  test('Other shows an amount field, ready to type over', async ({ page }) => {
    await expect(page.locator('#g-buyin option')).toHaveText(['$5', '$10', '$20', 'Other']);
    await expect(page.locator('#g-custom')).toHaveCount(0);
    await page.locator('#g-buyin').selectOption('other');
    await expect(page.locator('#g-custom')).toHaveValue('10');
    await expect(page.locator('#g-custom')).toBeFocused();
    await page.keyboard.type('15');   // the old amount was selected, so typing replaces it
    await expect(page.locator('#g-custom')).toHaveValue('15');
    await expect(mixSum(page)).toHaveText('A $15 buy-in gets $15.00 in chips');
  });

  test('a custom amount gets a sensible chip mix', async ({ page }) => {
    await page.locator('#g-buyin').selectOption('other');
    const amount = page.locator('#g-custom');
    await amount.fill('15');
    await expectValues(perBuyIn(page), ['10', '4', '3', '2']);   // the $10 mix plus one more black
    await amount.fill('7.50');
    await expectValues(perBuyIn(page), ['10', '6', '5', '0']);
    await expect(mixSum(page)).toHaveText('A $7.50 buy-in gets $7.50 in chips');
  });

  test('typing an amount digit by digit keeps the cursor in the field', async ({ page }) => {
    await page.locator('#g-buyin').selectOption('other');
    await page.locator('#g-custom').pressSequentially('12.50');
    await expect(page.locator('#g-custom')).toHaveValue('12.50');
    await expect(page.locator('#g-custom')).toBeFocused();
    await expect(mixSum(page)).toHaveText('A $12.50 buy-in gets $12.50 in chips');
  });

  test('only numbers go in the amount', async ({ page }) => {
    await page.locator('#g-buyin').selectOption('other');
    await page.locator('#g-custom').fill('$12.50abc');
    await expect(page.locator('#g-custom')).toHaveValue('12.50');
  });

  test("can't start with no amount", async ({ page }) => {
    await page.locator('#g-buyin').selectOption('other');
    await page.locator('#g-custom').fill('');
    await expect(mixSum(page)).toHaveText('Put in a buy-in amount above $0.');
    for (const n of ['Ana', 'Ben']) { await nameField(page).fill(n); await addButton(page).click(); }
    await startButton(page).click();
    await expect(formError(page)).toHaveText('Put in a buy-in amount above $0.');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('New game');
  });

  test('Enter in the amount field does not start the game', async ({ page }) => {
    for (const n of ['Ana', 'Ben']) { await nameField(page).fill(n); await addButton(page).click(); }
    await page.locator('#g-buyin').selectOption('other');
    await page.locator('#g-custom').press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('New game');
  });

  test('chip counts you changed by hand stay when the amount changes', async ({ page }) => {
    await page.locator('#g-buyin').selectOption('other');
    await page.locator('#g-custom').fill('30');
    await expectValues(perBuyIn(page), ['10', '4', '3', '5']);
    await page.locator('#c-mix-3').fill('4');   // one less black: $25
    await page.locator('#g-custom').fill('35');
    await expectValues(perBuyIn(page), ['10', '4', '3', '4']);
    await expect(mixSum(page)).toHaveText('Buy-in chips add up to $25.00. They need to make $35.00.');
  });

  test('going back to a preset hides the amount field', async ({ page }) => {
    await page.locator('#g-buyin').selectOption('other');
    await page.locator('#g-custom').fill('15');
    await page.locator('#g-buyin').selectOption('2000');
    await expect(page.locator('#g-custom')).toHaveCount(0);
    await expectValues(perBuyIn(page), ['10', '4', '3', '3']);
  });

  test('a game can start with a custom buy-in', async ({ page }) => {
    await page.locator('#g-buyin').selectOption('other');
    await page.locator('#g-custom').fill('12.50');
    for (const n of ['Ana', 'Ben']) { await nameField(page).fill(n); await addButton(page).click(); }
    await startButton(page).click();
    await expect(page.locator('.meta')).toContainText('Ana is the banker · $12.50 buy-in');
    await expect(pot(page)).toHaveText('$25.00');
  });
});

test.describe('chips', () => {
  test('the total updates as you edit', async ({ page }) => {
    await page.locator('#c-mix-0').fill('20');   // 10 more whites = $1 more
    await expect(mixSum(page)).toHaveText('Buy-in chips add up to $11.00. They need to make $10.00.');
    await page.locator('#c-value-0').fill('0.05');   // 20 whites at 5¢ = $1, back to $10
    await expect(mixSum(page)).toHaveText('A $10 buy-in gets $10.00 in chips');
  });

  test('chips can be added and removed', async ({ page }) => {
    const rows = page.locator('.editrow');
    await expect(rows).toHaveCount(4);
    await page.getByRole('button', { name: '+ Add a chip' }).click();
    await expect(rows).toHaveCount(5);
    await expect(page.locator('#c-name-4')).toHaveValue('Blue');
    await page.getByRole('button', { name: 'Remove chip 5' }).click();
    await expect(rows).toHaveCount(4);
  });

  test("can't start when the chips don't add up, or a chip is worth $0", async ({ page }) => {
    for (const n of ['Ana', 'Ben']) { await nameField(page).fill(n); await addButton(page).click(); }
    await page.locator('#c-mix-3').fill('2');
    await startButton(page).click();
    await expect(formError(page)).toHaveText('Buy-in chips add up to $15.00. They need to make $10.00.');
    await page.locator('#c-mix-3').fill('1');
    await page.locator('#c-value-1').fill('0');
    await startButton(page).click();
    await expect(formError(page)).toHaveText('Every chip needs a value over $0.');
  });
});

test.describe('players', () => {
  test('Add with no name shows an error and goes back to the field', async ({ page }) => {
    await addButton(page).click();
    await expect(page.locator('#g-player-err')).toHaveText('Enter a name');
    await expect(nameField(page)).toBeFocused();
    await expect(nameField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#setup .list .row')).toHaveCount(0);

    await page.keyboard.type('A');   // typing clears the error right away
    await expect(page.locator('#g-player-err')).toBeHidden();
    await expect(nameField(page)).not.toHaveAttribute('aria-invalid');
  });

  test('a name of only spaces is not added', async ({ page }) => {
    await nameField(page).fill('   ');
    await addButton(page).click();
    await expect(page.locator('#g-player-err')).toHaveText('Enter a name');
    await expect(page.locator('#setup .list .row')).toHaveCount(0);
  });

  test('Enter adds a player, then the field is empty and ready for the next', async ({ page }) => {
    await nameField(page).fill('Ana');
    await nameField(page).press('Enter');
    await expect(page.locator('#setup .list .row')).toHaveText(['Ana']);
    await expect(nameField(page)).toHaveValue('');
    await expect(nameField(page)).toBeFocused();
    await page.keyboard.type('Ben');
    await addButton(page).click();
    await expect(page.locator('#setup .list .row')).toHaveText(['Ana', 'Ben']);
    await expect(nameField(page)).toBeFocused();
  });

  test('the same name can only be added once', async ({ page }) => {
    for (const n of ['Ana', 'Ana']) { await nameField(page).fill(n); await addButton(page).click(); }
    await expect(formError(page)).toHaveText("Ana's already in.");
    await expect(page.locator('#setup .list .row')).toHaveText(['Ana']);
  });

  test('the first player is the banker until you pick someone else', async ({ page }) => {
    await expect(page.locator('#g-banker')).toHaveText('Add players first');
    for (const n of ['Ana', 'Ben', 'Cy']) { await nameField(page).fill(n); await addButton(page).click(); }
    await expect(page.locator('#g-banker')).toHaveValue('Ana');
    await page.getByRole('button', { name: 'Remove Ana' }).click();   // removing the banker moves it to the next player
    await expect(page.locator('#setup .list .row')).toHaveText(['Ben', 'Cy']);
    await expect(page.locator('#g-banker')).toHaveValue('Ben');
    await page.locator('#g-banker').selectOption('Cy');
    await startButton(page).click();
    await expect(page.locator('.meta')).toContainText('Cy is the banker');
  });

  test('a game needs at least 2 players', async ({ page }) => {
    await nameField(page).fill('Ana');
    await addButton(page).click();
    await startButton(page).click();
    await expect(formError(page)).toHaveText('You need at least 2 players.');
  });
});

test('starting a game opens it with everyone bought in', async ({ page }) => {
  await setUpGame(page, { name: 'Poker night' });
  await startButton(page).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Poker night');
  await expect(page.locator('.meta')).toContainText('Ana is the banker · $10 buy-in · started');
  await expect(pot(page)).toHaveText('$30.00');
});

test('Games goes back home without starting a game', async ({ page }) => {
  await page.getByRole('button', { name: 'Games' }).click();
  await expect(page.getByText('No games yet')).toBeVisible();
});
