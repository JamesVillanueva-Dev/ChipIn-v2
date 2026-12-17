// Layout: nothing spills off the side of small phones, and the visual details fixed earlier stay fixed.
import { test, expect, setUpGame, sheet, count } from './fixtures.js';

// From a screenshot of an element: how far (in CSS px) its rightmost bright pixel is from its right edge.
// Used to see where text or an icon actually ends up, which page styles alone can't tell you.
async function inkGapRight(page, element, minBrightness) {
  const box = await element.boundingBox();
  const png = await element.screenshot();
  return page.evaluate(async ([data, width, min]) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, img.width, img.height).data, scale = img.width / width, skip = Math.round(4 * scale);
    for (let col = img.width - 1; col >= 0; col--) {
      for (let row = skip; row < img.height - skip; row++) {   // skip the top and bottom border
        const i = (row * img.width + col) * 4;
        if (Math.min(px[i], px[i + 1], px[i + 2]) >= min) return (img.width - 1 - col) / scale;
      }
    }
    return null;
  }, [png.toString('base64'), box.width, minBrightness]);
}

// From a screenshot of an element: the [r, g, b] color at each point, given in CSS px from the element's center.
async function colorsAt(page, element, points) {
  const box = await element.boundingBox();
  const png = await element.screenshot();
  return page.evaluate(async ([data, width, points]) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const scale = img.width / width;
    return points.map(([x, y]) => [...ctx.getImageData(Math.round(img.width / 2 + x * scale), Math.round(img.height / 2 + y * scale), 1, 1).data.slice(0, 3)]);
  }, [png.toString('base64'), box.width, points]);
}

async function newGameScreen(page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'New game' }).click();
}

test.describe('on a small phone (320px wide)', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('nothing spills off the side of any screen', async ({ page }) => {
    const fits = async where => {
      const over = await page.evaluate(() => {
        const wider = el => !!el && el.scrollWidth > el.clientWidth + 1;
        return { page: document.documentElement.scrollWidth > innerWidth + 1, screen: wider(document.querySelector('.screen > main')), sheet: wider(document.querySelector('.sheet')) };
      });
      expect(over, `${where} is wider than the phone`).toEqual({ page: false, screen: false, sheet: false });
    };
    await page.goto('/');
    await fits('home');
    await setUpGame(page);
    await page.locator('#g-buyin').selectOption('other');
    await fits('new game');
    await page.getByRole('button', { name: 'Start game' }).click();
    await fits('live game');
    await page.getByRole('button', { name: 'Add a rebuy' }).click();
    await sheet(page).getByRole('radio', { name: 'Choose chips' }).click();
    await fits('rebuy sheet');
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Chip values' }).click();
    await sheet(page).getByRole('button', { name: 'Edit values' }).click();
    await fits('edit chip values sheet');
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Cash out' }).click();
    await fits('cash out');
    await count(page, 'Ana', { Black: 2 });
    await count(page, 'Ben', { Black: 3 });
    await count(page, 'Cy', { Black: 1 });
    await page.getByRole('button', { name: 'See results' }).click();
    await fits('results');
    await page.locator('.screen li.row', { hasText: 'Ben' }).getByRole('button', { name: 'Pay' }).click();
    await fits('pay sheet');
    await sheet(page).getByRole('button', { name: 'Mark as paid' }).click();
    await page.getByRole('button', { name: 'Paid: mark Ben as unpaid' }).click();
    await fits('mark as unpaid sheet');
  });

  test('chip names fit on one line beside the counters', async ({ page }) => {
    const oneLine = async where => {
      const wrapped = await page.evaluate(() => [...document.querySelectorAll('.crow strong')]
        .filter(name => name.getBoundingClientRect().height > 1.5 * parseFloat(getComputedStyle(name).fontSize))
        .map(name => name.textContent));
      expect(wrapped, `chip names on two lines in the ${where}`).toEqual([]);
    };
    await page.goto('/');
    await setUpGame(page);
    await page.getByRole('button', { name: 'Start game' }).click();
    await page.getByRole('button', { name: 'Add a rebuy' }).click();
    await sheet(page).getByRole('radio', { name: 'Choose chips' }).click();
    await oneLine('rebuy sheet');
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Cash out' }).click();
    await page.getByRole('button', { name: "Count Ana's chips" }).click();
    await oneLine('count sheet');
  });
});

test('the Add player button reads as an action: teal, and the same size as the name field', async ({ page }) => {
  await newGameScreen(page);
  const s = await page.evaluate(() => {
    const token = name => {
      const probe = document.createElement('div');
      probe.style.color = `var(${name})`;
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    };
    const add = document.querySelector('.add'), field = document.querySelector('#g-player'), x = document.querySelector('.editrow .x');
    return {
      add: [getComputedStyle(add).backgroundColor, getComputedStyle(add).color], teal: [token('--tealbg'), token('--teal')],
      removeButton: getComputedStyle(x).backgroundColor, gray: token('--surf'),
      heights: [add.getBoundingClientRect().height, field.getBoundingClientRect().height],
      corners: [getComputedStyle(add).borderTopLeftRadius, getComputedStyle(field).borderTopLeftRadius]
    };
  });
  expect(s.add).toEqual(s.teal);
  expect(s.removeButton).toBe(s.gray);   // × buttons stay gray
  expect(s.heights[0]).toBeCloseTo(s.heights[1], 0);
  expect(s.corners[0]).toBe(s.corners[1]);
});

test('in the chip table, the Value and Per buy-in numbers line up on the right', async ({ page }) => {
  await newGameScreen(page);
  // Both headers end 9px in from their column's right edge (the inputs' padding + border), and fit their column
  const headers = await page.evaluate(() => [...document.querySelectorAll('.cols th')].slice(2, 4).map(h => {
    const range = document.createRange();
    range.selectNodeContents(h);
    const text = range.getBoundingClientRect(), col = h.getBoundingClientRect();
    return { name: h.textContent, inset: Math.round((col.right - text.right) * 10) / 10, fits: text.left >= col.left };
  }));
  expect(headers).toEqual([{ name: 'Value ($)', inset: 9, fits: true }, { name: 'Per buy-in', inset: 9, fits: true }]);
  // ...and the numbers in both columns end the same distance from the right edge (no room kept for spin arrows)
  const value = await inkGapRight(page, page.locator('#c-value-0'), 200);
  const perBuyIn = await inkGapRight(page, page.locator('#c-mix-0'), 200);
  expect(Math.abs(value - perBuyIn)).toBeLessThanOrEqual(1.5);
});

test('chip colors are round swatches, about the size of a chip', async ({ page }) => {
  await newGameScreen(page);
  // The White chip's 28px circle, from its center: white 10px out along the axes, but not 12px out on the diagonals.
  // The browser's own square swatch would be white there too, and so would a circle filling the whole 36px input.
  const along = { top: [0, -10], right: [10, 0], bottom: [0, 10], left: [-10, 0] };
  const diagonal = { 'top left': [-12, -12], 'top right': [12, -12], 'bottom right': [12, 12], 'bottom left': [-12, 12] };
  const swatch = page.locator('#c-color-0');
  const filled = await colorsAt(page, swatch, Object.values(along));
  const outside = await colorsAt(page, swatch, Object.values(diagonal));
  Object.keys(along).forEach((name, i) => expect(Math.min(...filled[i]), `${name}: white`).toBeGreaterThan(200));
  Object.keys(diagonal).forEach((name, i) => expect(Math.max(...outside[i]), `${name}: the dark screen`).toBeLessThan(80));
});

test('dropdown arrows sit inside the box, not against the edge', async ({ page }) => {
  await newGameScreen(page);
  for (const id of ['#g-buyin', '#g-banker']) {
    const gap = await inkGapRight(page, page.locator(id), 140);
    expect(gap, `${id} arrow distance from the right edge`).toBeGreaterThanOrEqual(12);
  }
});
