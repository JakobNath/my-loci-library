// The managed lists: deleting a tag, category or place, and moving a shelf
// (core/lists.js). Renaming is also covered in records.tests.js. The places
// are those of the first real shelf, with its case and shelf entered the
// wrong way round (December 2026).

import { newRecord } from '../records.js';
import { validateRecord } from '../validate.js';
import { listValues, renameValue, removeValue, moveShelf, locationAfter, viewAfter } from '../lists.js';
import { VIEW_DEFAULTS, buildLibrary } from '../library.js';
import { chadwick } from './samples.js';
import { copiesOnShelf } from '../shelf-order.js';
import { equal, same, ok } from './check.js';

const NOW = '2026-12-23T12:00:00Z';
const SWAPPED = ['Apartment', 'Living room', 'Top', 'R-Couch'];
const TOP = ['Apartment', 'Living Room', 'R-Couch', 'Top'];
const BOTTOM = ['Apartment', 'Living Room', 'R-Couch', 'Bottom'];
const work = (id, values) => newRecord('work', id, NOW, { title: id, ...values });
const copy = (id, location, shelfOrder = null, values = {}) => newRecord('copy', id, NOW, { edition: chadwick.id, added: '2026-12-01', location, shelfOrder, ...values });
const placed = copies => copies.map(record => [record.id, record.location.join(' › '), record.shelfOrder]);

export const tests = [
  {
    name: 'deleting a tag or a category takes it off every work, also in the trash, and changes no other work',
    fn() {
      const works = [work('w0rk0000000a', { category: 'Novels', tags: ['Pink', 'Austen'] }), work('w0rk0000000b', { tags: ['Austen'] }), work('w0rk0000000c', { tags: ['Pink'], trashed: '2026-12-20' })];
      const untagged = removeValue(works, 'tag', 'Pink', NOW);
      same(untagged.map(record => [record.id, record.tags]), [['w0rk0000000a', ['Austen']], ['w0rk0000000c', []]]);
      equal(untagged[0].changed.tags, NOW, 'the change is stamped for sync');
      const uncategorized = removeValue(works, 'category', 'Novels', NOW);
      same(uncategorized.map(record => [record.id, record.category]), [['w0rk0000000a', null]]);
      same(uncategorized.flatMap(validateRecord), []);
    },
  },
  {
    name: 'a book on a deleted shelf stays in the room or case above it, in its order; one in a deleted place has no place yet',
    fn() {
      const copies = [copy('c0py0000000a', TOP, 'k'), copy('c0py0000000b', TOP, 'c'), copy('c0py0000000c', ['House', 'Office'], 'p')];
      same(placed(removeValue(copies, 'place', TOP, NOW)), [['c0py0000000b', 'Apartment › Living Room › R-Couch', 'c'], ['c0py0000000a', 'Apartment › Living Room › R-Couch', 'k']]);
      const nowhere = removeValue(copies, 'place', ['House'], NOW);
      same(placed(nowhere), [['c0py0000000c', '', null]], 'no place, so no shelf order either');
      same(nowhere.flatMap(validateRecord), []);
    },
  },
  {
    name: 'deleting a case deletes the shelves inside it: their books stand in its room, one shelf after the other',
    fn() {
      const copies = [copy('c0py0000000a', TOP, 'c'), copy('c0py0000000b', TOP, 'k'), copy('c0py0000000c', BOTTOM, 'c'), copy('c0py0000000d', BOTTOM, 'k')];
      const changed = removeValue(copies, 'place', ['Apartment', 'Living Room', 'R-Couch'], NOW);
      same([...new Set(changed.map(record => record.location.join(' › ')))], ['Apartment › Living Room']);
      const inOrder = [...changed].sort((a, b) => (a.shelfOrder < b.shelfOrder ? -1 : 1));
      same(inOrder.map(record => record.id), ['c0py0000000c', 'c0py0000000d', 'c0py0000000a', 'c0py0000000b'], 'Bottom, then Top, not mixed together');
      same(listValues(changed, 'place').map(item => item.value.join(' › ')), ['Apartment', 'Apartment › Living Room']);
    },
  },
  {
    name: 'a swapped case and shelf is put right by moving the shelf once, and only the books standing there move',
    fn() {
      const copies = [copy('c0py0000000a', SWAPPED, 'c'), copy('c0py0000000b', SWAPPED, 'k'), copy('c0py0000000c', BOTTOM, 'c'), copy('c0py0000000d', SWAPPED.slice(0, 2), 'c')];
      same(placed(moveShelf(copies, SWAPPED, TOP, NOW)), [['c0py0000000a', 'Apartment › Living Room › R-Couch › Top', 'c'], ['c0py0000000b', 'Apartment › Living Room › R-Couch › Top', 'k']], 'a new name keeps the shelf orders');
      same(placed(moveShelf(copies, SWAPPED.slice(0, 2), BOTTOM.slice(0, 2), NOW)).map(([id]) => id), ['c0py0000000d'], 'moving a room\'s loose books leaves its shelves');
    },
  },
  {
    name: 'a shelf moved onto one already in use joins it: its books go after those already there, in the order they had',
    fn() {
      const copies = [copy('c0py0000000a', SWAPPED, 'k'), copy('c0py0000000b', SWAPPED, 'c'), copy('c0py0000000e', SWAPPED), copy('c0py0000000c', BOTTOM, 'c'), copy('c0py0000000d', BOTTOM, 'm')];
      const changed = moveShelf(copies, SWAPPED, BOTTOM, NOW);
      const there = copies.map(record => changed.find(other => other.id === record.id) || record).filter(record => record.shelfOrder);
      same(there.sort((a, b) => (a.shelfOrder < b.shelfOrder ? -1 : 1)).map(record => record.id), ['c0py0000000c', 'c0py0000000d', 'c0py0000000b', 'c0py0000000a']);
      equal(changed.find(record => record.id === 'c0py0000000e').shelfOrder, null, 'a book with no shelf order still has none');
      // Merging two rooms in Settings joins their shelves of one name the same way.
      const rooms = [copy('c0py0000000a', ['Home', 'Den', 'Case 1'], 'c'), copy('c0py0000000b', ['Home', 'den', 'Case 1'], 'c')];
      const [merged] = renameValue(rooms, 'place', ['Home', 'den'], ['Home', 'Den'], NOW);
      equal(merged.shelfOrder > 'c', true, 'no two books share a shelf order');
    },
  },
  {
    name: 'the shelf being filled, the Library\'s filter and the saved views follow a renamed or deleted name',
    fn() {
      same(locationAfter(SWAPPED, ['Apartment', 'Living room'], ['Apartment', 'Living Room']), ['Apartment', 'Living Room', 'Top', 'R-Couch']);
      same(locationAfter(SWAPPED, SWAPPED.slice(0, 3), null), ['Apartment', 'Living room']);
      same(locationAfter([], ['Apartment'], null), [], 'no shelf being filled');
      const view = { ...VIEW_DEFAULTS, tag: 'Pink', location: TOP };
      equal(viewAfter(view, 'tag', 'Pink', null).tag, '', 'any tag');
      equal(viewAfter(view, 'tag', 'Pink', 'Rose').tag, 'Rose');
      same(viewAfter(view, 'place', ['Apartment'], null).location, [], 'anywhere');
      equal(viewAfter(view, 'tag', 'Austen', null), view, 'a view that does not use the name is left as it is');
      equal(viewAfter(view, 'place', ['House'], null), view);
    },
  },
  {
    name: 'a shelf moved onto one whose books have no shelf order goes after them, and gives them one',
    fn() {
      const [here, there] = [['Home', 'Study'], ['Home', 'Hall']];
      const copies = [copy('c0py0000000a', here, 'g'), copy('c0py0000000b', there), copy('c0py0000000c', there, 'm'), copy('c0py0000000d', [], null)];
      const changed = moveShelf([chadwick, ...copies], here, there, NOW);
      const now = copies.map(record => changed.find(other => other.id === record.id) || record);
      const shown = copiesOnShelf(now.map(record => ({ edition: chadwick, copies: [record] })), there).map(item => item.copy.id);
      same(shown, ['c0py0000000c', 'c0py0000000b', 'c0py0000000a']);
      ok(!changed.some(record => record.id === 'c0py0000000d'), 'a book with no place is left alone');
    },
  },
  {
    name: 'an author is renamed everywhere, and the old name still finds them',
    fn() {
      const wrong = newRecord('author', 'a0th0r00000a', NOW, { name: 'Fiódor Dostoievski', sortName: 'Dostoievski, Fiódor' });
      const novel = work('w0rk0000000a', { authors: [wrong.id] });
      same(listValues([wrong, novel], 'author'), [{ value: 'Fiódor Dostoievski', count: 1 }]);
      const [renamed, ...rest] = renameValue([wrong, novel], 'author', wrong.name, 'Fyodor Dostoevsky', NOW);
      same([renamed.id, renamed.name, renamed.sortName, renamed.otherNames, rest.length], [wrong.id, 'Fyodor Dostoevsky', null, ['Fiódor Dostoievski'], 0]);
      same(validateRecord(renamed), []);
    },
  },
  {
    name: 'an author given another author\'s name becomes one with them: the works go over, once each, and no work loses its author',
    fn() {
      const [wrong, right] = [newRecord('author', 'a0th0r00000a', NOW, { name: 'Leo Tolstoi', otherNames: ['Tolstoi, Leo'] }), newRecord('author', 'a0th0r00000b', NOW, { name: 'Leo Tolstoy' })];
      const works = [work('w0rk0000000a', { authors: [wrong.id] }), work('w0rk0000000b', { authors: [right.id, wrong.id] }), work('w0rk0000000c', { authors: [wrong.id], trashed: '2026-12-01' }), work('w0rk0000000d', { authors: [right.id] })];
      const changed = new Map(renameValue([wrong, right, ...works], 'author', 'Leo Tolstoi', 'Leo Tolstoy', NOW, '2026-12-24').map(record => [record.id, record]));
      same(['a', 'b', 'c', 'd'].map(letter => changed.get(`w0rk0000000${letter}`)?.authors), [[right.id], [right.id], [right.id], undefined]);
      same([changed.get(right.id).name, changed.get(right.id).otherNames, changed.get(wrong.id).trashed], ['Leo Tolstoy', ['Leo Tolstoi', 'Tolstoi, Leo'], '2026-12-24']);
      // The other phone, not having heard, added a work of the author merged here.
      const late = work('w0rk0000000e', { authors: [wrong.id] });
      equal(buildLibrary([changed.get(wrong.id), changed.get(right.id), late]).authorsById.get(wrong.id).name, 'Leo Tolstoi');
    },
  },
];
