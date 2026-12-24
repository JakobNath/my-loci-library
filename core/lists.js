// Managed lists (PLAN.md, "Settings": "Lists"): the categories, tags, series,
// bindings, materials, extras and places in use, and renaming, moving or
// deleting one, which edits every record that uses it. Renaming to a name
// already in use merges the two. These values live only on the records
// (DATA_FORMAT.md, "settings.json"), apart from the binding, material and
// extras choices, which the shared settings also list.

import { withField } from './records.js';
import { isInside } from './library.js';
import { keyBetween, copiesOnShelf, endOfShelf } from './shelf-order.js';

// For each list: which records hold it, how to read its values from one, and
// what a record holds once `from` has become `to` (null when it is deleted).
// Places are changed by moveCopies below, since the order on a shelf depends
// on which other copies stand there.
const LISTS = {
  category: { type: 'work', field: 'category', values: work => (work.category ? [work.category] : []), change: changeOne },
  tag: { type: 'work', field: 'tags', values: work => work.tags, change: changeInList },
  series: { type: 'edition', field: 'series', values: edition => (edition.series ? [edition.series] : []), change: changeOne },
  binding: { type: 'copy', field: 'binding', values: copy => (copy.binding ? [copy.binding] : []), change: changeOne },
  material: { type: 'copy', field: 'material', values: copy => (copy.material ? [copy.material] : []), change: changeOne },
  extra: { type: 'copy', field: 'extras', values: copy => copy.extras, change: changeInList },
  place: { type: 'copy', field: 'location', values: copy => copy.location.map((part, i) => copy.location.slice(0, i + 1)).filter(path => path[path.length - 1]) },
};
export const LIST_KINDS = Object.keys(LISTS);

function changeOne(value, from, to) {
  return value === from ? to : value;
}

function changeInList(values, from, to) {
  return [...new Set(values.map(value => changeOne(value, from, to)).filter(value => value !== null))];
}

const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Every value of a list in use, with how many records use it, in order.
 * Records in the trash are not counted.
 * @param {Iterable<object>} records
 * @param {string} kind one of LIST_KINDS
 * @returns {{ value: string|string[], count: number }[]}
 */
export function listValues(records, kind) {
  const list = LISTS[kind];
  const counts = new Map();
  for (const record of records) {
    if (record.type !== list.type || record.trashed) continue;
    for (const value of list.values(record)) {
      const key = JSON.stringify(value);
      counts.set(key, { value, count: (counts.get(key)?.count || 0) + 1 });
    }
  }
  const text = value => (Array.isArray(value) ? value.join(' › ') : value);
  return [...counts.values()].sort((a, b) => text(a.value).localeCompare(text(b.value), undefined, { numeric: true }));
}

/**
 * Rename a value everywhere it is used (and so merge it, when `to` is already in use).
 * A place is a path (["Home", "Office"]); every place inside it is renamed with it.
 * @param {Iterable<object>} records every record, including those in the trash
 * @param {string} kind one of LIST_KINDS
 * @param {string|string[]} from the value now
 * @param {string|string[]|null} to the new value; null deletes it (removeValue)
 * @returns {object[]} the changed records, to save
 */
export function renameValue(records, kind, from, to, now) {
  if (kind === 'place') return moveCopies(records, location => locationAfter(location, from, to), now);
  const list = LISTS[kind];
  const changed = [];
  for (const record of records) {
    if (record.type !== list.type) continue;
    const value = list.change(record[list.field], from, to);
    if (!sameValue(value, record[list.field])) changed.push(withField(record, list.field, value, now));
  }
  return changed;
}

/**
 * Delete a value everywhere it is used. No book is deleted: the copies of a
 * deleted place, and of every place inside it, stand in the place it was in.
 * @returns {object[]} the changed records, to save
 */
export function removeValue(records, kind, value, now) {
  return renameValue(records, kind, value, null, now);
}

/**
 * Move the copies of one shelf to another place, named in full, so a case and
 * a shelf entered the wrong way round are put right at once. Only copies
 * standing exactly there move, not those on shelves inside it.
 * @param {string[]} from the shelf's location now
 * @param {string[]} to its new location, [] for no place
 * @returns {object[]} the changed records, to save
 */
export function moveShelf(records, from, to, now) {
  return moveCopies(records, location => (sameValue(location, from) ? to : location), now);
}

/**
 * A location once the place `from` has become `to`, or has been deleted (null).
 * A location not inside `from` comes back as it is.
 */
export function locationAfter(location, from, to) {
  if (!isInside(location, from)) return location;
  return to === null ? from.slice(0, -1) : [...to, ...location.slice(from.length)];
}

/**
 * A view (core/library.js, VIEW_DEFAULTS) once a value was renamed or deleted
 * (to null), so that it does not go on asking for a name no book has.
 * Comes back as it is when it does not use the value.
 */
export function viewAfter(view, kind, from, to) {
  if (kind === 'place') {
    const location = locationAfter(view.location || [], from, to);
    return sameValue(location, view.location || []) ? view : { ...view, location };
  }
  return (kind === 'category' || kind === 'tag') && view[kind] === from ? { ...view, [kind]: to || '' } : view;
}

// Copies given new locations. The shelf orders of two shelves say nothing
// about each other, so copies joining others go after them, in the order they
// had; a shelf that only changes its name keeps its shelf orders.
function moveCopies(records, newLocation, now) {
  const all = [...records];
  const lastOrders = new Map(); // location, as text → the last shelf order there
  const shelves = new Map(); // location now, as text → the copies leaving it
  const staying = [];
  for (const copy of all) {
    if (copy.type !== 'copy') continue;
    const key = JSON.stringify(copy.location);
    if (!sameValue(newLocation(copy.location), copy.location)) shelves.set(key, [...(shelves.get(key) || []), copy]);
    else staying.push(copy);
  }
  const changed = [];
  // The shelves joined: books there without a shelf order are given one first, so the arrivals come after them.
  const titles = new Map(all.filter(record => record.type === 'edition').map(edition => [edition.id, edition.title]));
  const entries = staying.filter(copy => !copy.trashed).map(copy => ({ edition: { title: titles.get(copy.edition) || '' }, copies: [copy] }));
  for (const copies of shelves.values()) {
    const location = newLocation(copies[0].location);
    const key = JSON.stringify(location);
    if (!location.length || lastOrders.has(key)) continue;
    const { last, changes } = endOfShelf(copiesOnShelf(entries, location));
    if (last) lastOrders.set(key, last);
    for (const [copy, order] of changes) changed.push(withField(copy, 'shelfOrder', order, now));
  }
  for (const [, copies] of [...shelves].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const location = newLocation(copies[0].location);
    const key = JSON.stringify(location);
    const isJoining = lastOrders.has(key);
    const inOrder = [...copies].sort((a, b) => ((a.shelfOrder || '') < (b.shelfOrder || '') ? -1 : 1));
    for (const copy of inOrder) {
      const moved = withField(copy, 'location', location, now);
      // A copy with no place has no shelf order (as when a book is added).
      const shelfOrder = !copy.shelfOrder || !location.length ? null : isJoining ? keyBetween(lastOrders.get(key), null) : copy.shelfOrder;
      if (shelfOrder) lastOrders.set(key, shelfOrder);
      changed.push(shelfOrder === (copy.shelfOrder || null) ? moved : withField(moved, 'shelfOrder', shelfOrder, now));
    }
  }
  return changed;
}
