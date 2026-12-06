// Offline: the service worker (sw.js) keeps a copy of the app on the device, so it opens and works with no internet.
// These tests reopen the browser with storage that lasts between launches, like a phone, and take the server away.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, watchErrors, startGame, pot, sheet, count } from './fixtures.js';
import { startServer, APP_DIR } from './server.js';

// Read the offline list straight from sw.js, so these tests follow it as it changes.
const swSource = fs.readFileSync(path.join(APP_DIR, 'sw.js'), 'utf8');
const VERSION = swSource.match(/const VERSION = '([^']+)'/)[1];
const FILES = [...swSource.match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
const asPath = f => (f === './' ? '/' : '/' + f);

const it = test.extend({
  // A copy of the app this test can edit, on a server it can switch off or make hang.
  site: async ({}, use, testInfo) => {
    const dir = testInfo.outputPath('app');
    for (const f of ['sw.js', ...FILES.filter(f => f !== './')]) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.copyFileSync(path.join(APP_DIR, f), path.join(dir, f));
    }
    const server = await startServer({ root: dir });
    await use({
      server,
      edit(file, change) { const p = path.join(dir, file); fs.writeFileSync(p, change(fs.readFileSync(p, 'utf8'))); }
    });
    await server.close();
  },
  // The browser, with storage that lasts between launches. launch() opens the app; calling it again closes and reopens it.
  device: async ({ playwright, browserName, site }, use, testInfo) => {
    const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = testInfo.project.use;
    const options = Object.fromEntries(Object.entries({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch }).filter(([, v]) => v !== undefined));
    const errors = [];
    let context;
    const device = {
      async launch() {
        if (context) await context.close();
        context = await playwright[browserName].launchPersistentContext(testInfo.outputPath('profile'), { ...options, baseURL: site.server.url });
        const page = context.pages()[0] || await context.newPage();
        const pageErrors = watchErrors(page);
        device.errors = pageErrors;
        errors.push(pageErrors);
        await page.goto('/');
        return page;
      }
    };
    await use(device);
    if (context) await context.close();
    expect(errors.flat(), 'errors in the browser console').toEqual([]);
  }
});

// Wait until the service worker has saved the app and is answering for this page.
const savedForOffline = page => page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
const heading = page => page.getByRole('heading', { level: 1 });

test('every file on the offline list exists', () => {
  const missing = FILES.filter(f => !fs.existsSync(path.join(APP_DIR, f === './' ? 'index.html' : f)));
  expect(missing).toEqual([]);
});

test('every file the app loads is on the offline list in sw.js', async ({ page, baseURL }) => {
  const used = new Set();
  page.on('request', r => { if (r.url().startsWith(baseURL)) used.add(new URL(r.url()).pathname); });
  await startGame(page);
  await page.getByRole('button', { name: 'How ChipIn works' }).click();
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Cash out' }).click();
  await count(page, 'Ana', { Black: 6 });
  const missing = [...used].filter(p => p !== '/sw.js' && !FILES.map(asPath).includes(p));
  expect(missing, 'add these to FILES in sw.js so they work offline').toEqual([]);
});

test.describe('on a phone', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'same browser engine as the desktop run');
  });

  it('the first visit saves the whole app on the device', async ({ device }) => {
    const page = await device.launch();
    await savedForOffline(page);
    const saved = await page.evaluate(async () => {
      const names = await caches.keys();
      const files = await (await caches.open(names[0])).keys();
      return { names, files: files.map(r => new URL(r.url).pathname).sort() };
    });
    expect(saved.names).toEqual([VERSION]);
    expect(saved.files).toEqual(FILES.map(asPath).sort());
  });

  it('with the internet gone, the app opens and a whole game can be played', async ({ device, site }) => {
    let page = await device.launch();
    await savedForOffline(page);
    await startGame(page);
    await site.server.close();   // no internet at all

    page = await device.launch();   // close the app and open it again
    await expect(heading(page)).toHaveText('Game 1');
    await expect(pot(page)).toHaveText('$30.00');
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].map(f => `${f.weight} ${f.status}`).sort();
    });
    expect(fonts).toEqual(['400 loaded', '600 loaded', '800 loaded']);

    await page.getByRole('button', { name: 'Add a rebuy' }).click();
    await sheet(page).getByRole('button', { name: 'Ben', exact: true }).click();
    await sheet(page).getByRole('button', { name: 'Add $10 rebuy for Ben' }).click();
    await expect(pot(page)).toHaveText('$40.00');
    await page.getByRole('button', { name: 'Cash out' }).click();
    await count(page, 'Ana', { Black: 2 });
    await count(page, 'Ben', { Black: 4 });
    await count(page, 'Cy', { Black: 2 });
    await page.getByRole('button', { name: 'See results' }).click();
    await page.locator('.screen li.row', { hasText: 'Ben' }).getByRole('button', { name: 'Pay' }).click();
    await sheet(page).getByRole('button', { name: 'Mark as paid' }).click();
    await expect(page.locator('section[aria-labelledby="pay-h"] .label-row span')).toHaveText('1 of 2 settled');

    page = await device.launch();   // and everything is still there next time
    await expect(heading(page)).toHaveText('Results');
  });

  it('on wifi that has no internet, it opens right away instead of waiting', async ({ device, site }) => {
    const page = await device.launch();
    await savedForOffline(page);
    await startGame(page);
    site.server.hang();   // connections go through but nothing ever comes back
    const started = Date.now();
    await page.reload({ timeout: 10000 });
    await expect(heading(page)).toHaveText('Game 1');
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('changes you publish show up on the launch after next', async ({ device, site }) => {
    const build = page => page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--build').trim());
    let page = await device.launch();
    await savedForOffline(page);
    site.edit('styles.css', css => css + '\nbody { --build: 2; }\n');

    page = await device.launch();
    expect(await build(page)).toBe('');   // opens from the saved copy right away...
    await expect.poll(() => page.evaluate(async () => (await (await caches.match('styles.css')).text()).includes('--build')),
      { message: 'the background check saves the new styles.css' }).toBe(true);

    page = await device.launch();
    expect(await build(page)).toBe('2');   // ...and the next launch has the change
  });

  it('changing VERSION in sw.js deletes the old saved copy', async ({ device, site }) => {
    let page = await device.launch();
    await savedForOffline(page);
    site.edit('sw.js', sw => sw.replace(`'${VERSION}'`, `'${VERSION}-next'`));
    site.edit('scripts.js', js => js + '\nwindow.build = 3;\n');

    page = await device.launch();
    await expect.poll(() => page.evaluate(() => caches.keys()), { timeout: 15000 }).toEqual([`${VERSION}-next`]);
    page = await device.launch();
    expect(await page.evaluate(() => window.build)).toBe(3);
  });
});
