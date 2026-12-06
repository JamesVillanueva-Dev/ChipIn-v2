/* ---------- helpers ---------- */
const ICONS = {
  left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>', arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>', minus: '<path d="M5 12h14"/>', x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>', tick: '<path d="M20 6 9 17l-5-5"/>',
  warn: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  user: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
  chip: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  pencil: '<path d="M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8l-1.3 4.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5z"/>',
  ext: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'
};
const icon = (name, size = 18, color = 'currentColor') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

const money = cents => '$' + (cents / 100).toFixed(2);
const short = cents => cents % 100 ? money(cents) : '$' + cents / 100;
const clean = text => String(text).replace(/[<>&"]/g, '').trim();
const handle = text => clean(text).replace(/^@+/, '').replace(/\s+/g, '');   // Venmo username, stored without the @
const clone = obj => JSON.parse(JSON.stringify(obj));
const newId = () => Math.random().toString(36).slice(2, 8);
const isLight = hex => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150; };
const chip = (c, cls = '') => `<span class="chip ${cls}" style="--c:${c.color};--ring:${isLight(c.color) ? '#3A3A3A' : '#FFFFFF'}"></span>`;
const avatar = p => `<span class="av" style="--c:${p.color}" aria-hidden="true">${p.init}</span>`;
const initials = name => { const w = name.split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] : name.slice(0, 2)).toUpperCase(); };

/* ---------- game data ---------- */
const PLAYER_COLORS = ['#E8A33D', '#4C9BE8', '#B07CE8', '#E86FA3', '#5CC489', '#E8D24C', '#4CD3D3', '#F08A5D'];
const DEFAULT_CHIPS = [
  { id: 'w', name: 'White', color: '#FFFFFF', value: 10 },
  { id: 'r', name: 'Red', color: '#DC2F3C', value: 25 },
  { id: 'g', name: 'Green', color: '#3A9D5D', value: 100 },
  { id: 'b', name: 'Black', color: '#121212', value: 500 }
];
const MIXES = { 500: { w: 10, r: 4, g: 3 }, 1000: { w: 10, r: 4, g: 3, b: 1 }, 2000: { w: 10, r: 4, g: 3, b: 3 } };

const worth = (g, counts) => g.chips.reduce((sum, c) => sum + (counts[c.id] || 0) * c.value, 0);
const chipTotal = counts => Object.values(counts).reduce((a, b) => a + b, 0);
const chipCount = counts => { const n = chipTotal(counts); return n === 1 ? '1 chip' : `${n} chips`; };
const paidIn = (g, id) => g.ledger[id].reduce((sum, e) => sum + e.amount, 0);
const pot = g => g.players.reduce((sum, p) => sum + paidIn(g, p.id), 0);
const counted = g => g.players.reduce((sum, p) => sum + (g.counts[p.id] ? worth(g, g.counts[p.id]) : 0), 0);
const allCounted = g => g.players.every(p => g.counts[p.id]);
const player = (g, id) => g.players.find(p => p.id === id);
const playing = g => g.players.filter(p => !p.left);   // still at the table (not removed mid-game)
const banker = g => player(g, g.banker);
const screenFor = g => ({ live: 'live', cashout: 'cashout', results: 'results', done: 'results' })[g.status];
const clock = (d = new Date()) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
const since = ms => Date.now() - ms < 60000 ? 'just now' : 'at ' + clock(new Date(ms));

function makePlayer(name, index, venmo = '') {
  return { id: newId(), name, init: initials(name), venmo, color: PLAYER_COLORS[index % PLAYER_COLORS.length] };
}
function makeGame({ name, buyIn, names, bankerName, started, date, chips, mix }) {
  const players = names.map((n, i) => makePlayer(n, i));
  const g = {
    id: newId(), name, date, started, buyIn, status: 'live',
    chips: clone(chips), mix: { ...mix },
    players, banker: players.find(p => p.name === bankerName).id,
    ledger: {}, counts: null, paid: {}
  };
  players.forEach(p => g.ledger[p.id] = [{ type: 'Buy-in', amount: buyIn, chips: { ...g.mix } }]);
  return g;
}

/* Chip drafts: what the chip editor works on. Values are typed in dollars, counts may be strings from inputs. */
const chipDraft = chips => chips.map(c => ({ ...c, dollars: (c.value / 100).toFixed(2) }));
const cents = dollars => Math.round(parseFloat(dollars) * 100) || 0;
const chipValue = c => cents(c.dollars);
const mixWorth = d => d.chips.reduce((sum, c) => sum + (parseInt(d.mix[c.id]) || 0) * chipValue(c), 0);
const sameMix = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => (parseInt(a[k]) || 0) === (parseInt(b[k]) || 0));
/* The usual chips for a buy-in. Preset amounts have their own mix. Any other amount gets the biggest preset
   mix that fits, then the rest in the biggest chips that fit (so $15 is the $10 mix plus one more black). */
function usualMix(d, amount) {
  if (MIXES[amount]) return { ...MIXES[amount] };
  const base = Object.keys(MIXES).map(Number).filter(v => v < amount && mixWorth({ chips: d.chips, mix: MIXES[v] }) <= amount).pop();
  const mix = base ? { ...MIXES[base] } : {};
  let rest = amount - mixWorth({ chips: d.chips, mix });
  d.chips.map(c => [c.id, chipValue(c)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).forEach(([id, v]) => {
    const n = Math.floor(rest / v);
    if (n > 0) { mix[id] = (mix[id] || 0) + n; rest -= n * v; }
  });
  return mix;
}
// Changing the buy-in: if the chip counts are still the usual mix, switch to the usual mix for the new amount. Custom counts stay.
function setBuyIn(d, amount) {
  if (sameMix(d.mix, usualMix(d, +d.buyIn))) d.mix = usualMix(d, amount);
  d.buyIn = amount;
}
function readChips(d) {
  const chips = d.chips.map(c => ({ id: c.id, name: clean(c.name) || 'Chip', color: c.color, value: chipValue(c) }));
  if (chips.some(c => !(c.value > 0))) return { err: 'Every chip needs a value over $0.' };
  const mix = {};
  chips.forEach(c => { const n = parseInt(d.mix[c.id]) || 0; if (n > 0) mix[c.id] = n; });
  const total = mixWorth(d);
  if (total !== +d.buyIn) return { err: `Buy-in chips add up to ${money(total)}. They need to make ${money(+d.buyIn)}.` };
  return { chips, mix };
}

/* ---------- state ----------
   Games are saved on this device, so a reload (or the phone closing the app) doesn't lose them.
   The game that was open comes back open. */
const STORE = 'chipin';
const app = document.getElementById('app');
let S, toastTimer, lastSheet = null, lastScreen = null;
function load() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE)); } catch (e) {}
  const games = saved && Array.isArray(saved.games) ? saved.games : [];
  const open = saved && games[saved.open] ? saved.open : null;
  S = {
    games, gi: open ?? 0, screen: open === null ? 'home' : screenFor(games[open]),
    sheet: null, draft: null, q: '', err: '', toast: null, rebuy: null, count: null, payId: null, playerId: null, lastRebuy: null, focus: null, nameErr: ''
  };
}
function save() {
  const open = ['live', 'cashout', 'results', 'venmo'].includes(S.screen) ? S.gi : null;
  try { localStorage.setItem(STORE, JSON.stringify({ games: S.games, open })); } catch (e) {}
}
const G = () => S.games[S.gi];

function toast(text, undo) {
  clearTimeout(toastTimer);
  S.toast = { text, undo };
  toastTimer = setTimeout(() => { S.toast = null; render(); }, 6000);
}
function openPay(p) {
  S.payId = p.id; S.draft = { venmo: p.venmo ? '@' + p.venmo : '' }; S.sheet = 'pay';
}
/* Removing a player mid-game = they cash out early. Their chips get counted and the banker pays them,
   but they stay in the game's books: their buy-ins are still in the pot and their count still counts,
   so the totals match at the end. Bringing them back clears that count. */
function rejoin(g, p) { delete p.left; g.counts[p.id] = null; }

/* ---------- screens ---------- */
function homeScreen() {
  const label = { live: 'Playing now', cashout: 'Cashing out', results: 'Paying out', done: 'Finished' };
  const rows = S.games.map((g, i) => `
    <li><button class="row" data-do="open" data-i="${i}">
      <span class="grow"><strong>${g.name}</strong><small>${label[g.status]} · ${g.players.length} players · ${money(pot(g))} pot</small></span>
      ${icon('right', 16, 'rgba(255,255,255,.5)')}
    </button></li>`).reverse().join('');   // newest first
  const list = S.games.length ? `<ul class="list">${rows}</ul>` : '<p class="empty-state">No games yet. Start one when the chips come out.</p>';
  return `<div class="screen">
    <main>
      <header class="top"><span></span><button class="icon" data-do="help" aria-label="How ChipIn works">${icon('help', 18)}</button></header>
      <div><h1>ChipIn</h1><p class="meta">Keeps track of the money at poker night</p></div>
      <section aria-labelledby="games-h"><h2 class="label label-row" id="games-h">Your games</h2>${list}</section>
    </main>
    <footer><button class="primary" data-do="newgame">New game</button></footer>
  </div>`;
}

function setupScreen() {
  const d = S.draft;
  const names = d.names.map((n, i) => `<li class="row"><span class="grow"><strong>${n}</strong></span><button type="button" class="x" data-do="dropname" data-i="${i}" aria-label="Remove ${n}">${icon('x', 14)}</button></li>`).join('');
  return `<div class="screen">
    <main>
      <header class="top"><button class="back" data-do="home">${icon('left')}Games</button></header>
      <h1>New game</h1>
      <form id="setup" class="form" data-submit="startgame">
        <label class="field">Game name <input id="g-name" data-bind="draft.name" value="${d.name}" required></label>
        <label class="field">Buy-in
          <select id="g-buyin" data-act="buyin">${Object.keys(MIXES).map(Number).map(v => `<option value="${v}" ${!d.custom && +d.buyIn === v ? 'selected' : ''}>${short(v)}</option>`).join('')}<option value="other" ${d.custom ? 'selected' : ''}>Other</option></select>
        </label>
        ${d.custom ? `<label class="field attached">Buy-in amount ($)
          <input id="g-custom" inputmode="decimal" value="${d.customText}" data-act="custombuyin" placeholder="25.00" autocomplete="off">
        </label>` : ''}
        <fieldset class="field"><legend>Chips</legend>${chipEditor(d)}</fieldset>
        <fieldset class="field"><legend>Players</legend>
          <ul class="list" style="margin:0 0 8px">${names}</ul>
          <div class="addrow"><input id="g-player" placeholder="Name" aria-label="New player name" aria-describedby="g-player-err"${S.nameErr ? ' aria-invalid="true"' : ''}><button type="button" class="add" data-do="addname" aria-label="Add player">${icon('plus', 16)}Add</button></div>
          <p class="err" id="g-player-err" role="alert">${S.nameErr}</p>
        </fieldset>
        <label class="field">Banker (holds the money)
          <select id="g-banker" data-bind="draft.banker">${d.names.map(n => `<option ${d.banker === n ? 'selected' : ''}>${n}</option>`).join('') || '<option value="">Add players first</option>'}</select>
        </label>
        <p class="err" role="alert">${S.err}</p>
      </form>
    </main>
    <footer><button class="primary" type="submit" form="setup">Start game</button></footer>
  </div>`;
}

function liveScreen() {
  const g = G(), active = playing(g), gone = g.players.filter(p => p.left);
  const rows = active.map(p => {
    const tags = g.ledger[p.id].map(e => `<span class="tag">${e.type} ${short(e.amount)} ${g.chips.filter(c => e.chips[c.id]).map(c => chip(c, 'dot')).join('')}</span>`).join('');
    return `<li><button class="row ${S.lastRebuy === p.id ? 'hl' : ''}" data-do="player" data-id="${p.id}">
      ${avatar(p)}
      <span class="grow"><strong>${p.name}${p.id === g.banker ? ' <small>· Banker</small>' : ''}</strong><span class="tags">${tags}</span></span>
      <span class="amt">${money(paidIn(g, p.id))}</span>${icon('right', 16, 'rgba(255,255,255,.5)')}
    </button></li>`;
  }).join('');
  const goneRows = gone.map(p => {
    const out = worth(g, g.counts[p.id]);
    const status = !out ? 'no chips left' : g.paid[p.id] ? `paid ${money(out)}` : `owed ${money(out)}`;
    return `<li><button class="row gone" data-do="player" data-id="${p.id}">
      ${avatar(p)}
      <span class="grow"><strong>${p.name}</strong><small>Left at ${p.left} · ${status}</small></span>
      <span class="amt">${money(paidIn(g, p.id))}</span>${icon('right', 16, 'rgba(255,255,255,.5)')}
    </button></li>`;
  }).join('');
  const goneList = gone.length ? `<section aria-labelledby="gone-h">
        <div class="label-row"><h2 class="label" id="gone-h">Left the game</h2><span>${gone.length}</span></div>
        <ul class="list">${goneRows}</ul>
      </section>` : '';
  return `<div class="screen">
    <main>
      <header class="top">
        <button class="back" data-do="home">${icon('left')}Games</button>
        <nav aria-label="Game tools">
          <button class="icon" data-do="help" aria-label="How ChipIn works">${icon('help', 18)}</button>
          <button class="icon" data-do="addplayer" aria-label="Add a player">${icon('user', 17)}</button>
        </nav>
      </header>
      <div><h1>${g.name}</h1><p class="meta">${banker(g).name} is the banker · ${short(g.buyIn)} buy-in · started ${g.started}</p></div>
      <section class="card" aria-label="Pot">
        <p class="muted" style="font-size:14px">In the pot</p>
        <p class="potnum">${money(pot(g))}</p>
        <div class="two">
          <button class="outline sm" data-do="rebuy">Add a rebuy</button>
          <button class="secondary sm" data-do="values">Chip values</button>
        </div>
      </section>
      <section aria-labelledby="players-h">
        <div class="label-row"><h2 class="label" id="players-h">Players</h2><span>${active.length}</span></div>
        <ul class="list">${rows}</ul>
      </section>
      ${goneList}
    </main>
    <footer><button class="primary" data-do="cashout">Cash out ${icon('arrow')}</button></footer>
  </div>`;
}

function cashScreen() {
  const g = G(), c = counted(g), p = pot(g), diff = c - p, all = g.players.length;
  const done = g.players.filter(pl => g.counts[pl.id]), todo = g.players.filter(pl => !g.counts[pl.id]);
  let state = '', note;
  if (todo.length) note = `${done.length} of ${all} players counted · totals check once everyone's in`;
  else if (diff === 0) { state = 'ok'; note = `${icon('tick', 14)}All ${all} players counted · totals match`; }
  else { state = 'off'; note = `${icon('warn', 14)}${money(Math.abs(diff))} ${diff < 0 ? 'short' : 'over'} · tap an amount to recount`; }
  const todoRows = todo.map(pl => `<li><button class="row" data-do="count" data-id="${pl.id}" aria-label="Count ${pl.name}'s chips">
      ${avatar(pl)}<span class="grow"><strong>${pl.name}</strong><small>Not counted yet</small></span><span class="count">Count</span>
    </button></li>`).join('');
  const doneRows = done.map(pl => {
    const value = money(worth(g, g.counts[pl.id])), at = g.countedAt && g.countedAt[pl.id];
    const sub = pl.left ? `Left at ${pl.left}${g.paid[pl.id] ? ' · paid' : ''}` : at ? `Counted ${since(at)}` : 'Counted';
    const inner = `${avatar(pl)}<span class="grow"><strong>${pl.name}</strong><small>${sub}</small></span><span class="amt">${value}</span>`;
    // Someone who left and was already paid keeps their count; changing it now would throw off what they got.
    return pl.left && g.paid[pl.id] ? `<li><div class="row">${inner}</div></li>`
      : `<li><button class="row" data-do="count" data-id="${pl.id}" aria-label="Recount ${pl.name}'s chips, now ${value}">${inner}</button></li>`;
  }).join('');
  const ready = !todo.length && diff === 0;
  const label = todo.length ? `Count ${todo.length} more to see results` : diff ? 'Totals need to match first' : 'See results';
  return `<div class="screen">
    <main>
      <header class="top"><button class="back" data-do="tolive">${icon('left')}Live game</button></header>
      <div><h1>Cash out</h1><p class="meta">Count everyone's chips by color</p></div>
      <section class="tally ${state}" aria-label="Counted so far">
        <p><strong>${money(c)}</strong> of ${money(p)} in the pot</p>
        <progress max="${p}" value="${Math.min(c, p)}" aria-label="Counted so far"></progress>
        <p class="note" ${state ? 'role="status"' : ''}>${note}</p>
      </section>
      ${todo.length ? `<section aria-labelledby="todo-h"><h2 class="label label-row" id="todo-h">To count</h2><ul class="list inset">${todoRows}</ul></section>` : ''}
      ${done.length ? `<section aria-labelledby="done-h"><h2 class="label label-row" id="done-h">Counted</h2><ul class="list inset">${doneRows}</ul></section>` : ''}
    </main>
    <footer><button class="primary" data-do="results" ${ready ? '' : 'aria-disabled="true"'}>${label}</button></footer>
  </div>`;
}

function resultsScreen() {
  const g = G(), b = banker(g), others = g.players.filter(p => p.id !== g.banker);
  const owed = p => worth(g, g.counts[p.id]);
  const n = others.filter(p => g.paid[p.id] || !owed(p)).length;   // no chips left means nothing to pay
  const rows = others.map(p => {
    const value = owed(p), net = value - paidIn(g, p.id);
    const how = net === 0 ? 'Even' : (net > 0 ? 'Up ' : 'Down ') + money(Math.abs(net));
    const trend = net === 0 ? '' : net > 0 ? 'up' : 'down';   // color backs up the Up/Down label
    const action = g.paid[p.id] ? '<span class="paid">Paid</span>'
      : value ? `<button class="pay" data-do="pay" data-id="${p.id}">Pay</button>`
      : '<span class="nil">Nothing owed</span>';
    return `<li class="row">${avatar(p)}<span class="grow"><strong>${p.name}</strong><small class="${trend}">${how}</small></span><span class="amt">${money(value)}</span><span class="act">${action}</span></li>`;
  }).join('');
  return `<div class="screen">
    <main>
      <header class="top"><button class="back" data-do="tocash">${icon('left')}Cash out</button><button class="icon" data-do="help" aria-label="How payouts work">${icon('help', 18)}</button></header>
      <div><h1>Results</h1><p class="meta">${g.name} · ${g.date} · ${b.name} is the banker</p></div>
      <div class="banner good">${icon('check', 22, 'var(--teal)')}<span><strong>Everything adds up</strong><small>${money(pot(g))} in · ${money(counted(g))} out</small></span></div>
      <section aria-labelledby="pay-h">
        <div class="label-row"><h2 class="label" id="pay-h">${b.name} pays out</h2><span>${n} of ${others.length} settled</span></div>
        <ul class="list">${rows}
          <li class="row">${avatar(b)}<span class="grow"><strong class="muted">${b.name} (you) keeps</strong></span><span class="amt muted">${money(worth(g, g.counts[b.id]))}</span><span class="act"></span></li>
        </ul>
      </section>
      <button class="link" data-do="help">How do payouts work?</button>
    </main>
    <footer><button class="primary" data-do="done">Done</button></footer>
  </div>`;
}

// Stand-in for the Venmo app. It keeps its own look on purpose, since it stands in for another app.
function venmoScreen() {
  const g = G(), p = player(g, S.payId), value = worth(g, g.counts[p.id]);
  return `<div class="venmo">
    <header>Venmo<p>Demo: no real money moves.</p></header>
    <main>
      <section><p style="font-size:13px;color:#666">Pay ${p.venmo ? '@' + p.venmo : p.name}</p><p class="big">${money(value)}</p><p style="font-size:14px;color:#444">ChipIn · ${g.name}</p></section>
      <button class="vbtn" data-do="vpay">Pay ${money(value)}</button>
      <button class="vbtn ghost" data-do="vcancel">Cancel</button>
    </main>
  </div>`;
}

/* ---------- sheets ---------- */
const sheetHead = (title, sub = '') => `<header class="sheet-head"><div><h2 id="sheet-title">${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div><button class="x" data-do="close" aria-label="Close">${icon('x', 16)}</button></header>`;
const tokens = (g, mix) => `<span class="tokens">${g.chips.filter(c => mix[c.id]).map(c => `<span class="token">${chip(c, 'dot')} ×${mix[c.id]}</span>`).join('')}</span>`;
const stepRow = (c, n, action, highlight) => `<li class="crow ${highlight && n ? 'on' : ''}">
    ${chip(c)}<span class="grow"><strong>${c.name} chips</strong><small>${money(c.value)} each</small></span>
    <span class="step">
      <button data-do="${action}-" data-k="${c.id}" aria-label="One less ${c.name}">${icon('minus', 14)}</button>
      <output aria-label="${c.name} chips">${n}</output>
      <button data-do="${action}+" data-k="${c.id}" aria-label="One more ${c.name}">${icon('plus', 14)}</button>
    </span></li>`;
// Shared by the Count sheet (cash out) and the Remove sheet (leaving mid-game).
const countBody = (g, p, sel) => `<ul class="list">${g.chips.map(c => stepRow(c, sel[c.id] || 0, 'ct', false)).join('')}</ul>
  <div class="split"><div><p>${p.name}'s total</p><p class="muted" style="font-size:13px">${chipCount(sel)}</p></div><p class="big">${money(worth(g, sel))}</p></div>`;

// Live check under the chip editor: do the buy-in chips add up to the buy-in?
function mixSum(d) {
  const total = mixWorth(d), buyIn = +d.buyIn;
  if (!(buyIn > 0)) return '<span class="sum-off">Put in a buy-in amount above $0.</span>';
  return total === buyIn
    ? `<span class="sum-ok">${icon('tick', 14)}A ${short(buyIn)} buy-in gets ${money(total)} in chips</span>`
    : `<span class="sum-off">Buy-in chips add up to ${money(total)}. They need to make ${money(buyIn)}.</span>`;
}
// Shared by the New game screen and the Edit chip values sheet.
function chipEditor(d) {
  const rows = d.chips.map((c, i) => `<li class="editrow">
      <input type="color" id="c-color-${i}" value="${c.color}" data-bind="draft.chips.${i}.color" aria-label="Chip ${i + 1} color">
      <input id="c-name-${i}" value="${c.name}" data-bind="draft.chips.${i}.name" aria-label="Chip ${i + 1} name">
      <input id="c-value-${i}" value="${c.dollars}" inputmode="decimal" data-bind="draft.chips.${i}.dollars" data-sum aria-label="Chip ${i + 1} value in dollars">
      <input id="c-mix-${i}" type="number" min="0" value="${d.mix[c.id] || 0}" data-bind="draft.mix.${c.id}" data-sum aria-label="Chip ${i + 1} count per buy-in">
      <button type="button" class="x" data-do="dropchip" data-i="${i}" aria-label="Remove chip ${i + 1}">${icon('x', 14)}</button>
    </li>`).join('');
  return `<div class="chipedit">
      <div class="cols" aria-hidden="true"><span>Color</span><span>Name</span><span>Value ($)</span><span>Per buy-in</span></div>
      <ul class="list">${rows}</ul>
      <p class="mixsum" id="mix-sum" aria-live="polite">${mixSum(d)}</p>
      <button type="button" class="link" data-do="addchip">+ Add a chip</button>
    </div>`;
}

const SHEETS = {
  values() {
    const g = G();
    return sheetHead('Chip values', `${banker(g).name} set these for this game`) +
      `<ul class="list">${g.chips.map(c => `<li class="crow" style="padding:13px 14px">${chip(c)}<span class="grow"><strong>${c.name} chip</strong></span><span class="amt">${money(c.value)}</span></li>`).join('')}</ul>
      <div class="panel"><p class="muted" style="font-size:13px">A ${short(g.buyIn)} buy-in gets you</p>${tokens(g, g.mix)}</div>
      <button class="secondary" data-do="editvalues">Edit values</button>`;
  },
  edit() {
    return sheetHead('Edit chip values', 'Only changes this game') +
      `<form class="form" id="chipform" data-submit="savechips">
        ${chipEditor(S.draft)}
        <p class="err" role="alert">${S.err}</p>
        <button class="primary" type="submit">Save</button>
      </form>`;
  },
  rebuy() {
    const g = G(), r = S.rebuy, p = r.pid && player(g, r.pid), active = playing(g);
    const amount = r.mode === 'standard' ? g.buyIn : worth(g, r.sel);
    let picker;
    if (active.length <= 6) {
      picker = `<div class="tiles" role="group" aria-label="Player">${active.map(pl => `<button class="tile" data-do="pick" data-id="${pl.id}" aria-pressed="${r.pid === pl.id}">${avatar(pl)}${pl.name}</button>`).join('')}</div>`;
    } else {
      const q = S.q.toLowerCase(), list = active.filter(pl => pl.name.toLowerCase().includes(q));
      picker = `<input type="search" id="rb-search" placeholder="Find a player" aria-label="Find a player" value="${S.q}" data-bind="q" data-live>
        <ul class="list picklist" role="group" aria-label="Player">${list.map(pl => `<li><button class="row" data-do="pick" data-id="${pl.id}" aria-pressed="${r.pid === pl.id}">${avatar(pl)}<span class="grow"><strong>${pl.name}</strong></span></button></li>`).join('') || '<li class="muted">No one by that name.</li>'}</ul>`;
    }
    const seg = `<div class="seg" role="group" aria-label="Chip mix">
      <button data-do="mode" data-m="standard" aria-pressed="${r.mode === 'standard'}">Standard mix</button>
      <button data-do="mode" data-m="choose" aria-pressed="${r.mode === 'choose'}">Choose chips</button></div>`;
    const body = r.mode === 'standard'
      ? `<div class="panel"><p class="muted" style="font-size:13px">One ${short(g.buyIn)} buy-in</p>${tokens(g, g.mix)}</div>`
      : `<ul class="list">${g.chips.map(c => stepRow(c, r.sel[c.id] || 0, 'rb', true)).join('')}</ul>
         <p class="split" style="font-size:14px"><span class="muted">${chipCount(r.sel)}</span><strong>Total ${money(worth(g, r.sel))}</strong></p>`;
    const ok = p && amount > 0;
    const button = ok
      ? `<button class="primary" data-do="addrebuy">Add ${short(amount)} rebuy for ${p.name}</button>`
      : `<button class="primary" data-do="addrebuy" aria-disabled="true">${p ? 'Add some chips first' : 'Pick a player first'}</button>`;
    return sheetHead('Add a rebuy', "Who's buying back in?") + picker + seg + body + button;
  },
  player() {
    const g = G(), p = player(g, S.playerId), out = p.left ? worth(g, g.counts[p.id]) : 0;
    const lines = g.ledger[p.id].map(e => `<div><dt>${e.type}</dt><dd><span class="tokens" style="margin:0;gap:6px;display:inline-flex">${g.chips.filter(c => e.chips[c.id]).map(c => chip(c, 'dot')).join('')}</span> <span class="amt">${money(e.amount)}</span></dd></div>`).join('');
    const sub = [p.id === g.banker && 'Banker', p.left && `Left at ${p.left}`, p.venmo && '@' + p.venmo].filter(Boolean).join(' · ');
    let actions;
    if (p.left) {
      // Once they're paid, bringing them back would undo a payout that already happened.
      actions = g.paid[p.id] ? `<p class="hint">Already paid. To play again, add them as a new player.</p>`
        : (out ? `<button class="primary teal" data-do="pay" data-id="${p.id}">Pay ${p.name} ${money(out)}</button>` : '') +
          `<button class="secondary" data-do="rejoin" data-id="${p.id}">Put ${p.name} back in the game</button>`;
    } else {
      actions = `<button class="primary" data-do="rebuyfor" data-id="${p.id}">Add a rebuy for ${p.name}</button>` +
        (p.id === g.banker ? `<p class="hint">The banker holds the money, so they stay in until the end.</p>`
          : `<button class="secondary" data-do="remove" data-id="${p.id}">Remove ${p.name} from the game</button>`);
    }
    return sheetHead(p.name, sub) +
      `<dl class="details">${lines}<div style="border-top:1px solid var(--line)"><dt><strong style="color:var(--fg)">Total in</strong></dt><dd class="amt">${money(paidIn(g, p.id))}</dd></div>${p.left ? `<div><dt>Cashed out</dt><dd class="amt">${money(out)}</dd></div>` : ''}</dl>` +
      actions;
  },
  remove() {
    const g = G(), p = player(g, S.count.pid), value = worth(g, S.count.sel);
    return sheetHead(`Remove ${p.name}`, 'Count their chips. They get paid what the chips are worth.') +
      countBody(g, p, S.count.sel) +
      `<button class="primary" data-do="removeplayer">${value ? `Remove ${p.name} and pay out ${money(value)}` : `Remove ${p.name}, nothing owed`}</button>`;
  },
  addplayer() {
    const g = G();
    return sheetHead('Add a player', `They'll start with a ${short(g.buyIn)} buy-in`) +
      `<form class="form" id="addform" data-submit="saveplayer">
        <label class="field">Name <input id="p-name" data-bind="draft.name" value="${S.draft.name}" required autocomplete="off"></label>
        <label class="field">Venmo (optional)<input id="p-venmo" data-bind="draft.venmo" value="${S.draft.venmo}" placeholder="@username" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <p class="err" role="alert">${S.err}</p>
        <button class="primary" type="submit">Add player</button>
      </form>`;
  },
  count() {
    const g = G(), p = player(g, S.count.pid), sel = S.count.sel;
    return sheetHead(`Count ${p.name}'s chips`) + countBody(g, p, sel) +
      `<button class="primary" data-do="savecount">Save ${money(worth(g, sel))} for ${p.name}</button>`;
  },
  pay() {
    const g = G(), p = player(g, S.payId), value = worth(g, g.counts[p.id]);
    // Both ways to pay get the same weight: Venmo, or mark it paid after paying some other way (like cash).
    return sheetHead(`Pay ${p.name}`, 'What their chips are worth') +
      `<p class="big">${money(value)}</p>
      <label class="field">Their Venmo (optional)<input id="pay-venmo" data-bind="draft.venmo" value="${S.draft.venmo}" placeholder="@username" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <dl class="details">
        <div><dt>From</dt><dd>${banker(g).name} (you)</dd></div>
        <div><dt>Note</dt><dd>ChipIn · ${g.name}</dd></div>
      </dl>
      <div class="two">
        <button class="primary teal" data-do="venmo">Pay on Venmo</button>
        <button class="primary teal" data-do="markpaid">Mark as paid</button>
      </div>
      <p class="hint">Paid another way, like cash? Tap Mark as paid.</p>`;
  },
  help() {
    return sheetHead('How ChipIn works') +
      `<ol class="steps">
        <li><strong>Buy in.</strong> Everyone pays the banker the same amount and gets the same chips.</li>
        <li><strong>Rebuy if you run out.</strong> Log it here so the pot stays right.</li>
        <li><strong>Leaving early?</strong> Tap your name and remove yourself. Count your chips and the banker pays you right away.</li>
        <li><strong>Count by color.</strong> At the end, put in how many of each chip you've got. ChipIn does the math.</li>
        <li><strong>Banker pays out.</strong> Everyone gets what their chips are worth. "Up" or "Down" is how you did vs. what you put in.</li>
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

/* ---------- render ---------- */
function render() {
  // Keep focus where it was, unless an action asked to focus a new field (S.focus), which then gets its text selected.
  const fresh = S.focus, focused = fresh || (document.activeElement && document.activeElement.id);
  S.focus = null;
  // The screen scrolls, so keep the scroll spot when only part of it changes.
  const mainTop = S.screen === lastScreen ? app.querySelector('.screen > main')?.scrollTop : 0;
  const sheetTop = S.sheet && S.sheet === lastSheet ? app.querySelector('.sheet')?.scrollTop : 0;
  const screens = { home: homeScreen, setup: setupScreen, live: liveScreen, cashout: cashScreen, results: resultsScreen, venmo: venmoScreen };
  let html = screens[S.screen]();
  if (S.toast && S.screen !== 'venmo') {
    html += `<div class="toast" role="status">${icon('check', 18)}<span>${S.toast.text}</span>${S.toast.undo ? '<button data-do="undo">Undo</button>' : ''}</div>`;
  }
  if (S.sheet) {
    html += `<div class="scrim" data-do="close"></div>
      <dialog open class="sheet ${S.sheet !== lastSheet ? 'anim' : ''}" aria-labelledby="sheet-title">${SHEETS[S.sheet]()}</dialog>`;
  }
  lastSheet = S.sheet; lastScreen = S.screen;
  app.innerHTML = html;
  if (mainTop) app.querySelector('.screen > main').scrollTop = mainTop;
  if (sheetTop) app.querySelector('.sheet').scrollTop = sheetTop;
  // Match the phone's status bar to the screen (Venmo blue on the Venmo screen).
  document.querySelector('meta[name="theme-color"]').content = S.screen === 'venmo' ? '#2470B0' : '#121212';
  const el = focused && document.getElementById(focused);
  if (el) { el.focus(); try { fresh ? el.select() : el.setSelectionRange(el.value.length, el.value.length); } catch (e) {} }
}

/* ---------- actions ---------- */
function act(name, data) {
  const g = G();
  const who = id => player(g, id).name;
  S.err = ''; S.nameErr = '';
  switch (name) {
    // games
    case 'home': S.screen = 'home'; S.sheet = null; break;
    case 'open': S.gi = +data.i; S.screen = screenFor(G()); break;
    case 'newgame':
      S.draft = { name: `Game ${S.games.length + 1}`, buyIn: 1000, custom: false, customText: '', names: [], banker: '', chips: chipDraft(DEFAULT_CHIPS), mix: { ...MIXES[1000] } };
      S.screen = 'setup'; break;
    case 'buyin': {
      const d = S.draft;
      if (data.value === 'other') {
        // Start from the amount that was picked, selected so typing replaces it.
        d.custom = true; d.customText = String(d.buyIn / 100); S.focus = 'g-custom'; break;
      }
      d.custom = false; setBuyIn(d, +data.value); break;
    }
    case 'custombuyin': {
      const d = S.draft;
      d.customText = data.value.replace(/[^\d.]/g, '');   // dollars only, like 12.50
      setBuyIn(d, cents(d.customText)); break;
    }
    case 'addname': {
      // Add stays enabled; an empty name gets an error under the field, and focus goes back to it.
      // The field is empty after every re-render, so a good add leaves it ready (and focused) for the next name.
      const input = document.getElementById('g-player'), n = clean(input.value);
      S.focus = 'g-player';
      if (!n) { S.nameErr = 'Enter a name'; break; }
      if (S.draft.names.includes(n)) { S.err = `${n}'s already in.`; break; }
      S.draft.names.push(n); if (!S.draft.banker) S.draft.banker = n; break;
    }
    case 'dropname': {
      const [n] = S.draft.names.splice(+data.i, 1);
      if (S.draft.banker === n) S.draft.banker = S.draft.names[0] || '';
      break;
    }
    case 'startgame': {
      const d = S.draft;
      if (d.names.length < 2) { S.err = 'You need at least 2 players.'; break; }
      if (!(+d.buyIn > 0)) { S.err = 'Put in a buy-in amount above $0.'; break; }
      const { chips, mix, err } = readChips(d);
      if (err) { S.err = err; break; }
      S.games.push(makeGame({ name: clean(d.name) || 'New game', buyIn: +d.buyIn, names: d.names, bankerName: d.banker, chips, mix,
        started: clock(), date: new Date().toLocaleDateString([], { month: 'short', day: 'numeric' }) }));
      S.gi = S.games.length - 1; S.screen = 'live'; break;
    }

    // live game
    case 'values': S.sheet = 'values'; break;
    case 'editvalues':
      S.draft = { chips: chipDraft(g.chips), mix: { ...g.mix }, buyIn: g.buyIn };
      S.sheet = 'edit'; break;
    case 'addchip': S.draft.chips.push({ id: newId(), name: 'Blue', color: '#4C9BE8', dollars: '0.50' }); break;
    case 'dropchip': if (S.draft.chips.length > 1) S.draft.chips.splice(+data.i, 1); break;
    case 'savechips': {
      const { chips, mix, err } = readChips(S.draft);
      if (err) { S.err = err; break; }
      g.chips = chips; g.mix = mix; S.sheet = 'values'; break;
    }
    case 'rebuy': S.rebuy = { pid: null, mode: 'standard', sel: {} }; S.q = ''; S.sheet = 'rebuy'; break;
    case 'rebuyfor': S.rebuy = { pid: data.id, mode: 'standard', sel: {} }; S.q = ''; S.sheet = 'rebuy'; break;
    case 'pick': S.rebuy.pid = data.id; break;
    case 'mode': S.rebuy.mode = data.m; break;
    case 'rb+': case 'rb-': {
      const sel = S.rebuy.sel;
      sel[data.k] = Math.max(0, (sel[data.k] || 0) + (name === 'rb+' ? 1 : -1)); break;
    }
    case 'addrebuy': {
      const r = S.rebuy, chips = r.mode === 'standard' ? { ...g.mix } : { ...r.sel };
      const entry = { type: 'Rebuy', amount: worth(g, chips), chips };
      g.ledger[r.pid].push(entry); S.lastRebuy = r.pid; S.sheet = null;
      toast(`${who(r.pid)} rebought ${short(entry.amount)}`, () => {
        g.ledger[r.pid] = g.ledger[r.pid].filter(e => e !== entry); S.lastRebuy = null;
      });
      break;
    }
    case 'player': S.playerId = data.id; S.sheet = 'player'; break;
    case 'addplayer': S.draft = { name: '', venmo: '' }; S.sheet = 'addplayer'; break;
    case 'saveplayer': {
      const n = clean(S.draft.name);
      if (!n) { S.err = 'Add a name first.'; break; }
      const p = makePlayer(n, g.players.length, handle(S.draft.venmo));
      g.players.push(p); g.ledger[p.id] = [{ type: 'Buy-in', amount: g.buyIn, chips: { ...g.mix } }];
      if (g.counts) g.counts[p.id] = null;
      S.sheet = null;
      toast(`${n} is in for ${short(g.buyIn)}`, () => {
        g.players = g.players.filter(x => x !== p); delete g.ledger[p.id];
      });
      break;
    }
    case 'remove':
      if (data.id === g.banker) break;   // the banker holds the money, so they can't leave
      S.count = { pid: data.id, sel: {} }; S.sheet = 'remove'; break;
    case 'removeplayer': {
      const p = player(g, S.count.pid), value = worth(g, S.count.sel);
      g.counts = g.counts || {};
      g.counts[p.id] = S.count.sel; p.left = clock();
      if (S.lastRebuy === p.id) S.lastRebuy = null;
      toast(`${p.name} left with ${money(value)}`, () => rejoin(g, p));
      if (value) openPay(p);   // they're leaving, so pay them now
      else S.sheet = null;
      break;
    }
    case 'rejoin': {
      const p = player(g, data.id);
      rejoin(g, p); S.sheet = null; toast(`${p.name} is back in the game`); break;
    }

    // cash out
    case 'cashout':
      if (!g.counts) { g.counts = {}; g.players.forEach(p => g.counts[p.id] = null); }
      g.status = 'cashout'; S.screen = 'cashout'; S.toast = null; break;
    case 'tolive': g.status = 'live'; S.screen = 'live'; break;
    case 'tocash': S.screen = 'cashout'; break;
    case 'count': S.count = { pid: data.id, sel: { ...(g.counts[data.id] || {}) } }; S.sheet = 'count'; break;
    case 'ct+': case 'ct-': {
      const sel = S.count.sel;
      sel[data.k] = Math.max(0, (sel[data.k] || 0) + (name === 'ct+' ? 1 : -1)); break;
    }
    case 'savecount':
      g.counts[S.count.pid] = S.count.sel; S.sheet = null;
      g.countedAt = g.countedAt || {}; g.countedAt[S.count.pid] = Date.now(); break;
    case 'results': g.status = 'results'; S.screen = 'results'; break;

    // results
    // (Players who leave mid-game get paid from the live screen, so these go back to the game's current screen.)
    case 'pay': openPay(player(g, data.id)); break;
    case 'venmo': player(g, S.payId).venmo = handle(S.draft.venmo); S.sheet = null; S.screen = 'venmo'; break;
    case 'vcancel': S.screen = screenFor(g); S.sheet = 'pay'; break;   // back where they left off, still unpaid
    case 'markpaid': case 'vpay': {
      const p = player(g, S.payId), id = p.id, value = worth(g, g.counts[id]);
      if (name === 'markpaid') p.venmo = handle(S.draft.venmo);
      g.paid[id] = true; S.sheet = null; S.screen = screenFor(g);
      toast(`You paid ${p.name} ${money(value)}`, () => { delete g.paid[id]; });
      break;
    }
    case 'done': g.status = 'done'; S.screen = 'home'; toast(`${g.name} is done`); break;

    // shared
    case 'help': S.sheet = 'help'; break;
    case 'close': S.sheet = null; break;
    case 'undo': { const undo = S.toast && S.toast.undo; S.toast = null; clearTimeout(toastTimer); if (undo) undo(); break; }
  }
  save();
  render();
}

/* ---------- events ---------- */
app.addEventListener('click', e => {
  const el = e.target.closest('[data-do]');
  if (!el) return;
  e.preventDefault();
  if (el.getAttribute('aria-disabled') === 'true') return;
  act(el.dataset.do, el.dataset);
});
app.addEventListener('submit', e => { e.preventDefault(); act(e.target.dataset.submit, {}); });
app.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'g-player' && S.nameErr) {   // typing clears "Enter a name" right away, without a re-render
    S.nameErr = ''; document.getElementById('g-player-err').textContent = ''; t.removeAttribute('aria-invalid');
  }
  if (t.dataset.act) return act(t.dataset.act, { value: t.value });
  const path = t.dataset.bind;
  if (!path) return;
  const keys = path.split('.'), last = keys.pop();
  keys.reduce((obj, k) => obj[k], S)[last] = t.value;
  if ('live' in t.dataset) render();
  else if ('sum' in t.dataset) document.getElementById('mix-sum').innerHTML = mixSum(S.draft);   // no re-render, so typing isn't interrupted
});
// On the whole page, not just #app: after a tap re-renders the screen, focus falls back to <body>, and Escape still has to work
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'g-player') { e.preventDefault(); act('addname', {}); }
  // Enter in a chip field or the buy-in amount shouldn't start the game
  if (e.key === 'Enter' && (e.target.closest('#setup .editrow') || e.target.id === 'g-custom')) e.preventDefault();
  if (e.key === 'Escape' && S.sheet) act('close', {});
});
// An empty touch listener turns on :active press styles in iOS Safari.
document.addEventListener('touchstart', () => {}, { passive: true });

load(); render();

/* ---------- offline ----------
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
