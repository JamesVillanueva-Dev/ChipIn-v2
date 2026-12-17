/* ChipIn: keeps track of the money at poker night.

   HOW THIS FILE WORKS
   Everything the app knows is in one object, `state`: the saved games, which screen and sheet are open, and any
   form being filled in. render() draws the whole app from it: the current screen (SCREENS), with the toast and the
   open sheet (SHEETS) on top. Screens and sheets are plain functions that return HTML.

   Every change goes through act(name, data), which runs ACTIONS[name], saves the games, and draws again.
   The HTML says which action an element runs:
     data-do="name"       tapping it runs that action, with the element's other data-* values (data-id and so on)
     data-act="name"      typing in or changing the field runs that action, with { value } and its other data-* values
     data-submit="name"   submitting the form runs that action
     data-bind="a.b"      typing copies the value into state.a.b without drawing again, so the cursor stays put;
       plus data-live     ...then draws again (the rebuy search filters as you type)
       plus data-sum      ...then updates only the check under the chip editor

   CONVENTIONS
   - Money is always whole cents (1000 is $10.00). money() and moneyShort() turn it into text.
   - Games are saved exactly as they are (see save()), so renaming a field of Game or Player breaks saved games.
   - Names people type are cleaned (cleanText) before they're kept, since they end up inside HTML.

   SECTIONS
   data types · helpers · game rules and math · chip editor drafts · state and saving · screens · sheets ·
   render · actions · events · start · offline */
'use strict';

/* ========== data types (for JSDoc and editor hints; nothing here runs) ========== */

/**
 * A kind of chip in a game.
 * @typedef {Object} Chip
 * @property {string} id     Short id, e.g. 'w'. The key for this chip in a {@link Mix}.
 * @property {string} name   e.g. 'White'
 * @property {string} color  CSS hex color, e.g. '#FFFFFF'
 * @property {number} value  What one chip is worth, in cents
 */

/**
 * How many of each chip, by chip id, e.g. { w: 10, r: 4 }. Chips that aren't there count as 0.
 * @typedef {Object<string, number>} Mix
 */

/**
 * Money a player put in.
 * @typedef {Object} LedgerEntry
 * @property {'Buy-in'|'Rebuy'} type
 * @property {number} amount  In cents
 * @property {Mix} chips      The chips they got for it
 */

/**
 * @typedef {Object} Player
 * @property {string} id
 * @property {string} name
 * @property {string} init     Initials, shown in their avatar
 * @property {string} color    Avatar color
 * @property {string} [left]   The clock time they left mid-game, e.g. '9:41 pm'. Not there while they're playing.
 * @property {number} [leftAt] The same moment in ms since 1970 (not in games saved before it was added)
 */

/**
 * One poker night. Saved on the device as it is, so renaming a field breaks saved games.
 * @typedef {Object} Game
 * @property {string} id
 * @property {string} name
 * @property {string} date        The day it was played, e.g. 'Dec 5'
 * @property {string} started     The clock time it started, e.g. '9:41 pm'
 * @property {number} [startedAt] The same moment in ms since 1970 (not in games saved before it was added)
 * @property {number} buyIn       In cents
 * @property {'live'|'cashout'|'results'|'done'} status
 * @property {Chip[]} chips
 * @property {Mix} mix            The chips one buy-in gets
 * @property {Player[]} players   In the order they joined
 * @property {string} banker      The banker's player id
 * @property {Object<string, LedgerEntry[]>} ledger      Money each player put in, by player id
 * @property {Object<string, Mix|null>|null} counts      The chips each player ended with (or left with), by player id.
 *                                                        null until cash out starts or someone leaves; null for one
 *                                                        player means not counted yet.
 * @property {Object<string, number>} [countedAt]        When each count was saved, in ms since 1970
 * @property {Object<string, true>} paid                 Players the banker has paid, by player id
 */

/**
 * A chip in the chip editor: its value as typed dollars instead of cents.
 * @typedef {Chip & { dollars: string }} ChipDraft
 */

/**
 * What the chip editor works on (the New game form, and the Edit chip values sheet).
 * @typedef {Object} ChipEditorDraft
 * @property {ChipDraft[]} chips
 * @property {Object<string, number|string>} mix  Chips per buy-in, by chip id (strings while they're being typed)
 * @property {number} buyIn  In cents
 */

/**
 * The New game form, as it's filled in.
 * @typedef {ChipEditorDraft & {
 *   name: string, custom: boolean, customText: string, names: string[], banker: string
 * }} GameDraft
 *   custom: "Other" is picked, so the buy-in is typed (customText, in dollars). banker: the banker's name.
 */

/**
 * Everything the app knows right now. Only `games` (and which one is open) is saved.
 * @typedef {Object} State
 * @property {Game[]} games
 * @property {number} gameIndex  The open game: its index in games
 * @property {'home'|'setup'|'live'|'cashout'|'results'} screen  A key of SCREENS
 * @property {string|null} sheet  The open sheet (a key of SHEETS), or null
 * @property {GameDraft|ChipEditorDraft|{name: string}|null} draft  The form being filled in, if any
 * @property {string} error      The error shown on the form being filled in
 * @property {string} nameError  "Enter a name", under the New game player field
 * @property {{text: string, undo?: function(): void}|null} toast  The message at the bottom, with its Undo
 * @property {{playerId: string|null, mode: 'standard'|'choose', chips: Mix}|null} rebuy  The Add a rebuy sheet
 * @property {string} playerSearch  "Find a player" on the Add a rebuy sheet (more than 6 players)
 * @property {{playerId: string, chips: Mix}|null} counting  The Count and Remove sheets: whose chips, counted so far
 * @property {string|null} playerId  Whose details the player sheet shows
 * @property {string|null} payeeId   Who the Pay and Mark as unpaid sheets are about
 * @property {string|null} sheetBeforeUnpay  Where Mark as unpaid goes back to (the player sheet, or nothing)
 * @property {string|null} justRebought  The player whose row is highlighted after their rebuy
 * @property {string|null} focusId  A field to focus (with its text selected) after the next render
 */

/* ========== helpers: text, money, time, and small pieces of HTML ========== */

/** SVG drawing for each icon, on a 24×24 grid. Drawn by icon(). */
const ICONS = {
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  tick: '<path d="M20 6 9 17l-5-5"/>',
  warn: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  user: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>'
};

/**
 * An icon as inline SVG. Icons are decoration, hidden from screen readers: the text or label next to them says what they mean.
 * @param {keyof typeof ICONS} name
 * @param {number} [size=18]  Width and height, in px
 * @param {string} [color='currentColor']  Line color (any CSS color)
 * @returns {string} HTML
 */
function icon(name, size = 18, color = 'currentColor') {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}

/** The faint "›" at the end of rows that open something. */
const CHEVRON = icon('right', 16, 'rgba(255,255,255,.5)');

/**
 * Money with cents, for totals and amount columns: 1000 → "$10.00".
 * @param {number} cents
 * @returns {string}
 */
const money = cents => '$' + (cents / 100).toFixed(2);

/**
 * Money with cents only when there are some, for labels like "$10 buy-in": 1000 → "$10", 1250 → "$12.50".
 * @param {number} cents
 * @returns {string}
 */
const moneyShort = cents => (cents % 100 ? money(cents) : '$' + cents / 100);

/**
 * Typed dollars as cents: "12.5" → 1250. Anything that isn't a number is 0.
 * @param {string|number} dollars
 * @returns {number}
 */
const toCents = dollars => Math.round(parseFloat(dollars) * 100) || 0;

/**
 * Text someone typed, made safe to put in HTML: drops < > & " and trims the ends.
 * @param {string} text
 * @returns {string}
 */
const cleanText = text => String(text).replace(/[<>&"]/g, '').trim();

/**
 * A number of things, in words: "1 player", "3 players".
 * @param {number} n
 * @param {string} word  The singular, which gets an "s" for any other number
 * @returns {string}
 */
const countText = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * A short random id, like "k3j9xq".
 * @returns {string}
 */
const newId = () => Math.random().toString(36).slice(2, 8);

/**
 * A deep copy of plain data (objects, arrays, strings, numbers).
 * @template T
 * @param {T} data
 * @returns {T}
 */
const copy = data => JSON.parse(JSON.stringify(data));

/**
 * Runs `toHtml` on each item and joins the results.
 * @template T
 * @param {T[]} items
 * @param {function(T, number): string} toHtml  Gets each item and its index
 * @returns {string} HTML
 */
const each = (items, toHtml) => items.map(toHtml).join('');

/**
 * Up to two letters for an avatar: "Ana Lee" → "AL", "Ben" → "BE".
 * @param {string} name
 * @returns {string}
 */
function initials(name) {
  const words = name.split(/\s+/);
  return (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase();
}

/**
 * Whether a color looks light, by its perceived brightness.
 * @param {string} hex  e.g. '#DC2F3C'
 * @returns {boolean}
 */
function isLightColor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const red = n >> 16, green = (n >> 8) & 255, blue = n & 255;
  return (red * 299 + green * 587 + blue * 114) / 1000 > 150;
}

/**
 * A clock time, like "9:41 pm".
 * @param {Date} [date]  Now, if left out
 * @returns {string}
 */
const clockTime = (date = new Date()) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();

/**
 * "just now" within a minute, otherwise "at 9:41 pm".
 * @param {number} ms  A moment, in ms since 1970
 * @returns {string}
 */
const sinceText = ms => (Date.now() - ms < 60000 ? 'just now' : 'at ' + clockTime(new Date(ms)));

/**
 * A time or date on screen, in a <time> element with the exact moment when it's known
 * (games saved before the moment was kept only have the text).
 * @param {string} text  What to show, like "9:41 pm" or "Dec 5"
 * @param {number} [ms]  The moment, in ms since 1970
 * @returns {string} HTML
 */
const timeTag = (text, ms) => (ms ? `<time datetime="${new Date(ms).toISOString()}">${text}</time>` : text);

/**
 * A drawn chip: a colored circle with the dashed chip edge.
 * Next to its written name it's decoration; on its own (as in "● ×10") it's a picture of that chip, named for screen readers.
 * @param {Chip} chip
 * @param {string} [cls='']  Extra class: 'dot' for the small one
 * @param {boolean} [named=false]  true when its name isn't written next to it
 * @returns {string} HTML
 */
function drawChip(chip, cls = '', named = false) {
  const edge = isLightColor(chip.color) ? '#3A3A3A' : '#FFFFFF';   // a dark edge on light chips, a white one on dark chips
  const meaning = named ? `role="img" aria-label="${chip.name}"` : 'aria-hidden="true"';
  return `<span class="chip ${cls}" style="--c:${chip.color};--ring:${edge}" ${meaning}></span>`;
}

/**
 * A player's round avatar with their initials. Decoration: their name is always written next to it.
 * @param {Player} player
 * @returns {string} HTML
 */
const avatar = player => `<span class="av" style="--c:${player.color}" aria-hidden="true">${player.init}</span>`;

/* ========== game rules and math ========== */

/** Avatar colors, handed out to players in this order. */
const PLAYER_COLORS = ['#E8A33D', '#4C9BE8', '#B07CE8', '#E86FA3', '#5CC489', '#E8D24C', '#4CD3D3', '#F08A5D'];

/** @type {Chip[]} The chips a new game starts with. */
const DEFAULT_CHIPS = [
  { id: 'w', name: 'White', color: '#FFFFFF', value: 10 },
  { id: 'r', name: 'Red', color: '#DC2F3C', value: 25 },
  { id: 'g', name: 'Green', color: '#3A9D5D', value: 100 },
  { id: 'b', name: 'Black', color: '#121212', value: 500 }
];

/** @type {Object<number, Mix>} The buy-in amounts on the menu (in cents) and the usual chips for each. */
const BUY_IN_MIXES = {
  500: { w: 10, r: 4, g: 3 },
  1000: { w: 10, r: 4, g: 3, b: 1 },
  2000: { w: 10, r: 4, g: 3, b: 3 }
};

/** The buy-in a new game starts with, in cents. */
const DEFAULT_BUY_IN = 1000;

/**
 * What some chips are worth, in cents.
 * @param {Game} game  Has the chip values
 * @param {Mix} chips
 * @returns {number}
 */
const worth = (game, chips) => game.chips.reduce((sum, chip) => sum + (chips[chip.id] || 0) * chip.value, 0);

/**
 * How many chips, in words: "1 chip", "12 chips".
 * @param {Mix} chips
 * @returns {string}
 */
function chipCountText(chips) {
  return countText(Object.values(chips).reduce((sum, count) => sum + count, 0), 'chip');
}

/**
 * Everything a player has put in (their buy-in and rebuys), in cents.
 * @param {Game} game
 * @param {string} playerId
 * @returns {number}
 */
const paidIn = (game, playerId) => game.ledger[playerId].reduce((sum, entry) => sum + entry.amount, 0);

/**
 * All the money in the game: everyone's buy-ins and rebuys, in cents. Players who left mid-game still count.
 * @param {Game} game
 * @returns {number}
 */
const potTotal = game => game.players.reduce((sum, player) => sum + paidIn(game, player.id), 0);

/**
 * What all the chips counted so far are worth, in cents.
 * @param {Game} game
 * @returns {number}
 */
const countedTotal = game => game.players.reduce((sum, player) => sum + (game.counts[player.id] ? worth(game, game.counts[player.id]) : 0), 0);

/**
 * The money the banker has on them: everything paid in, less what they've already paid players who left.
 * @param {Game} game
 * @returns {number} In cents
 */
const bankerHolds = game => potTotal(game) - game.players
  .filter(player => player.left && game.paid[player.id])
  .reduce((sum, player) => sum + worth(game, game.counts[player.id]), 0);

/**
 * @param {Game} game
 * @param {string} id
 * @returns {Player}
 */
const findPlayer = (game, id) => game.players.find(player => player.id === id);

/**
 * The players still at the table (not the ones who left mid-game).
 * @param {Game} game
 * @returns {Player[]}
 */
const activePlayers = game => game.players.filter(player => !player.left);

/**
 * @param {Game} game
 * @returns {Player}
 */
const bankerOf = game => findPlayer(game, game.banker);

/**
 * The screen a game opens on: where it was left off. A finished game opens on its results.
 * @param {Game} game
 * @returns {State['screen']}
 */
const screenFor = game => ({ live: 'live', cashout: 'cashout', results: 'results', done: 'results' })[game.status];

/**
 * A new player.
 * @param {string} name  Already cleaned
 * @param {number} index  How many players joined before them, which picks their avatar color
 * @returns {Player}
 */
function makePlayer(name, index) {
  return { id: newId(), name, init: initials(name), color: PLAYER_COLORS[index % PLAYER_COLORS.length] };
}

/**
 * A buy-in at the game's buy-in amount, for its usual chips. Every player's first ledger entry.
 * @param {Game} game
 * @returns {LedgerEntry}
 */
const buyInEntry = game => ({ type: 'Buy-in', amount: game.buyIn, chips: { ...game.mix } });

/**
 * A new game, with everyone bought in once.
 * @param {Object} setup
 * @param {string} setup.name
 * @param {number} setup.buyIn  In cents
 * @param {string[]} setup.names  Player names, in the order they were added
 * @param {string} setup.bankerName  One of names
 * @param {Chip[]} setup.chips
 * @param {Mix} setup.mix  The chips one buy-in gets
 * @param {Date} setup.now  When it starts
 * @returns {Game}
 */
function makeGame({ name, buyIn, names, bankerName, chips, mix, now }) {
  const players = names.map((playerName, index) => makePlayer(playerName, index));
  const game = {
    id: newId(), name, buyIn, status: 'live',
    date: now.toLocaleDateString([], { month: 'short', day: 'numeric' }), started: clockTime(now), startedAt: now.getTime(),
    chips: copy(chips), mix: { ...mix },
    players, banker: players.find(player => player.name === bankerName).id,
    ledger: {}, counts: null, paid: {}
  };
  players.forEach(player => { game.ledger[player.id] = [buyInEntry(game)]; });
  return game;
}

/*  Leaving mid-game means cashing out early: the player's chips get counted and the banker pays them, but they stay
    in the game's books. Their buy-ins are still in the pot and their count still counts, so the totals match at the
    end. The "removePlayer" action does that; undoLeaving() brings them back and clears their count. */

/**
 * Brings back a player who left mid-game, as if they never left.
 * @param {Game} game
 * @param {Player} player
 */
function undoLeaving(game, player) {
  delete player.left;
  delete player.leftAt;
  game.counts[player.id] = null;
}

/**
 * Changes how many of a chip there are, never below 0: one more or one less (delta, from the − and + buttons),
 * or a typed number (value, from the field between them). Anything typed that isn't a digit is ignored.
 * @param {Mix} chips  Changed in place
 * @param {{chip: string, delta?: string, value?: string}} change  The chip's id, and either delta ('1' or '-1') or value
 */
function changeChipCount(chips, { chip, delta, value }) {
  chips[chip] = value === undefined
    ? Math.max(0, (chips[chip] || 0) + Number(delta))
    : parseInt(value.replace(/\D/g, ''), 10) || 0;
}

/* ========== chip editor drafts ==========
   The chip editor (New game screen, Edit chip values sheet) works on a copy of the chips where values are typed
   dollars and counts may be strings from the inputs. readChipDrafts() checks it and turns it back into chips. */

/**
 * Chips as the chip editor shows them, with values as dollars.
 * @param {Chip[]} chips
 * @returns {ChipDraft[]}
 */
const toChipDrafts = chips => chips.map(chip => ({ ...chip, dollars: (chip.value / 100).toFixed(2) }));

/**
 * What one chip in the editor is worth, in cents.
 * @param {ChipDraft} chip
 * @returns {number}
 */
const draftChipValue = chip => toCents(chip.dollars);

/**
 * What one buy-in's chips add up to in the editor, in cents.
 * @param {{chips: ChipDraft[], mix: Object<string, number|string>}} draft
 * @returns {number}
 */
const draftMixWorth = draft => draft.chips.reduce((sum, chip) => sum + (parseInt(draft.mix[chip.id]) || 0) * draftChipValue(chip), 0);

/**
 * Whether two mixes have the same count of every chip (a missing chip, 0 and "0" are the same).
 * @param {Object<string, number|string>} a
 * @param {Object<string, number|string>} b
 * @returns {boolean}
 */
function sameMix(a, b) {
  const chipIds = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...chipIds].every(id => (parseInt(a[id]) || 0) === (parseInt(b[id]) || 0));
}

/**
 * The usual chips for a buy-in. Amounts on the menu have their own mix. Any other amount gets the biggest menu mix
 * that fits, then the rest in the biggest chips that fit (so $15 is the $10 mix plus one more black).
 * @param {ChipEditorDraft} draft  Has the chip values
 * @param {number} amount  In cents
 * @returns {Mix}
 */
function usualMix(draft, amount) {
  if (BUY_IN_MIXES[amount]) return { ...BUY_IN_MIXES[amount] };
  const base = Object.keys(BUY_IN_MIXES).map(Number)
    .filter(menuAmount => menuAmount < amount && draftMixWorth({ chips: draft.chips, mix: BUY_IN_MIXES[menuAmount] }) <= amount)
    .pop();
  const mix = base ? { ...BUY_IN_MIXES[base] } : {};
  let rest = amount - draftMixWorth({ chips: draft.chips, mix });
  const biggestFirst = draft.chips.map(chip => [chip.id, draftChipValue(chip)]).filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
  for (const [chipId, value] of biggestFirst) {
    const n = Math.floor(rest / value);
    if (n > 0) {
      mix[chipId] = (mix[chipId] || 0) + n;
      rest -= n * value;
    }
  }
  return mix;
}

/**
 * Changes the buy-in amount. If the chip counts are still the usual mix, they switch to the usual mix for the new
 * amount; counts someone changed by hand stay.
 * @param {ChipEditorDraft} draft  Changed in place
 * @param {number} amount  In cents
 */
function setBuyIn(draft, amount) {
  if (sameMix(draft.mix, usualMix(draft, +draft.buyIn))) draft.mix = usualMix(draft, amount);
  draft.buyIn = amount;
}

/**
 * Checks the chip editor and turns it back into chips and a mix.
 * @param {ChipEditorDraft} draft
 * @returns {{chips: Chip[], mix: Mix, error?: undefined} | {error: string}}  An error to show, if something's off
 */
function readChipDrafts(draft) {
  const chips = draft.chips.map(chip => ({ id: chip.id, name: cleanText(chip.name) || 'Chip', color: chip.color, value: draftChipValue(chip) }));
  if (chips.some(chip => !(chip.value > 0))) return { error: 'Every chip needs a value over $0.' };
  const mix = {};
  for (const chip of chips) {
    const n = parseInt(draft.mix[chip.id]) || 0;
    if (n > 0) mix[chip.id] = n;
  }
  const total = draftMixWorth(draft);
  if (total !== +draft.buyIn) return { error: `Buy-in chips add up to ${money(total)}. They need to make ${money(+draft.buyIn)}.` };
  return { chips, mix };
}

/* ========== state and saving ==========
   Games are saved on this device (localStorage), so a reload, or the phone closing the app, doesn't lose them.
   The game that was open comes back open. */

const STORAGE_KEY = 'chipin';
const app = document.getElementById('app');

/** @type {State} */
let state;
let toastTimer;

/** Loads the saved games into a fresh state. Anything unreadable is treated as no saved games. */
function load() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) {}   // private mode or broken data: start empty
  const games = saved && Array.isArray(saved.games) ? saved.games : [];
  const open = saved && games[saved.open] ? saved.open : null;
  state = {
    games, gameIndex: open ?? 0, screen: open === null ? 'home' : screenFor(games[open]),
    sheet: null, draft: null, error: '', nameError: '', toast: null,
    rebuy: null, playerSearch: '', counting: null, playerId: null, payeeId: null, sheetBeforeUnpay: null,
    justRebought: null, focusId: null
  };
}

/** Saves the games, and which one is open (only while it's on screen). */
function save() {
  const open = ['live', 'cashout', 'results'].includes(state.screen) ? state.gameIndex : null;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ games: state.games, open })); } catch (e) {}   // full or blocked: keep going
}

/**
 * The open game.
 * @returns {Game}
 */
const currentGame = () => state.games[state.gameIndex];

/**
 * Shows a message at the bottom for 6 seconds.
 * @param {string} text
 * @param {function(): void} [undo]  Puts things back; adds an Undo button to the message
 */
function toast(text, undo) {
  clearTimeout(toastTimer);
  state.toast = { text, undo };
  toastTimer = setTimeout(() => {
    state.toast = null;
    render();
  }, 6000);
}

/**
 * Opens the Pay sheet for a player.
 * @param {Player} player
 */
function openPaySheet(player) {
  state.payeeId = player.id;
  state.sheet = 'pay';
}

/* ========== screens ==========
   Each screen returns its whole HTML: a .screen with a scrolling <main> and a <footer> holding its main button. */

/** Words for each game status, in the home list. */
const STATUS_LABELS = { live: 'Playing now', cashout: 'Cashing out', results: 'Paying out', done: 'Finished' };

/**
 * Home: every game, newest first.
 * @returns {string} HTML
 */
function homeScreen() {
  const rows = state.games.map(gameRow).reverse().join('');
  const list = state.games.length ? `<ul class="list">${rows}</ul>` : '<p class="empty-state">No games yet. Start one when the chips come out.</p>';
  return `<div class="screen">
    <main>
      <header class="top"><button class="icon" data-do="openHelp" aria-label="How ChipIn works">${icon('help', 18)}</button></header>
      <hgroup><h1>ChipIn</h1><p class="meta">Keeps track of the money at poker night</p></hgroup>
      <section aria-labelledby="games-h"><h2 class="label label-row" id="games-h">Your games</h2>${list}</section>
    </main>
    <footer><button class="primary" data-do="newGame">New game</button></footer>
  </div>`;
}

/**
 * A game in the home list.
 * @param {Game} game
 * @param {number} index  Its index in state.games
 * @returns {string} HTML
 */
function gameRow(game, index) {
  return `
    <li><button class="row" data-do="openGame" data-index="${index}">
      <span class="grow"><strong>${game.name}</strong><small>${STATUS_LABELS[game.status]} · ${game.players.length} players · ${money(potTotal(game))} pot</small></span>
      ${CHEVRON}
    </button></li>`;
}

/**
 * New game: its name, buy-in, chips, players and banker. Fills in state.draft (a GameDraft).
 * @returns {string} HTML
 */
function setupScreen() {
  const draft = state.draft;
  const menuAmounts = Object.keys(BUY_IN_MIXES).map(Number);
  const buyInOptions = each(menuAmounts, amount => `<option value="${amount}" ${!draft.custom && +draft.buyIn === amount ? 'selected' : ''}>${moneyShort(amount)}</option>`) +
    `<option value="other" ${draft.custom ? 'selected' : ''}>Other</option>`;
  const customAmount = draft.custom ? `<label class="field attached">Buy-in amount ($)
          <input id="g-custom" inputmode="decimal" value="${draft.customText}" data-act="typeBuyIn" placeholder="25.00" autocomplete="off">
        </label>` : '';
  const names = each(draft.names, (name, index) =>
    `<li class="row"><span class="grow"><strong>${name}</strong></span><button type="button" class="x" data-do="removeName" data-index="${index}" aria-label="Remove ${name}">${icon('x', 14)}</button></li>`);
  const bankerOptions = each(draft.names, name => `<option ${draft.banker === name ? 'selected' : ''}>${name}</option>`) || '<option value="">Add players first</option>';
  const nameInvalid = state.nameError ? ' aria-invalid="true"' : '';
  return `<div class="screen">
    <main>
      <header class="top"><button class="back" data-do="goHome">${icon('left')}Games</button></header>
      <h1>New game</h1>
      <form id="setup" class="form" data-submit="startGame">
        <label class="field">Game name <input id="g-name" data-bind="draft.name" value="${draft.name}" required></label>
        <label class="field">Buy-in
          <select id="g-buyin" data-act="pickBuyIn">${buyInOptions}</select>
        </label>
        ${customAmount}
        <fieldset class="field"><legend>Chips</legend>${chipEditor(draft)}</fieldset>
        <fieldset class="field"><legend>Players</legend>
          <ul class="list names">${names}</ul>
          <div class="addrow"><input id="g-player" placeholder="Name" aria-label="New player name" aria-describedby="g-player-err"${nameInvalid}><button type="button" class="add" data-do="addName" aria-label="Add player">${icon('plus', 16)}Add</button></div>
          <p class="err" id="g-player-err" role="alert">${state.nameError}</p>
        </fieldset>
        <label class="field">Banker (holds the money)
          <select id="g-banker" data-bind="draft.banker">${bankerOptions}</select>
        </label>
        <p class="err" role="alert">${state.error}</p>
      </form>
    </main>
    <footer><button class="primary" type="submit" form="setup">Start game</button></footer>
  </div>`;
}

/**
 * The live game: the pot, the players at the table, and the players who left.
 * @returns {string} HTML
 */
function liveScreen() {
  const game = currentGame(), playing = activePlayers(game), gone = game.players.filter(player => player.left);
  const goneSection = gone.length ? `<section aria-labelledby="gone-h">
        <h2 class="label label-row" id="gone-h">${gone.length} left the game</h2>
        <ul class="list">${each(gone, player => leftPlayerRow(game, player))}</ul>
      </section>` : '';
  return `<div class="screen">
    <main>
      <header class="top">
        <button class="back" data-do="goHome">${icon('left')}Games</button>
        <div class="tools">
          <button class="icon" data-do="openHelp" aria-label="How ChipIn works">${icon('help', 18)}</button>
          <button class="icon" data-do="openAddPlayer" aria-label="Add a player">${icon('user', 17)}</button>
        </div>
      </header>
      <hgroup><h1>${game.name}</h1><p class="meta">${bankerOf(game).name} is the banker · ${moneyShort(game.buyIn)} buy-in · started ${timeTag(game.started, game.startedAt)}</p></hgroup>
      <section class="card" aria-labelledby="pot-h">
        <h2 id="pot-h">In the pot</h2>
        <p class="potnum">${money(potTotal(game))}</p>
        <div class="two">
          <button class="outline sm" data-do="openRebuy">Add a rebuy</button>
          <button class="secondary sm" data-do="showChipValues">Chip values</button>
        </div>
      </section>
      <section aria-labelledby="players-h">
        <h2 class="label label-row" id="players-h">${countText(playing.length, 'player')}</h2>
        <ul class="list">${each(playing, player => playerRow(game, player))}</ul>
      </section>
      ${goneSection}
    </main>
    <footer><button class="primary" data-do="startCashOut">Cash out ${icon('arrow')}</button></footer>
  </div>`;
}

/**
 * A player at the table: their buy-in and rebuys as tags, and their total in. Tapping opens their details.
 * @param {Game} game
 * @param {Player} player
 * @returns {string} HTML
 */
function playerRow(game, player) {
  const tags = each(game.ledger[player.id], entry =>
    `<span class="tag">${entry.type} ${moneyShort(entry.amount)} ${each(game.chips.filter(chip => entry.chips[chip.id]), chip => drawChip(chip, 'dot'))}</span>`);
  const bankerTag = player.id === game.banker ? ' <small>· Banker</small>' : '';
  return `<li><button class="row ${state.justRebought === player.id ? 'hl' : ''}" data-do="openPlayer" data-id="${player.id}">
      ${avatar(player)}
      <span class="grow"><strong>${player.name}${bankerTag}</strong><span class="tags">${tags}</span></span>
      <span class="amt">${money(paidIn(game, player.id))}</span>${CHEVRON}
    </button></li>`;
}

/**
 * A player who left mid-game: when, and whether they've been paid.
 * @param {Game} game
 * @param {Player} player
 * @returns {string} HTML
 */
function leftPlayerRow(game, player) {
  const out = worth(game, game.counts[player.id]);
  const status = !out ? 'no chips left' : game.paid[player.id] ? `paid ${money(out)}` : `owed ${money(out)}`;
  return `<li><button class="row gone" data-do="openPlayer" data-id="${player.id}">
      ${avatar(player)}
      <span class="grow"><strong>${player.name}</strong><small>Left at ${timeTag(player.left, player.leftAt)} · ${status}</small></span>
      <span class="amt">${money(paidIn(game, player.id))}</span>${CHEVRON}
    </button></li>`;
}

/**
 * Cash out: count everyone's chips. Results open once everyone's counted and the total matches the pot.
 * @returns {string} HTML
 */
function cashOutScreen() {
  const game = currentGame(), counted = countedTotal(game), pot = potTotal(game), diff = counted - pot, all = game.players.length;
  const done = game.players.filter(player => game.counts[player.id]), todo = game.players.filter(player => !game.counts[player.id]);

  // The tally card: how far the count has got, and whether it matches the pot
  let tally = '', note;
  if (todo.length) note = `${done.length} of ${all} players counted · totals check once everyone's in`;
  else if (diff === 0) { tally = 'ok'; note = `${icon('tick', 14)}All ${all} players counted · totals match`; }
  else { tally = 'off'; note = `${icon('warn', 14)}${money(Math.abs(diff))} ${diff < 0 ? 'short' : 'over'} · tap an amount to recount`; }

  const ready = !todo.length && diff === 0;
  const nextLabel = todo.length ? `Count ${todo.length} more to see results` : diff ? 'Totals need to match first' : 'See results';
  const todoSection = todo.length ? `<section aria-labelledby="todo-h"><h2 class="label label-row" id="todo-h">To count</h2><ul class="list inset">${each(todo, uncountedRow)}</ul></section>` : '';
  const doneSection = done.length ? `<section aria-labelledby="done-h"><h2 class="label label-row" id="done-h">Counted</h2><ul class="list inset">${each(done, player => countedRow(game, player))}</ul></section>` : '';
  return `<div class="screen">
    <main>
      <header class="top"><button class="back" data-do="backToGame">${icon('left')}Live game</button></header>
      <hgroup><h1>Cash out</h1><p class="meta">Count everyone's chips by color</p></hgroup>
      <section class="tally ${tally}" aria-label="Counted so far">
        <p><strong>${money(counted)}</strong> of ${money(pot)} in the pot</p>
        <progress max="${pot}" value="${Math.min(counted, pot)}" aria-label="Counted so far"></progress>
        <p class="note" ${tally ? 'role="status"' : ''}>${note}</p>
      </section>
      ${todoSection}
      ${doneSection}
    </main>
    <footer><button class="primary" data-do="showResults" ${ready ? '' : 'aria-disabled="true"'}>${nextLabel}</button></footer>
  </div>`;
}

/**
 * A player whose chips haven't been counted yet.
 * @param {Player} player
 * @returns {string} HTML
 */
function uncountedRow(player) {
  return `<li><button class="row" data-do="openCount" data-id="${player.id}" aria-label="Count ${player.name}'s chips">
      ${avatar(player)}<span class="grow"><strong>${player.name}</strong><small>Not counted yet</small></span><span class="count">Count</span>
    </button></li>`;
}

/**
 * A player whose chips are counted. Tapping recounts, except for someone who left and was already paid:
 * changing their count now would throw off what they got.
 * @param {Game} game
 * @param {Player} player
 * @returns {string} HTML
 */
function countedRow(game, player) {
  const value = money(worth(game, game.counts[player.id])), at = game.countedAt && game.countedAt[player.id];
  const sub = player.left ? `Left at ${timeTag(player.left, player.leftAt)}${game.paid[player.id] ? ' · paid' : ''}`
    : at ? `Counted ${timeTag(sinceText(at), at)}` : 'Counted';
  const inner = `${avatar(player)}<span class="grow"><strong>${player.name}</strong><small>${sub}</small></span><span class="amt">${value}</span>`;
  if (player.left && game.paid[player.id]) return `<li><div class="row">${inner}</div></li>`;
  return `<li><button class="row" data-do="openCount" data-id="${player.id}" aria-label="Recount ${player.name}'s chips, now ${value}">${inner}</button></li>`;
}

/**
 * Results: who's up and down, and the banker's payouts.
 * @returns {string} HTML
 */
function resultsScreen() {
  const game = currentGame(), banker = bankerOf(game), others = game.players.filter(player => player.id !== game.banker);
  const settled = others.filter(player => game.paid[player.id] || !worth(game, game.counts[player.id])).length;   // no chips left: nothing to pay
  return `<div class="screen">
    <main>
      <header class="top"><button class="back" data-do="backToCashOut">${icon('left')}Cash out</button><button class="icon" data-do="openHelp" aria-label="How payouts work">${icon('help', 18)}</button></header>
      <hgroup><h1>Results</h1><p class="meta">${game.name} · ${timeTag(game.date, game.startedAt)} · ${banker.name} is the banker</p></hgroup>
      <p class="banner good">${icon('check', 22, 'var(--teal)')}<span><strong>Everything adds up</strong><small>${money(potTotal(game))} in · ${money(countedTotal(game))} out</small></span></p>
      <section aria-labelledby="pay-h">
        <header class="label-row"><h2 class="label" id="pay-h">${banker.name} pays out</h2><span>${settled} of ${others.length} settled</span></header>
        <ul class="list">${each(others, player => payoutRow(game, player))}
          <li class="row keeps">${avatar(banker)}<span class="grow"><strong class="muted">${banker.name} (you) keeps</strong></span><span class="amt muted">${money(worth(game, game.counts[banker.id]))}</span></li>
        </ul>
      </section>
      <button class="link" data-do="openHelp">How do payouts work?</button>
    </main>
    <footer><button class="primary" data-do="finishGame">Done</button></footer>
  </div>`;
}

/**
 * A player in the payouts: up or down, what they're owed, and Pay (or Paid, which can be undone).
 * @param {Game} game
 * @param {Player} player
 * @returns {string} HTML
 */
function payoutRow(game, player) {
  const value = worth(game, game.counts[player.id]), net = value - paidIn(game, player.id);
  const result = net === 0 ? 'Even' : (net > 0 ? 'Up ' : 'Down ') + money(Math.abs(net));
  const trend = net === 0 ? '' : net > 0 ? 'up' : 'down';   // the color backs up the Up/Down words
  const action = game.paid[player.id] ? `<button class="paid" data-do="askUnpay" data-id="${player.id}" aria-label="Paid: mark ${player.name} as unpaid">Paid</button>`
    : value ? `<button class="pay" data-do="openPay" data-id="${player.id}">Pay</button>`
    : '<span class="nil">Nothing owed</span>';
  return `<li class="row">${avatar(player)}<span class="grow"><strong>${player.name}</strong><small class="${trend}">${result}</small></span><span class="amt">${money(value)}</span><span class="act">${action}</span></li>`;
}

/* ========== sheets ==========
   Sheets slide up over the screen (a modal <dialog>). Each returns its contents, starting with sheetHead(). */

/**
 * A sheet's title, optional subtitle, and Close button. (A <div>, not a <header>: inside a dialog, a header would
 * count as a second page banner for screen readers.)
 * @param {string} title
 * @param {string} [sub]
 * @returns {string} HTML
 */
function sheetHead(title, sub = '') {
  return `<div class="sheet-head"><hgroup><h2 id="sheet-title">${title}</h2>${sub ? `<p>${sub}</p>` : ''}</hgroup><button class="x" data-do="closeSheet" aria-label="Close">${icon('x', 16)}</button></div>`;
}

/**
 * The chips in a mix as a list: ● ×10 ● ×4 …
 * @param {Game} game
 * @param {Mix} mix
 * @returns {string} HTML
 */
function chipTokens(game, mix) {
  const tokens = each(game.chips.filter(chip => mix[chip.id]), chip => `<li class="token">${drawChip(chip, 'dot', true)} ×${mix[chip.id]}</li>`);
  return `<ul class="tokens">${tokens}</ul>`;
}

/**
 * Pick one from a few: a group of radioOption()s, drawn as tiles, rows or a switch (see "pick one" in styles.css).
 * @param {string} legend  What's being picked, for screen readers
 * @param {'tiles'|'picklist'|'seg'} cls  How it's drawn
 * @param {string} options  HTML
 * @returns {string} HTML
 */
function radioGroup(legend, cls, options) {
  return `<fieldset class="choices"><legend class="sr-only">${legend}</legend><div class="${cls}">${options}</div></fieldset>`;
}

/**
 * One radio button with its label. The radio covers the whole label, so the label is what you see and tap.
 * @param {Object} option
 * @param {string} option.cls    The label's class ('tile', 'row', or '' in the switch)
 * @param {string} option.group  The radio group's name; also the start of the radio's id, which keeps its focus across renders
 * @param {string} option.value
 * @param {boolean} option.checked
 * @param {string} option.action  The action picking it runs (data-act), with { value }
 * @param {string} option.label   HTML
 * @returns {string} HTML
 */
function radioOption({ cls, group, value, checked, action, label }) {
  return `<label class="${cls}"><input type="radio" name="${group}" id="${group}-${value}" value="${value}" data-act="${action}" ${checked ? 'checked' : ''}>${label}</label>`;
}

/**
 * A chip with its count between − and + buttons, for counting chips (Count, Remove) and choosing them (Add a rebuy).
 * The count is a field too, for typing a number. A count of 0 shows as an empty field with a "0" placeholder, so
 * typing replaces the 0 instead of adding to it ("05", or "50" if the cursor lands before it).
 * @param {Chip} chip
 * @param {number} count
 * @param {string} action  − and + run it with { chip: chip id, delta: '-1' or '1' }, and typing with { chip, value }
 * @param {boolean} highlight  Outline the row when the count isn't 0
 * @returns {string} HTML
 */
function chipStepper(chip, count, action, highlight) {
  return `<li class="crow ${highlight && count ? 'on' : ''}">
    ${drawChip(chip)}<span class="grow"><strong>${chip.name} chips</strong><small>${money(chip.value)} each</small></span>
    <span class="step">
      <button data-do="${action}" data-chip="${chip.id}" data-delta="-1" aria-label="One less ${chip.name}">${icon('minus', 14)}</button>
      <input class="qty" id="qty-${chip.id}" value="${count || ''}" placeholder="0" inputmode="numeric" maxlength="3" autocomplete="off" data-act="${action}" data-chip="${chip.id}" aria-label="${chip.name} chips">
      <button data-do="${action}" data-chip="${chip.id}" data-delta="1" aria-label="One more ${chip.name}">${icon('plus', 14)}</button>
    </span></li>`;
}

/**
 * Counting someone's chips: a stepper per chip, then their total. Shared by the Count and Remove sheets.
 * @param {Game} game
 * @param {Player} player
 * @param {Mix} chips  Counted so far
 * @returns {string} HTML
 */
function countingBody(game, player, chips) {
  return `<ul class="list">${each(game.chips, chip => chipStepper(chip, chips[chip.id] || 0, 'changeCountChip', false))}</ul>
  <div class="split"><div><p>${player.name}'s total</p><p class="sub">${chipCountText(chips)}</p></div><output class="big">${money(worth(game, chips))}</output></div>`;
}

/**
 * The live check under the chip editor: do one buy-in's chips add up to the buy-in?
 * @param {ChipEditorDraft} draft
 * @returns {string} HTML
 */
function mixCheck(draft) {
  const total = draftMixWorth(draft), buyIn = +draft.buyIn;
  if (!(buyIn > 0)) return '<span class="sum-off">Put in a buy-in amount above $0.</span>';
  return total === buyIn
    ? `<span class="sum-ok">${icon('tick', 14)}A ${moneyShort(buyIn)} buy-in gets ${money(total)} in chips</span>`
    : `<span class="sum-off">Buy-in chips add up to ${money(total)}. They need to make ${money(buyIn)}.</span>`;
}

/**
 * The chip editor: a table with a row per chip (color, name, value, how many per buy-in), then the live check.
 * Shared by the New game screen and the Edit chip values sheet. Each field keeps its own label, since column
 * headings don't name fields.
 * @param {ChipEditorDraft} draft
 * @returns {string} HTML
 */
function chipEditor(draft) {
  const rows = each(draft.chips, (chip, i) => `<tr class="editrow">
      <td><input type="color" id="c-color-${i}" value="${chip.color}" data-bind="draft.chips.${i}.color" aria-label="Chip ${i + 1} color"></td>
      <td><input id="c-name-${i}" value="${chip.name}" data-bind="draft.chips.${i}.name" aria-label="Chip ${i + 1} name"></td>
      <td><input id="c-value-${i}" value="${chip.dollars}" inputmode="decimal" data-bind="draft.chips.${i}.dollars" data-sum aria-label="Chip ${i + 1} value in dollars"></td>
      <td><input id="c-mix-${i}" type="number" min="0" value="${draft.mix[chip.id] || 0}" data-bind="draft.mix.${chip.id}" data-sum aria-label="Chip ${i + 1} count per buy-in"></td>
      <td><button type="button" class="x" data-do="removeChip" data-index="${i}" aria-label="Remove chip ${i + 1}">${icon('x', 14)}</button></td>
    </tr>`);
  return `<div class="chipedit">
      <table class="chiptable">
        <colgroup><col class="c-color"><col><col class="c-value"><col class="c-mix"><col class="c-x"></colgroup>
        <thead><tr class="cols"><th scope="col">Color</th><th scope="col">Name</th><th scope="col">Value ($)</th><th scope="col">Per buy-in</th><th scope="col"><span class="sr-only">Remove</span></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <output class="mixsum" id="mix-sum">${mixCheck(draft)}</output>
      <button type="button" class="link" data-do="addChip">+ Add a chip</button>
    </div>`;
}

/** The sheets, by state.sheet. Each returns the sheet's contents. */
const SHEETS = {
  /** What each chip is worth, and what a buy-in gets you. */
  chipValues() {
    const game = currentGame();
    const values = each(game.chips, chip => `<div class="crow"><dt class="grow">${drawChip(chip)}<strong>${chip.name} chip</strong></dt><dd class="amt">${money(chip.value)}</dd></div>`);
    return sheetHead('Chip values', 'What the chips are worth in this game') +
      `<dl class="list values">${values}</dl>
      <div class="panel"><p class="sub">A ${moneyShort(game.buyIn)} buy-in gets you</p>${chipTokens(game, game.mix)}</div>
      <button class="secondary" data-do="editChipValues">Edit values</button>`;
  },

  /** Change this game's chips (state.draft is a ChipEditorDraft). */
  editChips() {
    return sheetHead('Edit chip values', 'Only changes this game') +
      `<form class="form" id="chipform" data-submit="saveChips">
        ${chipEditor(state.draft)}
        <p class="err" role="alert">${state.error}</p>
        <button class="primary" type="submit">Save</button>
      </form>`;
  },

  /** Who's rebuying, and for which chips: the usual buy-in, or chips they choose. Up to 6 players are tiles; more get a search. */
  rebuy() {
    const game = currentGame(), rebuy = state.rebuy, playing = activePlayers(game);
    const player = rebuy.playerId && findPlayer(game, rebuy.playerId);
    const amount = rebuy.mode === 'standard' ? game.buyIn : worth(game, rebuy.chips);
    const pickPlayer = (cls, p, label) => radioOption({ cls, group: 'rb-player', value: p.id, checked: rebuy.playerId === p.id, action: 'pickRebuyPlayer', label });

    let picker;
    if (playing.length <= 6) {
      picker = radioGroup('Player', 'tiles', each(playing, p => pickPlayer('tile', p, avatar(p) + p.name)));
    } else {
      const search = state.playerSearch.toLowerCase(), found = playing.filter(p => p.name.toLowerCase().includes(search));
      const rows = each(found, p => `<li>${pickPlayer('row', p, `${avatar(p)}<span class="grow"><strong>${p.name}</strong></span>`)}</li>`) || '<li class="muted">No one by that name.</li>';
      picker = `<input type="search" id="rb-search" placeholder="Find a player" aria-label="Find a player" value="${state.playerSearch}" data-bind="playerSearch" data-live>` +
        radioGroup('Player', 'picklist', `<ul class="list">${rows}</ul>`);
    }

    const pickMode = (value, label) => radioOption({ cls: '', group: 'rb-mode', value, checked: rebuy.mode === value, action: 'pickRebuyMix', label });
    const modeSwitch = radioGroup('Chip mix', 'seg', pickMode('standard', 'Standard mix') + pickMode('choose', 'Choose chips'));

    const chips = rebuy.mode === 'standard'
      ? `<div class="panel"><p class="sub">One ${moneyShort(game.buyIn)} buy-in</p>${chipTokens(game, game.mix)}</div>`
      : `<ul class="list">${each(game.chips, chip => chipStepper(chip, rebuy.chips[chip.id] || 0, 'changeRebuyChip', true))}</ul>
         <p class="split total"><span class="muted">${chipCountText(rebuy.chips)}</span><output>Total ${money(worth(game, rebuy.chips))}</output></p>`;

    const button = player && amount > 0
      ? `<button class="primary" data-do="addRebuy">Add ${moneyShort(amount)} rebuy for ${player.name}</button>`
      : `<button class="primary" data-do="addRebuy" aria-disabled="true">${player ? 'Add some chips first' : 'Pick a player first'}</button>`;
    return sheetHead('Add a rebuy', "Who's buying back in?") + picker + modeSwitch + chips + button;
  },

  /** A player's details: what they put in, and what can be done with them (rebuy, make banker, remove, pay, bring back). */
  player() {
    const game = currentGame(), player = findPlayer(game, state.playerId);
    const out = player.left ? worth(game, game.counts[player.id]) : 0;
    const sub = [player.id === game.banker && 'Banker', player.left && `Left at ${timeTag(player.left, player.leftAt)}`].filter(Boolean).join(' · ');
    const ledger = each(game.ledger[player.id], entry =>
      `<div><dt>${entry.type}</dt><dd><span class="dots">${each(game.chips.filter(chip => entry.chips[chip.id]), chip => drawChip(chip, 'dot'))}</span> <span class="amt">${money(entry.amount)}</span></dd></div>`);
    const cashedOut = player.left ? `<div><dt>Cashed out</dt><dd class="amt">${money(out)}</dd></div>` : '';

    let actions;
    if (player.left && game.paid[player.id]) {
      // Once they're paid, bringing them back would undo a payout that already happened.
      actions = `<button class="secondary" data-do="askUnpay" data-id="${player.id}">Mark ${player.name} as unpaid</button>
          <p class="hint">Already paid. To play again, add them as a new player.</p>`;
    } else if (player.left) {
      actions = (out ? `<button class="primary teal" data-do="openPay" data-id="${player.id}">Pay ${player.name} ${money(out)}</button>` : '') +
        `<button class="secondary" data-do="rejoin" data-id="${player.id}">Put ${player.name} back in the game</button>`;
    } else {
      actions = `<button class="primary" data-do="openRebuy" data-id="${player.id}">Add a rebuy for ${player.name}</button>` +
        (player.id === game.banker ? '<p class="hint">The banker holds the money, so they stay in until the end. To leave early, make someone else the banker first.</p>'
          : `<button class="secondary" data-do="makeBanker" data-id="${player.id}">Make ${player.name} the banker</button>
             <button class="secondary" data-do="openRemove" data-id="${player.id}">Remove ${player.name} from the game</button>`);
    }
    return sheetHead(player.name, sub) +
      `<dl class="details">${ledger}<div class="total"><dt>Total in</dt><dd class="amt">${money(paidIn(game, player.id))}</dd></div>${cashedOut}</dl>` +
      actions;
  },

  /** Removing a player mid-game: count their chips, and they're paid what those are worth. */
  remove() {
    const game = currentGame(), { playerId, chips } = state.counting, player = findPlayer(game, playerId), value = worth(game, chips);
    return sheetHead(`Remove ${player.name}`, 'Count their chips. They get paid what the chips are worth.') +
      countingBody(game, player, chips) +
      `<button class="primary" data-do="removePlayer">${value ? `Remove ${player.name} and pay out ${money(value)}` : `Remove ${player.name}, nothing owed`}</button>`;
  },

  /** Adding a player mid-game, with one buy-in (state.draft is { name }). */
  addPlayer() {
    const game = currentGame();
    return sheetHead('Add a player', `They'll start with a ${moneyShort(game.buyIn)} buy-in`) +
      `<form class="form" id="addform" data-submit="addPlayer">
        <label class="field">Name <input id="p-name" data-bind="draft.name" value="${state.draft.name}" required autocomplete="off"></label>
        <p class="err" role="alert">${state.error}</p>
        <button class="primary" type="submit">Add player</button>
      </form>`;
  },

  /** Cash out: count one player's chips. */
  count() {
    const game = currentGame(), { playerId, chips } = state.counting, player = findPlayer(game, playerId);
    return sheetHead(`Count ${player.name}'s chips`) + countingBody(game, player, chips) +
      `<button class="primary" data-do="saveCount">Save ${money(worth(game, chips))} for ${player.name}</button>`;
  },

  /** Paying a player. The banker pays however they like (cash, any payment app); ChipIn just records that it's done. */
  pay() {
    const game = currentGame(), player = findPlayer(game, state.payeeId);
    return sheetHead(`Pay ${player.name}`, 'What their chips are worth') +
      `<p class="big">${money(worth(game, game.counts[player.id]))}</p>
      <button class="primary teal" data-do="markPaid">Mark as paid</button>
      <p class="hint">Pay ${player.name}, then tap Mark as paid.</p>`;
  },

  /** Undoing a payment asks first: it's easy to tap by accident, and the money may really have changed hands. */
  unpay() {
    const game = currentGame(), player = findPlayer(game, state.payeeId);
    return sheetHead(`Mark ${player.name} as unpaid?`, `They'll show as owed ${money(worth(game, game.counts[player.id]))} again`) +
      `<button class="primary" data-do="markUnpaid">Mark as unpaid</button>
      <button class="secondary" data-do="keepPaid">Keep as paid</button>`;
  },

  /** How ChipIn works, and poker words for beginners. */
  help() {
    return sheetHead('How ChipIn works') +
      `<ol class="steps">
        <li><strong>Buy in.</strong> Everyone pays the banker the same amount and gets the same chips.</li>
        <li><strong>Rebuy if you run out.</strong> Log it here so the pot stays right.</li>
        <li><strong>Leaving early?</strong> Tap your name and remove yourself. Count your chips and the banker pays you right away. If the banker has to go, tap another player to make them the banker first.</li>
        <li><strong>Count by color.</strong> At the end, put in how many of each chip you've got. ChipIn does the math.</li>
        <li><strong>Banker pays out.</strong> Everyone gets what their chips are worth. "Up" or "Down" is how you did vs. what you put in. Marked someone paid by mistake? Tap Paid to undo it.</li>
      </ol>
      <h3>New to poker?</h3>
      <dl class="gloss">
        <dt>Buy-in</dt><dd>The money you pay to get chips.</dd>
        <dt>Rebuy</dt><dd>Buying more chips after you run out.</dd>
        <dt>Stack</dt><dd>The chips in front of you.</dd>
        <dt>Banker</dt><dd>Holds the money and pays everyone at the end.</dd>
      </dl>`;
  }
};

/* ========== render ========== */

/** The screens, by state.screen. */
const SCREENS = { home: homeScreen, setup: setupScreen, live: liveScreen, cashout: cashOutScreen, results: resultsScreen };

/** What the last render drew, to tell what changed. */
let shownScreen = null, shownSheet = null;

/**
 * Draws the whole app from state: the current screen, with the toast and the open sheet on top.
 * Keeps what a redraw would otherwise lose: which field has focus (and the cursor), and how far things are scrolled.
 */
function render() {
  // Focus stays on the same field (found by id), unless an action asked for one (state.focusId), whose text then
  // gets selected so typing replaces it.
  const focusRequested = state.focusId;
  const focusId = focusRequested || document.activeElement?.id;
  state.focusId = null;
  // The screen and sheets scroll: keep the spot when the same one is drawn again.
  const screenScroll = state.screen === shownScreen ? app.querySelector('.screen > main')?.scrollTop : 0;
  const sheetScroll = state.sheet && state.sheet === shownSheet ? app.querySelector('.sheet')?.scrollTop : 0;
  const sheetOpened = state.sheet && state.sheet !== shownSheet;

  let html = SCREENS[state.screen]();
  if (state.toast) {
    const undo = state.toast.undo ? '<button data-do="undo">Undo</button>' : '';
    html += `<div class="toast" role="status">${icon('check', 18)}<span>${state.toast.text}</span>${undo}</div>`;
  }
  if (state.sheet) {
    html += `<div class="scrim" data-do="closeSheet"></div>
      <dialog open class="sheet ${sheetOpened ? 'anim' : ''}" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">${SHEETS[state.sheet]()}</dialog>`;
  }
  shownScreen = state.screen;
  shownSheet = state.sheet;
  app.innerHTML = html;

  if (screenScroll) app.querySelector('.screen > main').scrollTop = screenScroll;
  if (sheetScroll) app.querySelector('.sheet').scrollTop = sheetScroll;
  // A sheet is modal: the screen behind it can't be reached (inert), and a sheet that just opened takes focus.
  app.querySelector('.screen').inert = !!state.sheet;
  const field = focusId && document.getElementById(focusId);
  if (field && !field.closest('[inert]')) {
    field.focus();
    // Select the text, or put the cursor at its end. (Buttons, radios and number fields can't, and throw.)
    try { focusRequested ? field.select() : field.setSelectionRange(field.value.length, field.value.length); } catch (e) {}
  } else if (sheetOpened) {
    app.querySelector('.sheet').focus();
  }
}

/* ========== actions ==========
   Everything the app can do. Each action gets the data-* values of what was tapped (or { value } for a field), and
   the open game. It changes state and the games; act() then saves and draws. Grouped by where they're used. */

const ACTIONS = {
  /* ----- home and New game ----- */

  goHome() {
    state.screen = 'home';
    state.sheet = null;
  },

  /** @param {{index: string}} data  The game's index in state.games */
  openGame({ index }) {
    state.gameIndex = +index;
    state.screen = screenFor(currentGame());
  },

  newGame() {
    state.draft = {
      name: `Game ${state.games.length + 1}`, buyIn: DEFAULT_BUY_IN, custom: false, customText: '',
      names: [], banker: '', chips: toChipDrafts(DEFAULT_CHIPS), mix: { ...BUY_IN_MIXES[DEFAULT_BUY_IN] }
    };
    state.screen = 'setup';
  },

  /** The buy-in menu. "Other" shows a field for typing an amount. @param {{value: string}} data  Cents, or 'other' */
  pickBuyIn({ value }) {
    const draft = state.draft;
    if (value === 'other') {
      // Start from the amount that was picked, selected so typing replaces it.
      draft.custom = true;
      draft.customText = String(draft.buyIn / 100);
      state.focusId = 'g-custom';
      return;
    }
    draft.custom = false;
    setBuyIn(draft, +value);
  },

  /** Typing the "Other" amount. @param {{value: string}} data  Dollars, as typed */
  typeBuyIn({ value }) {
    state.draft.customText = value.replace(/[^\d.]/g, '');   // dollars only, like 12.50
    setBuyIn(state.draft, toCents(state.draft.customText));
  },

  /** The player name field's Add button (and Enter). */
  addName() {
    // Add stays enabled: an empty name gets an error under the field, and focus goes back to it.
    // The field is empty after every render, so a good add leaves it ready (and focused) for the next name.
    const draft = state.draft, name = cleanText(document.getElementById('g-player').value);
    state.focusId = 'g-player';
    if (!name) { state.nameError = 'Enter a name'; return; }
    if (draft.names.includes(name)) { state.error = `${name}'s already in.`; return; }
    draft.names.push(name);
    if (!draft.banker) draft.banker = name;   // the first player is the banker until someone else is picked
  },

  /** @param {{index: string}} data  The name's index in the list */
  removeName({ index }) {
    const draft = state.draft;
    const [name] = draft.names.splice(+index, 1);
    if (draft.banker === name) draft.banker = draft.names[0] || '';
  },

  startGame() {
    const draft = state.draft;
    if (draft.names.length < 2) { state.error = 'You need at least 2 players.'; return; }
    if (!(+draft.buyIn > 0)) { state.error = 'Put in a buy-in amount above $0.'; return; }
    const { chips, mix, error } = readChipDrafts(draft);
    if (error) { state.error = error; return; }
    state.games.push(makeGame({ name: cleanText(draft.name) || 'New game', buyIn: +draft.buyIn, names: draft.names, bankerName: draft.banker, chips, mix, now: new Date() }));
    state.gameIndex = state.games.length - 1;
    state.screen = 'live';
  },

  /* ----- chips (live game sheets; addChip and removeChip also work on the New game screen) ----- */

  showChipValues() {
    state.sheet = 'chipValues';
  },

  editChipValues(data, game) {
    state.draft = { chips: toChipDrafts(game.chips), mix: { ...game.mix }, buyIn: game.buyIn };
    state.sheet = 'editChips';
  },

  addChip() {
    state.draft.chips.push({ id: newId(), name: 'Blue', color: '#4C9BE8', dollars: '0.50' });
  },

  /** @param {{index: string}} data  The chip's row */
  removeChip({ index }) {
    if (state.draft.chips.length > 1) state.draft.chips.splice(+index, 1);   // a game needs at least one chip
  },

  saveChips(data, game) {
    const { chips, mix, error } = readChipDrafts(state.draft);
    if (error) { state.error = error; return; }
    game.chips = chips;
    game.mix = mix;
    state.sheet = 'chipValues';
  },

  /* ----- rebuys ----- */

  /** Opens Add a rebuy: from the pot card (no one picked yet) or a player's details (them). @param {{id?: string}} data */
  openRebuy({ id = null }) {
    state.rebuy = { playerId: id, mode: 'standard', chips: {} };
    state.playerSearch = '';
    state.sheet = 'rebuy';
  },

  /** @param {{value: string}} data  The player's id */
  pickRebuyPlayer({ value }) {
    state.rebuy.playerId = value;
  },

  /** @param {{value: 'standard'|'choose'}} data */
  pickRebuyMix({ value }) {
    state.rebuy.mode = value;
  },

  /** − or + on a chip, or typing its count. @param {{chip: string, delta?: string, value?: string}} data */
  changeRebuyChip(data) {
    changeChipCount(state.rebuy.chips, data);
  },

  addRebuy(data, game) {
    const { playerId, mode, chips: chosen } = state.rebuy;
    const chips = mode === 'standard' ? { ...game.mix } : { ...chosen };
    const entry = { type: 'Rebuy', amount: worth(game, chips), chips };
    game.ledger[playerId].push(entry);
    state.justRebought = playerId;
    state.sheet = null;
    toast(`${findPlayer(game, playerId).name} rebought ${moneyShort(entry.amount)}`, () => {
      game.ledger[playerId] = game.ledger[playerId].filter(e => e !== entry);
      state.justRebought = null;
    });
  },

  /* ----- players: details, joining, leaving ----- */

  /** @param {{id: string}} data */
  openPlayer({ id }) {
    state.playerId = id;
    state.sheet = 'player';
  },

  openAddPlayer() {
    state.draft = { name: '' };
    state.sheet = 'addPlayer';
  },

  /** Adds a player mid-game, with one buy-in. */
  addPlayer(data, game) {
    const name = cleanText(state.draft.name);
    if (!name) { state.error = 'Add a name first.'; return; }
    const player = makePlayer(name, game.players.length);
    game.players.push(player);
    game.ledger[player.id] = [buyInEntry(game)];
    if (game.counts) game.counts[player.id] = null;   // someone already left, so counts exist: this player isn't counted yet
    state.sheet = null;
    toast(`${name} is in for ${moneyShort(game.buyIn)}`, () => {
      game.players = game.players.filter(p => p !== player);
      delete game.ledger[player.id];
    });
  },

  /** Opens the Remove sheet to count a leaving player's chips. @param {{id: string}} data */
  openRemove({ id }, game) {
    if (id === game.banker) return;   // the banker holds the money, so they can't leave
    state.counting = { playerId: id, chips: {} };
    state.sheet = 'remove';
  },

  /** A player leaves mid-game with the chips just counted, and gets paid for them. */
  removePlayer(data, game) {
    const { playerId, chips } = state.counting;
    const player = findPlayer(game, playerId), value = worth(game, chips), now = new Date();
    game.counts = game.counts || {};
    game.counts[playerId] = chips;
    player.left = clockTime(now);
    player.leftAt = now.getTime();
    if (state.justRebought === playerId) state.justRebought = null;
    toast(`${player.name} left with ${money(value)}`, () => undoLeaving(game, player));
    if (value) openPaySheet(player);   // they're leaving, so pay them now
    else state.sheet = null;
  },

  /**
   * Hands the bank to another player still in the game, say because the banker has to leave. The old banker gives
   * them the money they're holding, which the message says. Undo gives it back.
   * @param {{id: string}} data
   */
  makeBanker({ id }, game) {
    const player = findPlayer(game, id), before = bankerOf(game), held = bankerHolds(game);
    if (player.left || player === before) return;
    game.banker = player.id;
    state.sheet = null;
    const handOver = held > 0 ? `. ${before.name} hands over ${money(held)}` : '';
    toast(`${player.name} is the banker now${handOver}`, () => { game.banker = before.id; });
  },

  /** Puts a player who left (and hasn't been paid) back in the game. @param {{id: string}} data */
  rejoin({ id }, game) {
    const player = findPlayer(game, id);
    undoLeaving(game, player);
    state.sheet = null;
    toast(`${player.name} is back in the game`);
  },

  /* ----- cash out ----- */

  startCashOut(data, game) {
    if (!game.counts) {
      game.counts = {};
      game.players.forEach(player => { game.counts[player.id] = null; });
    }
    game.status = 'cashout';
    state.screen = 'cashout';
    state.toast = null;
  },

  backToGame(data, game) {
    game.status = 'live';
    state.screen = 'live';
  },

  /** From the results back to the counts. The game stays in results, so it reopens there. */
  backToCashOut() {
    state.screen = 'cashout';
  },

  /** Opens the Count sheet, starting from their last count if there is one. @param {{id: string}} data */
  openCount({ id }, game) {
    state.counting = { playerId: id, chips: { ...(game.counts[id] || {}) } };
    state.sheet = 'count';
  },

  /** − or + on a chip, or typing its count. @param {{chip: string, delta?: string, value?: string}} data */
  changeCountChip(data) {
    changeChipCount(state.counting.chips, data);
  },

  saveCount(data, game) {
    const { playerId, chips } = state.counting;
    game.counts[playerId] = chips;
    game.countedAt = game.countedAt || {};
    game.countedAt[playerId] = Date.now();
    state.sheet = null;
  },

  showResults(data, game) {
    game.status = 'results';
    state.screen = 'results';
  },

  /* ----- paying out (from the results, or the details of someone who left mid-game) ----- */

  /** @param {{id: string}} data */
  openPay({ id }, game) {
    openPaySheet(findPlayer(game, id));
  },

  markPaid(data, game) {
    const player = findPlayer(game, state.payeeId), id = player.id;
    game.paid[id] = true;
    state.sheet = null;
    toast(`You paid ${player.name} ${money(worth(game, game.counts[id]))}`, () => { delete game.paid[id]; });
  },

  /** Paid, tapped: asks before marking them unpaid. @param {{id: string}} data */
  askUnpay({ id }) {
    state.payeeId = id;
    state.sheetBeforeUnpay = state.sheet;
    state.sheet = 'unpay';
  },

  keepPaid() {
    state.sheet = state.sheetBeforeUnpay;
  },

  markUnpaid(data, game) {
    const player = findPlayer(game, state.payeeId);
    delete game.paid[player.id];
    state.sheet = state.sheetBeforeUnpay;
    toast(`${player.name} is marked as unpaid`, () => { game.paid[player.id] = true; });
  },

  finishGame(data, game) {
    game.status = 'done';
    state.screen = 'home';
    toast(`${game.name} is done`);
  },

  /* ----- anywhere ----- */

  openHelp() {
    state.sheet = 'help';
  },

  closeSheet() {
    state.sheet = null;
  },

  /** The toast's Undo. */
  undo() {
    const undo = state.toast && state.toast.undo;
    state.toast = null;
    clearTimeout(toastTimer);
    if (undo) undo();
  }
};

/**
 * Runs an action, then saves and draws. Every change to the app goes through here.
 * Errors from the last try are cleared first, so they only show until the next thing someone does.
 * @param {keyof typeof ACTIONS} name
 * @param {Object<string, string>} [data]  The tapped element's data-* values, or { value } from a field
 */
function act(name, data = {}) {
  state.error = '';
  state.nameError = '';
  ACTIONS[name](data, currentGame());
  save();
  render();
}

/* ========== events: from the page to act() ========== */

/**
 * Sets a value deep inside an object, by a dotted path: setPath(state, 'draft.chips.0.name', 'Blue').
 * @param {Object} object
 * @param {string} path
 * @param {*} value
 */
function setPath(object, path, value) {
  const keys = path.split('.'), last = keys.pop();
  keys.reduce((inner, key) => inner[key], object)[last] = value;
}

// Taps: anything with data-do. Buttons marked aria-disabled look and act disabled, but stay focusable so they can be read.
app.addEventListener('click', event => {
  const target = event.target.closest('[data-do]');
  if (!target) return;
  event.preventDefault();
  if (target.getAttribute('aria-disabled') === 'true') return;
  act(target.dataset.do, target.dataset);
});

// Forms: data-submit names the action.
app.addEventListener('submit', event => {
  event.preventDefault();
  act(event.target.dataset.submit);
});

// Typing and picking: data-act runs an action with the value (and the field's data-*); data-bind copies the value into state.
app.addEventListener('input', event => {
  const field = event.target;
  if (field.id === 'g-player' && state.nameError) {   // typing clears "Enter a name" right away, without a redraw
    state.nameError = '';
    document.getElementById('g-player-err').textContent = '';
    field.removeAttribute('aria-invalid');
  }
  if (field.dataset.act) return act(field.dataset.act, { ...field.dataset, value: field.value });
  if (!field.dataset.bind) return;
  setPath(state, field.dataset.bind, field.value);
  if ('live' in field.dataset) render();
  else if ('sum' in field.dataset) document.getElementById('mix-sum').innerHTML = mixCheck(state.draft);   // no redraw, so typing isn't interrupted
});

// Tapping a chip count selects it, so typing replaces the number instead of adding digits wherever the tap landed.
// On the tap, not on focus: render() focuses the field again after every keystroke, and that mustn't select.
// A tap on a field that already has focus just moves the cursor, as usual.
let tappedFocusedField = false;
app.addEventListener('pointerdown', event => { tappedFocusedField = event.target === document.activeElement; });
app.addEventListener('click', event => {
  const field = event.target;
  if (field.classList.contains('qty') && !tappedFocusedField) field.setSelectionRange(0, field.value.length);
});

// Keys. On the whole page, not just #app: after a tap redraws the screen, focus falls back to <body>, and Escape still has to work.
document.addEventListener('keydown', event => {
  const field = event.target;
  if (event.key === 'Enter' && field.id === 'g-player') {   // Enter in the player name field adds the player
    event.preventDefault();
    act('addName');
  }
  // Enter in a chip field or the buy-in amount shouldn't start the game
  if (event.key === 'Enter' && (field.closest('#setup .editrow') || field.id === 'g-custom')) event.preventDefault();
  if (event.key === 'Escape' && state.sheet) act('closeSheet');
});

// An empty touch listener turns on :active press styles in iOS Safari.
document.addEventListener('touchstart', () => {}, { passive: true });

/* ========== start ========== */

load();
render();

/* ========== offline ==========
   The service worker (sw.js) keeps a copy of the app on the device, so it opens with no internet.
   Browsers only allow it on https (or localhost), not when index.html is opened straight from disk. */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// Once it's on the home screen, ask the browser to keep saved games even when the phone is low on space.
// (Only then: in a plain browser tab, Firefox would pop up a permission prompt for this.)
const installed = navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
if (installed && navigator.storage && navigator.storage.persist) {
  navigator.storage.persisted().then(yes => yes || navigator.storage.persist()).catch(() => {});
}
