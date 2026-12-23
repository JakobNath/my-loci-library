// The value view (PLAN.md, "Value view"): what the owned physical books are
// worth, what was paid for them and the difference, both amounts by place,
// room, bookcase or shelf (Room unless another is chosen), how many have no
// value yet, the Logos total kept apart, every book with its amounts, and a
// CSV for an insurance agent. Loaded only when opened. The app never guesses
// prices.

import { escapeHtml } from '../core/html.js';
import { valueRows, sortValueRows, valueSummary, VALUE_LEVELS, VALUE_SORTS } from '../core/value.js';
import { iconHtml } from './icons.js';
import { amountsHtml, moneyText } from './pieces.js';
import { showLongList } from './long-list.js';
import { saveFile } from './save-file.js';

// The level and the order chosen, kept while the app is open.
let depth = 2;
let sort = 'title';

const counted = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

function chipsHtml(name, choices, chosen) {
  return choices.map(([value, label]) => `<button type="button" class="chip${value === chosen ? ' is-on' : ''}" data-${name}="${escapeHtml(value)}" aria-pressed="${value === chosen}">${escapeHtml(label)}</button>`).join('');
}

// What the totals leave out, one short sentence for each thing missing.
function missingText({ missing, missingPrice, oneSided, count }) {
  if (!missing && !missingPrice && !oneSided) return 'Every book has a price and a value.';
  return [
    missing && `${missing} of ${counted(count, 'book')} ${missing === 1 ? 'has' : 'have'} no value yet, so they are worth more than this in all.`,
    missingPrice && `${missingPrice} of ${counted(count, 'book')} ${missingPrice === 1 ? 'has' : 'have'} no price.`,
    oneSided && 'The difference counts only what has both.',
    'Both are added in each book\'s Edit form.',
  ].filter(Boolean).join(' ');
}

/** @returns {() => void} cleanup for the long list */
export function render(container, state, actions) {
  const { currency } = state.settings;
  const { entries } = state.library;
  const money = amount => moneyText(currency, amount);
  const signed = amount => (amount > 0 ? `+${money(amount)}` : money(amount));
  const rows = valueRows(entries).filter(row => !row.isDigital);
  let stopList = () => {};

  function rowHtml(row) {
    const paid = row.price !== null ? `Paid ${money(row.price)}` : row.priceWithSet ? 'Paid with set' : 'No price';
    const worth = row.value !== null ? `Worth ${money(row.value)}` : row.valueWithSet ? 'Worth with set' : 'No value';
    const title = row.set ? `${row.title} (the whole set)` : row.title;
    return `<a class="value-row" href="#/${row.set ? 'set' : 'book'}/${escapeHtml(row.id)}"><span class="row-title">${escapeHtml(title)}</span>`
      + `<span class="value-amounts"><span>${escapeHtml(paid)}</span><span>${escapeHtml(worth)}</span><span>${escapeHtml(row.difference === null ? '' : signed(row.difference))}</span></span></a>`;
  }

  function drawList() {
    stopList();
    const sorted = sortValueRows(rows, sort);
    stopList = showLongList(container.querySelector('[data-rows]'), sorted.length, { itemHtml: i => rowHtml(sorted[i]), minWidth: 0, className: 'list' });
  }

  function draw() {
    const summary = valueSummary(entries, depth);
    const totalsHtml = amountsHtml([['Paid', money(summary.paid)], ['Worth now', money(summary.total)], ['Difference', signed(summary.difference)]]);
    const placesHtml = summary.byPlace.map(row => `<li><span>${escapeHtml(row.place)}</span><span class="page-meta">${escapeHtml(`${counted(row.count, 'book')}${row.missing ? `, ${row.missing} with no value` : ''}`)}</span>`
      + `<span class="value-amounts"><span>${escapeHtml(`Paid ${money(row.paid)}`)}</span><span>${escapeHtml(`Worth ${money(row.total)}`)}</span></span></li>`).join('');
    // Each set with its own value is counted once, under the place holding most of its volumes (core/value.js).
    const setRowsHtml = summary.sets.map(({ set, place, volumes }) => `<dt><a href="#/set/${escapeHtml(set.id)}">${escapeHtml(set.title)}</a></dt>`
      + `<dd>${escapeHtml(`${money(set.value)} · ${counted(volumes, 'volume')}, counted under ${place}${set.valueAsSet ? '' : ', with any volumes bought alone counted on their own'}`)}</dd>`).join('');
    const setsHtml = setRowsHtml ? `<p class="page-meta">Sets valued as a whole, each counted once:</p><dl class="facts">${setRowsHtml}</dl>` : '';
    const logosHtml = summary.logosCount ? `<section class="block"><h2 class="block-title">Logos</h2>${amountsHtml([['Paid', money(summary.logosPaid)], ['Worth now', money(summary.logosTotal)]])}
      <p class="page-meta">${escapeHtml(`${counted(summary.logosCount, 'digital book')}. Kept out of the totals above: digital licenses are not usually insured as personal property.`)}</p></section>` : '';
    const listHtml = rows.length ? `<section class="block"><h2 class="block-title">Every book</h2>
      <p class="page-meta" id="value-sorts">Sorted by</p><div class="chips value-sorts" role="group" aria-labelledby="value-sorts">${chipsHtml('sort', Object.entries(VALUE_SORTS).map(([key, { label }]) => [key, label]), sort)}</div>
      <div data-rows></div></section>` : '';
    container.innerHTML = `<a class="back" href="#/settings">${iconHtml('back')} Settings</a>
    <div class="page-head"><h1 class="page-title">Value</h1></div>
    <section class="block"><h2 class="block-title">Books on the shelves</h2>${totalsHtml}
      <p class="page-meta">${escapeHtml(missingText(summary))}</p>
      <p class="page-meta value-levels" id="value-levels">Totals by</p><div class="chips" role="group" aria-labelledby="value-levels">${chipsHtml('depth', VALUE_LEVELS.map(level => [level.depth, level.label]), depth)}</div>
      <ul class="value-places">${placesHtml}</ul>${setsHtml}
      <div class="actions"><button class="btn btn-primary" type="button" data-action="csv">Download for an insurance agent (CSV)</button></div></section>
    ${logosHtml}${listHtml}`;
    if (rows.length) drawList();
  }

  container.onclick = async event => {
    const chip = event.target.closest('[data-depth], [data-sort]');
    if (chip) {
      if (chip.dataset.depth) depth = Number(chip.dataset.depth);
      else sort = chip.dataset.sort;
      draw();
      return;
    }
    if (!event.target.closest('[data-action="csv"]')) return;
    const { valueCsv } = await import('../core/exports.js');
    saveFile(`my-loci-library-value-${actions.today()}.csv`, valueCsv(entries, { currency, depth }), 'text/csv');
  };
  draw();
  return () => stopList();
}
