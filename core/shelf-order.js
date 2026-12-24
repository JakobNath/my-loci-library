// Shelf order keys: short texts that sort copies along a shelf. A key can
// always be made between two others, so placing one copy never changes the
// others (DATA_FORMAT.md, "Shelf order").

import { ID_ALPHABET } from './ids.js';

const BASE = ID_ALPHABET.length;

/**
 * A key that sorts after `before` and before `after`.
 * @param {string|null} before the key of the copy to the left, or null at the start
 * @param {string|null} after the key of the copy to the right, or null at the end
 * @returns {string}
 */
export function keyBetween(before, after) {
  const low = before || '';
  if (after !== null && after !== undefined && !(low < after)) {
    throw new Error(`Cannot place a copy between "${before}" and "${after}": they are not in order.`);
  }
  let high = after ?? null;
  let key = '';
  for (let i = 0; ; i++) {
    const lowDigit = i < low.length ? ID_ALPHABET.indexOf(low[i]) : 0;
    const highDigit = high !== null && i < high.length ? ID_ALPHABET.indexOf(high[i]) : BASE;
    if (highDigit - lowDigit > 1) return key + ID_ALPHABET[Math.floor((lowDigit + highDigit) / 2)];
    key += ID_ALPHABET[lowDigit];
    // Once the key is below `high` at this letter, `high` no longer limits the rest.
    if (highDigit - lowDigit === 1) high = null;
  }
}

/**
 * The owned copies standing exactly at a location, as a shelf shows them: in
 * shelf order, and after them those without one, by title (DATA_FORMAT.md, "Shelf order").
 * @param {{ edition: object, copies: object[] }[]} entries
 * @param {string[]} location
 * @returns {{ entry: object, copy: object }[]}
 */
export function copiesOnShelf(entries, location) {
  const here = entries.flatMap(entry => entry.copies.filter(copy => copy.status === 'owned' && samePlace(copy.location, location)).map(copy => ({ entry, copy })));
  return here.sort((a, b) => {
    const [x, y] = [a.copy.shelfOrder, b.copy.shelfOrder];
    if (x && y) return x < y ? -1 : x > y ? 1 : 0;
    return x ? -1 : y ? 1 : a.entry.edition.title.localeCompare(b.entry.edition.title);
  });
}

const samePlace = (a, b) => a.length === b.length && a.every((part, i) => part === b[i]);

/**
 * The end of a shelf, for a book put after all the others. Copies without a
 * shelf order stand last, so a key after the last one given would put the book
 * before them: they are given theirs first, in the order they are shown.
 * @param {{ copy: object }[]} here the shelf's copies, as copiesOnShelf gives them
 * @returns {{ last: string|null, changes: Map<object, string> }} the last key, and each copy that needs one with its new key
 */
export function endOfShelf(here) {
  const changes = new Map();
  let last = null;
  for (const { copy } of here) {
    if (!copy.shelfOrder) changes.set(copy, keyBetween(last, null));
    last = copy.shelfOrder || changes.get(copy);
  }
  return { last, changes };
}

/**
 * Keys for a whole shelf scanned from left to right, evenly spread and all
 * the same length, so later copies can be placed between any two.
 * @param {number} count
 * @returns {string[]}
 */
export function keysForShelf(count) {
  let length = 1;
  while (BASE ** length < (count + 1) * 4) length++; // leave about four gaps per copy
  const step = Math.floor(BASE ** length / (count + 1));
  const keys = [];
  for (let i = 1; i <= count; i++) {
    let number = step * i;
    let key = '';
    for (let place = 0; place < length; place++) {
      key = ID_ALPHABET[number % BASE] + key;
      number = Math.floor(number / BASE);
    }
    keys.push(key);
  }
  return keys;
}

/**
 * New keys for moving one copy along its shelf (the shelf view's Arrange).
 * Usually only the moved copy gets a new key. If some copies on the shelf
 * have no key yet, or two share one (two devices adding at once), the whole
 * shelf is given fresh keys in its new order, once.
 * @param {(string|null)[]} keys the shelf's keys, left to right, as shown
 * @param {number} from the index of the copy being moved
 * @param {number} gap where it goes: 0 is before the first copy, keys.length after the last
 * @returns {Map<number, string>} index in `keys` → new key, for each copy whose key changes
 */
export function keysAfterMove(keys, from, gap) {
  const changes = new Map();
  if (gap === from || gap === from + 1) return changes;
  const order = keys.map((key, i) => i).filter(i => i !== from);
  const at = gap > from ? gap - 1 : gap;
  order.splice(at, 0, from);
  const others = keys.filter((key, i) => i !== from);
  const inOrder = others.every((key, i) => key && (i === 0 || others[i - 1] < key));
  if (inOrder) {
    const before = at > 0 ? keys[order[at - 1]] : null;
    const after = at + 1 < order.length ? keys[order[at + 1]] : null;
    changes.set(from, keyBetween(before, after));
    return changes;
  }
  const fresh = keysForShelf(keys.length);
  order.forEach((index, place) => { if (keys[index] !== fresh[place]) changes.set(index, fresh[place]); });
  return changes;
}
