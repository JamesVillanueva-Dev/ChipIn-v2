Project for CSE 170 class

## Running it locally

```sh
npm run serve        # then open http://127.0.0.1:8080
```

Opening `index.html` straight from disk also works, but the offline copy (`sw.js`) only runs when the app is served.

## Tests

The tests open the real app in real browsers and use it like a person would: Chromium at phone and desktop sizes, and WebKit (Safari's engine) as an iPhone. Any error in the browser console fails the test.

First time only:

```sh
npm install
npx playwright install chromium webkit
```

Then:

```sh
npm test               # run everything (about 40 seconds)
npm run test:ui        # watch the tests run, step by step
npm run test:report    # see the last run's results, with screenshots and traces of failures
npx playwright test tests/setup.spec.js --project=desktop   # one file, one browser
```

| File | What it checks |
| --- | --- |
| `tests/app.spec.js` | Home screen, help, games saved across reloads, no requests to other sites, the Inter font |
| `tests/setup.spec.js` | New game: buy-in presets and Other, the chip table, adding players, banker, errors before starting |
| `tests/game.spec.js` | Live game: the pot, rebuys, adding players, chip values, players leaving mid-game |
| `tests/cashout.spec.js` | Cash out: counting chips, totals matching the pot, results, paying out, Venmo demo, finishing a game |
| `tests/layout.spec.js` | Nothing wider than a 320px phone, Add button styling, chip table alignment, dropdown arrows |
| `tests/offline.spec.js` | Works with no internet, opens right away on wifi with no internet, updates arrive, `sw.js` lists every file |

If you add a file the app loads (an image, a font), add it to `FILES` in `sw.js`, or `offline.spec.js` will fail.
