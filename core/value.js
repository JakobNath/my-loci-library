// The value view (PLAN.md, "Value view"): what the owned books are worth and
// what was paid for them, in total and by place, room, bookcase or shelf, how
// many have no value yet, and the Logos total kept apart, since digital
// licenses are not usually insured. The app never guesses a price; books with
// no value are counted, not estimated.
//
// A set with its own record (DATA_FORMAT.md, "Set") is counted once. While
// its switch `valueAsSet` is off, each volume counts its own value, and the
// set's value, when given, counts once for the volumes bought with it, which
// leave their own value empty. With the switch on, only the set's value
// counts; the volumes' own values are kept but not counted. What was paid is
// counted by the same rules, from the set's own price.

import { shownTitle, compareKeys, SORTS } from './library.js';

// One amount of a copy, given the same amount of its set: its own, or covered by the set's.
function countedAmount(own, ofSet, asSet) {
  const isSetGiven = ofSet !== null && ofSet !== undefined;
  if (isSetGiven && asSet) return { amount: null, withSet: true };
  if (own !== null && own !== undefined) return { amount: own, withSet: false };
  return { amount: null, withSet: isSetGiven };
}

/**
 * How one copy's value is counted.
 * @param {object} copy
 * @param {object|null} set the set record of the copy's edition, if it has one
 * @returns {{ value: number|null, withSet: boolean }} withSet: the set's value covers it
 *   (so it is not missing); value null and withSet false: no value yet
 */
export function copyValueOf(copy, set) {
  const { amount, withSet } = countedAmount(copy.value, set && set.value, set && set.valueAsSet);
  return { value: amount, withSet };
}

/** How what was paid for one copy is counted: as copyValueOf, from the prices. */
export function copyPriceOf(copy, set) {
  const { amount, withSet } = countedAmount(copy.price, set && set.price, set && set.valueAsSet);
  return { price: amount, withSet };
}

// Worth less paid; null unless both are known, so a gift with no price is not counted as a gain.
const differenceOf = (value, price) => (value === null || price === null ? null : value - price);

/**
 * One row for each owned copy, and one for each set with a value or price of
 * its own, so that adding up the rows counts everything once.
 * @param {object[]} entries the library's entries (core/library.js), each with its `set` record or null
 * @returns {{ set: object|null, id: string, title: string, titleKey: string, value: number|null, price: number|null,
 *   difference: number|null, valueWithSet: boolean, priceWithSet: boolean, isDigital: boolean, locations: string[][], volumes: number }[]}
 *   set: the set record on a set's own row, null on a copy's; id: of the set or the edition;
 *   valueWithSet, priceWithSet: a copy covered by its set's amount; locations: where the copy, or
 *   each owned physical volume of the set, stands; isDigital: Logos, for a set when all its volumes are
 */
export function valueRows(entries) {
  const rows = [];
  const setRows = new Map(); // set ID → its row
  for (const entry of entries) {
    const { set, edition } = entry;
    for (const copy of entry.copies) {
      if (copy.status !== 'owned') continue;
      const { value, withSet: valueWithSet } = copyValueOf(copy, set);
      const { price, withSet: priceWithSet } = copyPriceOf(copy, set);
      rows.push({ set: null, id: entry.id, title: shownTitle(edition), titleKey: SORTS.title.key(entry), value, price, difference: differenceOf(value, price),
        valueWithSet, priceWithSet, isDigital: entry.isDigital, locations: [copy.location], volumes: 1 });
      if (!set || (set.value === null && set.price === null)) continue;
      if (!setRows.has(set.id)) {
        setRows.set(set.id, { set, id: set.id, title: set.title, titleKey: SORTS.title.key({ edition: set }), value: set.value, price: set.price, difference: differenceOf(set.value, set.price),
          valueWithSet: false, priceWithSet: false, isDigital: true, locations: [], volumes: 0 });
      }
      const row = setRows.get(set.id);
      row.volumes++;
      if (entry.isDigital) continue;
      row.isDigital = false;
      row.locations.push(copy.location);
    }
  }
  return [...rows, ...setRows.values()];
}

// The orders the Value page offers for its rows. A row without the amount goes last.
export const VALUE_SORTS = {
  title: { label: 'Title', key: row => row.titleKey },
  worth: { label: 'Worth', key: row => row.value, descending: true },
  difference: { label: 'Difference', key: row => row.difference, descending: true },
};

/** Rows in the order of a sort, a key of VALUE_SORTS, ties broken by title. Never changes its input. */
export function sortValueRows(rows, sort) {
  const order = VALUE_SORTS[sort];
  return [...rows].sort((a, b) => compareKeys(order.key(a), order.key(b), order.descending) || compareKeys(a.titleKey, b.titleKey, false));
}

// Where a row is counted: the place holding most of its volumes (ties go to the place first in alphabetical order).
function placeOf(row, depth) {
  const counts = new Map();
  for (const location of row.locations) {
    const place = location.filter(Boolean).slice(0, depth).join(' › ') || 'No place yet';
    counts.set(place, (counts.get(place) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
}

/**
 * @param {object[]} entries the library's entries (core/library.js), each with its `set` record or null
 * @param {number} depth how many parts of a location to total by: 1 a place, 2 a room (the default), 3 a bookcase, 4 a shelf
 * @returns {{ total: number, paid: number, difference: number, oneSided: number, count: number, missing: number, missingPrice: number,
 *   byPlace: { place: string, total: number, paid: number, count: number, missing: number }[], logosTotal: number, logosPaid: number, logosCount: number,
 *   sets: { set: object, place: string, volumes: number, isDigital: boolean }[] }}
 *   total: what they are worth; difference: worth less paid, over the rows with both;
 *   oneSided: how many rows have only one of the two, and so are left out of it;
 *   missing, missingPrice: books with no value, and with no price;
 *   byPlace: by the first `depth` parts of the location, "No place yet" for none;
 *   sets: each set whose own value is counted, with where it is counted and how many volumes are owned
 */
export function valueSummary(entries, depth = 2) {
  const summary = { total: 0, paid: 0, difference: 0, oneSided: 0, count: 0, missing: 0, missingPrice: 0, byPlace: [], logosTotal: 0, logosPaid: 0, logosCount: 0, sets: [] };
  const places = new Map();
  for (const row of valueRows(entries)) {
    const { set, value, price, isDigital } = row;
    const place = isDigital ? 'Logos' : placeOf(row, depth);
    if (set && value !== null) summary.sets.push({ set, place, volumes: row.volumes, isDigital });
    if (isDigital) {
      if (!set) summary.logosCount++;
      summary.logosTotal += value || 0;
      summary.logosPaid += price || 0;
      continue;
    }
    if (!places.has(place)) places.set(place, { place, total: 0, paid: 0, count: 0, missing: 0 });
    const at = places.get(place);
    for (const sums of [summary, at]) {
      sums.total += value || 0;
      sums.paid += price || 0;
      if (set) continue;
      sums.count++;
      if (value === null && !row.valueWithSet) sums.missing++;
    }
    if (!set && price === null && !row.priceWithSet) summary.missingPrice++;
    if (row.difference !== null) summary.difference += row.difference;
    else if (value !== null || price !== null) summary.oneSided++;
  }
  summary.byPlace = [...places.values()].sort((a, b) => b.total - a.total || a.place.localeCompare(b.place));
  summary.sets.sort((a, b) => a.set.title.localeCompare(b.set.title));
  return summary;
}

// The levels of a location the totals can be grouped by, as the Value page names them.
export const VALUE_LEVELS = [{ depth: 1, label: 'Place' }, { depth: 2, label: 'Room' }, { depth: 3, label: 'Bookcase' }, { depth: 4, label: 'Shelf' }];
