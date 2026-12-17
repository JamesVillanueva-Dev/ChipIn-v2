Project for CSE 170 class

## Running it locally

```sh
npm run serve        # then open http://127.0.0.1:8080
```

Opening `index.html` straight from disk also works, but the offline copy (`sw.js`) only runs when the app is served.

## How the code is organized

There's no framework and no build step. The browser runs these files as they are:

| File | What it is |
| --- | --- |
| `index.html` | An empty page with `<div id="app">`. `scripts.js` draws everything into it. |
| `scripts.js` | The whole app. A comment at the top explains how it works, and the file is split into sections (`/* ===== screens ===== */` and so on). |
| `styles.css` | All the styles, in 17 numbered sections listed at the top. The colors, corners and spacing are variables in section 2. |
| `sw.js` | The service worker. It keeps a copy of the app on the device so it works offline. |
| `manifest.webmanifest`, icons | Let people add the app to their home screen. |
| `fonts/` | Inter, bundled so the app needs no internet. |
| `llms.txt` | A plain-text description of the app for AI tools and chatbots ([llmstxt.org](https://llmstxt.org)). The app itself never loads it. |
| `robots.txt` | Lets every crawler (search engines, AI) read the site. Crawlers only read it at a domain's root, so it only takes effect if the app gets its own domain. |

### How `scripts.js` works

1. **One `state` object** holds everything the app knows: the saved games, which screen and sheet are open, and any form being filled in.
2. **`render()` draws the whole app from `state`.** It draws the current screen from `SCREENS`, plus the toast and the open sheet from `SHEETS`. Screens and sheets are plain functions that return HTML strings.
3. **Every change goes through `act(name, data)`.** It runs `ACTIONS[name]`, saves, and draws again. The only exception is `data-bind` (below), which copies what someone types straight into `state`.

The HTML says which action an element runs:

| Attribute | What it does |
| --- | --- |
| `data-do="openPlayer" data-id="p2"` | Tapping it runs `ACTIONS.openPlayer({ id: 'p2' })`. |
| `data-act="pickBuyIn"` | Changing the field runs the action with `{ value }`, plus the field's other `data-*` values. |
| `data-submit="addPlayer"` | Submitting the form runs the action. |
| `data-bind="draft.name"` | Typing copies the value into `state.draft.name` without drawing again, so the cursor stays put. |

Every function, and every type of saved data (`Game`, `Player`, `Chip`…), has a JSDoc comment, so VS Code shows what it takes and returns when you hover over it.

### Making changes

- **A new button:** write an action in `ACTIONS` and point a `data-do` at it. The action only changes `state`; `act()` does the saving and drawing.
- **A new sheet:** add a function to `SHEETS` that starts with `sheetHead(title)`, plus an action that sets `state.sheet` to its name. `render()` puts it in a modal `<dialog>` and moves focus into it.
- **A new screen:** add a function to `SCREENS` and set `state.screen` to its name.
- **An undo:** call `toast(text, undo)` with a function that puts things back. The message then gets an Undo button.

Rules to keep:

- **Money is whole cents** (`1000` is $10.00). Use `money()` and `moneyShort()` to show it.
- **Don't rename fields of `Game` or `Player`.** Games are saved on the phone exactly as they are, and old games would break. Add new fields as optional instead.
- **Clean names with `cleanText()`** before keeping them, since they end up inside HTML.
- **Use the HTML element that means what you're showing:**
  - Pick-one choices are radio buttons (`radioGroup`).
  - The chip editor is a `<table>`.
  - Lists of values are `<dl>`, totals are `<output>`, and times are `<time>`.
  - There are no inline `style=""` attributes, except `--c` for a chip or avatar color. `app.spec.js` checks this.
- **Use the CSS variables from section 2** instead of new colors or sizes.
- **New files the app loads** (an image, a font) go in `FILES` in `sw.js`. Change `VERSION` there only when you remove or rename a file.
- **Keep `llms.txt` true.** If you change what the app does (buy-in amounts, the starting chips, a feature), update its description there too.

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
| `tests/cashout.spec.js` | Cash out: counting chips, totals matching the pot, results, paying out, finishing a game |
| `tests/layout.spec.js` | Nothing wider than a 320px phone, Add button styling, chip table alignment, dropdown arrows |
| `tests/offline.spec.js` | Works with no internet, opens right away on wifi with no internet, updates arrive, `sw.js` lists every file |

If you add a file the app loads (an image, a font), add it to `FILES` in `sw.js`, or `offline.spec.js` will fail.

When you write a test, import `test` and `expect` from `tests/fixtures.js` instead of from `@playwright/test`. That way each test gets its own server and fails on console errors. `fixtures.js` also has the steps most tests repeat, such as `startGame(page)`, `openPlayer(page, 'Ben')` and `count(page, 'Ana', { Black: 2 })`.
